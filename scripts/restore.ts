/**
 * Database restore script.
 *
 * Usage:  npm run db:restore -- backups/<filename>.json
 *
 * ⚠️  WARNING: This script DELETES all existing data in the database before
 * restoring. Only run it against an empty or throwaway database. It will
 * ask for explicit confirmation before proceeding.
 *
 * What is restored
 * ----------------
 * Everything from the backup EXCEPT user password hashes (which are not
 * stored in the backup). After restore, affected users must reset their
 * passwords via the admin panel or the seed script.
 *
 * Restore procedure
 * -----------------
 * 1. Provision a fresh Neon branch or empty the target database manually.
 * 2. Run migrations:  npx prisma migrate deploy
 * 3. Run restore:     npm run db:restore -- backups/<filename>.json
 * 4. Reset passwords: npm run db:seed  (creates/updates the ADMIN account)
 */

import "dotenv/config";
import { readFile } from "node:fs/promises";
import * as readline from "node:readline";
import { prisma } from "../src/lib/prisma";

interface BackupUser {
  id: string;
  name: string;
  email: string;
  role: string;
  authVersion: number;
  createdAt: string;
  updatedAt: string;
}

interface BackupPlayer {
  id: string;
  name: string;
  email?: string | null;
  phone: string;
  battingStyle: string;
  bowlingStyle: string;
  createdAt: string;
}

interface BackupDelivery {
  id: string;
  inningsId: string;
  sequence: number;
  batterId?: string | null;
  nonStrikerId?: string | null;
  bowlerId?: string | null;
  batterRuns: number;
  extraRuns: number;
  extraType?: string | null;
  isWicket: boolean;
  dismissal?: string | null;
  dismissedPlayerId?: string | null;
  note: string;
  createdAt: string;
}

interface BackupInnings {
  id: string;
  matchId: string;
  number: number;
  battingTeamId: string;
  bowlingTeamId: string;
  strikerId?: string | null;
  nonStrikerId?: string | null;
  bowlerId?: string | null;
  status: string;
  createdAt: string;
  deliveries: BackupDelivery[];
}

interface BackupTeamPlayer {
  teamId: string;
  playerId: string;
  jerseyNumber?: number | null;
  isCaptain: boolean;
  isWicketkeeper: boolean;
  playingXI: boolean;
  substitute: boolean;
}

interface BackupTeam {
  id: string;
  tournamentId: string;
  name: string;
  shortName: string;
  logoUrl?: string | null;
  createdAt: string;
  players: BackupTeamPlayer[];
}

interface BackupTournamentAdmin {
  userId: string;
  tournamentId: string;
}

interface BackupTournament {
  id: string;
  name: string;
  slug: string;
  description: string;
  format: string;
  overs: number;
  startDate: string;
  endDate: string;
  venue: string;
  rules: string;
  prize: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  published: boolean;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
  teams: BackupTeam[];
  admins: BackupTournamentAdmin[];
}

interface BackupMatchScorer {
  userId: string;
  matchId: string;
}

interface BackupMatch {
  id: string;
  tournamentId: string;
  teamAId: string;
  teamBId: string;
  scheduledAt: string;
  venue: string;
  overs: number;
  status: string;
  featured: boolean;
  tossWinnerId?: string | null;
  battingFirstId?: string | null;
  winnerId?: string | null;
  result: string;
  createdAt: string;
  updatedAt: string;
  innings: BackupInnings[];
  scorers: BackupMatchScorer[];
}

interface BackupFile {
  schemaVersion?: number;
  exportedAt: string;
  users: BackupUser[];
  players: BackupPlayer[];
  tournaments: BackupTournament[];
  matches: BackupMatch[];
  pointsOverrides: {
    id: string;
    tournamentId: string;
    teamId: string;
    pointsDelta: number;
    reason: string;
    actorId: string;
    createdAt: string;
  }[];
  posts: {
    id: string;
    type: string;
    title: string;
    body: string;
    published: boolean;
    createdAt: string;
    updatedAt: string;
  }[];
  sponsors: {
    id: string;
    name: string;
    logoUrl?: string | null;
    websiteUrl?: string | null;
    active: boolean;
    sortOrder: number;
    createdAt: string;
    updatedAt: string;
  }[];
  settings: { id: string; contactEmail: string; contactPhone: string; contactLocation: string }[];
  activity: {
    id: string;
    actorId?: string | null;
    action: string;
    entityType: string;
    entityId: string;
    details: string;
    createdAt: string;
  }[];
}

async function confirm(question: string): Promise<boolean> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase() === "yes");
    });
  });
}

