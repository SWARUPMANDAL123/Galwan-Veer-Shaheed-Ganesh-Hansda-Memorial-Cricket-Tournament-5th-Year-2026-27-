/**
 * Database backup script.
 *
 * Run with:  npm run db:backup
 *
 * What is backed up
 * -----------------
 * - All users (id, name, email, role, authVersion, timestamps).
 *   Password hashes are intentionally excluded — they cannot be used to
 *   recover a plaintext password and serve no purpose in a JSON backup.
 * - All players (global player registry, independent of teams).
 * - All tournaments with their teams, team-player rosters, and tournament
 *   admin assignments.
 * - All matches with their innings and ball-by-ball deliveries.
 * - Standing overrides, site posts, sponsors, site settings, activity log.
 *
 * Output
 * ------
 * Written to backups/boundary-backup-<ISO-timestamp>.json (never overwrites).
 *
 * Restore
 * -------
 * Run:  npm run db:restore -- backups/<filename>.json
 * This performs a full destructive restore into a *fresh* (empty) schema.
 * Never run restore against a live production database without a manual
 * confirmation prompt — the restore script enforces this.
 *
 * Backup frequency
 * ----------------
 * Run before every deployment and nightly via a cron job or CI schedule.
 * Neon also provides continuous WAL-based point-in-time recovery for the
 * database itself; this JSON backup is a secondary, portable safety net.
 */

import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../src/lib/prisma";

async function main() {
  const [
    users,
    players,
    tournaments,
    matches,
    pointsOverrides,
    posts,
    sponsors,
    settings,
    activity,
  ] = await Promise.all([
    // Users — omit passwordHash deliberately; include everything else needed
    // to restore accounts and their roles.
    prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        authVersion: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    // Players — global registry independent of team membership.
    prisma.player.findMany({
      orderBy: { createdAt: "asc" },
    }),
    // Tournaments including team rosters and admin assignments.
    prisma.tournament.findMany({
      include: {
        teams: {
          include: {
            players: {
              include: { player: true },
            },
          },
        },
        admins: {
          select: { userId: true, tournamentId: true },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    // Matches including innings and ball-by-ball deliveries.
    prisma.match.findMany({
      include: {
        innings: {
          include: { deliveries: true },
          orderBy: { number: "asc" },
        },
        scorers: { select: { userId: true, matchId: true } },
      },
      orderBy: { scheduledAt: "asc" },
    }),
    prisma.standingOverride.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.sitePost.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.sponsor.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.siteSettings.findMany(),
    prisma.activityLog.findMany({ orderBy: { createdAt: "asc" } }),
  ]);

  const directory = path.join(process.cwd(), "backups");
  await mkdir(directory, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = path.join(directory, `boundary-backup-${timestamp}.json`);

  await writeFile(
    filename,
    JSON.stringify(
      {
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        users,
        players,
        tournaments,
        matches,
        pointsOverrides,
        posts,
        sponsors,
        settings,
        activity,
      },
      null,
      2,
    ),
    // wx = fail if file already exists (safe against timestamp collisions)
    { flag: "wx" },
  );

  const counts = {
    users: users.length,
    players: players.length,
    tournaments: tournaments.length,
    teams: tournaments.reduce((n, t) => n + t.teams.length, 0),
    matches: matches.length,
    deliveries: matches.reduce(
      (n, m) =>
        n + m.innings.reduce((ni, i) => ni + i.deliveries.length, 0),
      0,
    ),
  };

  console.log(`Backup written to ${filename}`);
  console.log(
    `  ${counts.users} users · ${counts.players} players · ` +
      `${counts.tournaments} tournaments · ${counts.teams} teams · ` +
      `${counts.matches} matches · ${counts.deliveries} deliveries`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("Backup failed:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