async function main() {
  const filename = process.argv[2];
  if (!filename) {
    console.error(
      "Usage: npm run db:restore -- backups/<filename>.json",
    );
    process.exitCode = 1;
    return;
  }

  const raw = await readFile(filename, "utf-8");
  const backup = JSON.parse(raw) as BackupFile;

  console.log(`\nBackup file : ${filename}`);
  console.log(`Exported at : ${backup.exportedAt}`);
  console.log(`Users       : ${backup.users?.length ?? 0}`);
  console.log(`Players     : ${backup.players?.length ?? 0}`);
  console.log(`Tournaments : ${backup.tournaments?.length ?? 0}`);
  console.log(`Matches     : ${backup.matches?.length ?? 0}`);
  console.log();
  console.log(
    "⚠️  This will DELETE all existing data in the database before restoring.",
  );
  console.log(
    "   Only run this against a fresh or throwaway database.",
  );
  console.log();

  const ok = await confirm('Type "yes" to continue: ');
  if (!ok) {
    console.log("Restore cancelled.");
    return;
  }

  console.log("\nClearing existing data…");
  // Delete in dependency order (children before parents)
  await prisma.$transaction([
    prisma.activityLog.deleteMany(),
    prisma.standingOverride.deleteMany(),
    prisma.delivery.deleteMany(),
    prisma.innings.deleteMany(),
    prisma.matchScorer.deleteMany(),
    prisma.match.deleteMany(),
    prisma.teamPlayer.deleteMany(),
    prisma.team.deleteMany(),
    prisma.tournamentAdmin.deleteMany(),
    prisma.tournament.deleteMany(),
    prisma.player.deleteMany(),
    prisma.sitePost.deleteMany(),
    prisma.sponsor.deleteMany(),
    prisma.siteSettings.deleteMany(),
    prisma.user.deleteMany(),
  ]);

  console.log("Restoring users…");
  // Users are restored without password hashes. A placeholder hash is set so
  // the row is valid; passwords must be reset after restore.
  const PLACEHOLDER_HASH =
    "$2a$12$PLACEHOLDER_HASH_RESTORE_REQUIRED_CHANGE_THIS_NOW_XXXXX";
  for (const u of backup.users ?? []) {
    await prisma.user.create({
      data: {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role as Parameters<typeof prisma.user.create>[0]["data"]["role"],
        authVersion: u.authVersion + 1, // force re-login after restore
        passwordHash: PLACEHOLDER_HASH,
        createdAt: new Date(u.createdAt),
        updatedAt: new Date(u.updatedAt),
      },
    });
  }

  console.log("Restoring players…");
  for (const p of backup.players ?? []) {
    await prisma.player.create({
      data: {
        id: p.id,
        name: p.name,
        email: p.email ?? null,
        phone: p.phone,
        battingStyle: p.battingStyle,
        bowlingStyle: p.bowlingStyle,
        createdAt: new Date(p.createdAt),
      },
    });
  }

  console.log("Restoring tournaments, teams, and rosters…");
  for (const t of backup.tournaments ?? []) {
    await prisma.tournament.create({
      data: {
        id: t.id,
        name: t.name,
        slug: t.slug,
        description: t.description,
        format: t.format as Parameters<typeof prisma.tournament.create>[0]["data"]["format"],
        overs: t.overs,
        startDate: new Date(t.startDate),
        endDate: new Date(t.endDate),
        venue: t.venue,
        rules: t.rules,
        prize: t.prize,
        logoUrl: t.logoUrl ?? null,
        bannerUrl: t.bannerUrl ?? null,
        published: t.published,
        featured: t.featured,
        createdAt: new Date(t.createdAt),
        updatedAt: new Date(t.updatedAt),
      },
    });
    for (const team of t.teams) {
      await prisma.team.create({
        data: {
          id: team.id,
          tournamentId: team.tournamentId,
          name: team.name,
          shortName: team.shortName,
          logoUrl: team.logoUrl ?? null,
          createdAt: new Date(team.createdAt),
        },
      });
      for (const tp of team.players) {
        await prisma.teamPlayer.create({
          data: {
            teamId: tp.teamId,
            playerId: tp.playerId,
            jerseyNumber: tp.jerseyNumber ?? null,
            isCaptain: tp.isCaptain,
            isWicketkeeper: tp.isWicketkeeper,
            playingXI: tp.playingXI,
            substitute: tp.substitute,
          },
        });
      }
    }
    for (const ta of t.admins ?? []) {
      await prisma.tournamentAdmin.create({
        data: { userId: ta.userId, tournamentId: ta.tournamentId },
      });
    }
  }

  console.log("Restoring matches, innings, and deliveries…");
  for (const m of backup.matches ?? []) {
    await prisma.match.create({
      data: {
        id: m.id,
        tournamentId: m.tournamentId,
        teamAId: m.teamAId,
        teamBId: m.teamBId,
        scheduledAt: new Date(m.scheduledAt),
        venue: m.venue,
        overs: m.overs,
        status: m.status as Parameters<typeof prisma.match.create>[0]["data"]["status"],
        featured: m.featured,
        tossWinnerId: m.tossWinnerId ?? null,
        battingFirstId: m.battingFirstId ?? null,
        winnerId: m.winnerId ?? null,
        result: m.result,
        createdAt: new Date(m.createdAt),
        updatedAt: new Date(m.updatedAt),
      },
    });
    for (const scorer of m.scorers ?? []) {
      await prisma.matchScorer.create({
        data: { userId: scorer.userId, matchId: scorer.matchId },
      });
    }
    for (const innings of m.innings ?? []) {
      await prisma.innings.create({
        data: {
          id: innings.id,
          matchId: innings.matchId,
          number: innings.number,
          battingTeamId: innings.battingTeamId,
          bowlingTeamId: innings.bowlingTeamId,
          strikerId: innings.strikerId ?? null,
          nonStrikerId: innings.nonStrikerId ?? null,
          bowlerId: innings.bowlerId ?? null,
          status: innings.status as Parameters<typeof prisma.innings.create>[0]["data"]["status"],
          createdAt: new Date(innings.createdAt),
        },
      });
      for (const delivery of innings.deliveries ?? []) {
        await prisma.delivery.create({
          data: {
            id: delivery.id,
            inningsId: delivery.inningsId,
            sequence: delivery.sequence,
            batterId: delivery.batterId ?? null,
            nonStrikerId: delivery.nonStrikerId ?? null,
            bowlerId: delivery.bowlerId ?? null,
            batterRuns: delivery.batterRuns,
            extraRuns: delivery.extraRuns,
            extraType: delivery.extraType ?? null,
            isWicket: delivery.isWicket,
            dismissal: delivery.dismissal ?? null,
            dismissedPlayerId: delivery.dismissedPlayerId ?? null,
            note: delivery.note,
            createdAt: new Date(delivery.createdAt),
          },
        });
      }
    }
  }

  console.log("Restoring standing overrides…");
  for (const o of backup.pointsOverrides ?? []) {
    await prisma.standingOverride.create({
      data: {
        id: o.id,
        tournamentId: o.tournamentId,
        teamId: o.teamId,
        pointsDelta: o.pointsDelta,
        reason: o.reason,
        actorId: o.actorId,
        createdAt: new Date(o.createdAt),
      },
    });
  }

  console.log("Restoring site content…");
  for (const p of backup.posts ?? []) {
    await prisma.sitePost.create({
      data: {
        id: p.id,
        type: p.type as Parameters<typeof prisma.sitePost.create>[0]["data"]["type"],
        title: p.title,
        body: p.body,
        published: p.published,
        createdAt: new Date(p.createdAt),
        updatedAt: new Date(p.updatedAt),
      },
    });
  }
  for (const s of backup.sponsors ?? []) {
    await prisma.sponsor.create({
      data: {
        id: s.id,
        name: s.name,
        logoUrl: s.logoUrl ?? null,
        websiteUrl: s.websiteUrl ?? null,
        active: s.active,
        sortOrder: s.sortOrder,
        createdAt: new Date(s.createdAt),
        updatedAt: new Date(s.updatedAt),
      },
    });
  }
  for (const setting of backup.settings ?? []) {
    await prisma.siteSettings.create({
      data: {
        id: setting.id,
        contactEmail: setting.contactEmail,
        contactPhone: setting.contactPhone,
        contactLocation: setting.contactLocation,
      },
    });
  }

  console.log("Restoring activity log…");
  for (const entry of backup.activity ?? []) {
    await prisma.activityLog.create({
      data: {
        id: entry.id,
        actorId: entry.actorId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        details: entry.details,
        createdAt: new Date(entry.createdAt),
      },
    });
  }

  console.log("\n✓ Restore complete.");
  console.log(
    "  Passwords were NOT restored. Users must reset their passwords.",
  );
  console.log(
    "  Run  npm run db:seed  to recreate the admin account.",
  );
}

main()
  .catch((error: unknown) => {
    console.error("\nRestore failed:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
