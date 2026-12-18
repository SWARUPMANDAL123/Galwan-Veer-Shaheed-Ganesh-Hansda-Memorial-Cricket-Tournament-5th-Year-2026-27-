import { MatchStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canScoreMatch } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const startSchema = z.object({
  battingTeamId: z.string().optional(),
  strikerId: z.string().min(1),
  nonStrikerId: z.string().min(1),
  bowlerId: z.string().min(1),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!(await canScoreMatch(user.id, user.role, id))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = startSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid innings setup" }, { status: 400 });
  }

  // Validate player IDs before entering the transaction
  const playerIds = [parsed.data.strikerId, parsed.data.nonStrikerId, parsed.data.bowlerId];
  if (new Set(playerIds).size !== playerIds.length) {
    return NextResponse.json(
      { error: "Striker, non-striker, and bowler must be different players" },
      { status: 400 },
    );
  }

  try {
    const innings = await prisma.$transaction(async (tx) => {
      // Lock the match row for the duration of this transaction so that two
      // simultaneous "start innings" requests cannot both pass the guard checks
      // and both attempt to insert the same innings number.
      const [match] = await tx.$queryRaw<
        {
          id: string;
          teamAId: string;
          teamBId: string;
          status: string;
          battingFirstId: string | null;
          overs: number;
        }[]
      >`SELECT "id", "teamAId", "teamBId", "status", "battingFirstId", "overs"
        FROM "Match"
        WHERE "id" = ${id}
        FOR UPDATE`;

      if (!match) throw Object.assign(new Error("Match not found"), { status: 404 });

      if (
        match.status !== MatchStatus.SCHEDULED &&
        match.status !== MatchStatus.LIVE
      ) {
        throw Object.assign(new Error("This match cannot be started"), { status: 409 });
      }

      const existingInnings = await tx.innings.findMany({
        where: { matchId: id },
        orderBy: { number: "desc" },
      });

      const previous = existingInnings[0];
      if (previous && previous.status !== "COMPLETED") {
        throw Object.assign(
          new Error("End the current innings before starting another"),
          { status: 409 },
        );
      }
      if (existingInnings.length >= 2) {
        throw Object.assign(
          new Error("Both innings have already started"),
          { status: 409 },
        );
      }

      const number = existingInnings.length + 1;
      const battingTeamId =
        parsed.data.battingTeamId ??
        (number === 1
          ? match.battingFirstId
          : match.teamAId === previous?.battingTeamId
            ? match.teamBId
            : match.teamAId);

      const teams = [match.teamAId, match.teamBId];
      if (!battingTeamId || !teams.includes(battingTeamId)) {
        throw Object.assign(
          new Error("Select a batting team from this match"),
          { status: 400 },
        );
      }
      const bowlingTeamId = teams.find((teamId) => teamId !== battingTeamId)!;

      const rosterChecks = await Promise.all([
        tx.teamPlayer.findUnique({
          where: { teamId_playerId: { teamId: battingTeamId, playerId: parsed.data.strikerId } },
        }),
        tx.teamPlayer.findUnique({
          where: { teamId_playerId: { teamId: battingTeamId, playerId: parsed.data.nonStrikerId } },
        }),
        tx.teamPlayer.findUnique({
          where: { teamId_playerId: { teamId: bowlingTeamId, playerId: parsed.data.bowlerId } },
        }),
      ]);
      if (rosterChecks.some((entry) => !entry)) {
        throw Object.assign(
          new Error("Selected players must be on the correct team roster"),
          { status: 400 },
        );
      }

      const [battingXI, bowlingXI] = await Promise.all([
        tx.teamPlayer.count({ where: { teamId: battingTeamId, playingXI: true } }),
        tx.teamPlayer.count({ where: { teamId: bowlingTeamId, playingXI: true } }),
      ]);
      if (battingXI) {
        const selected = await tx.teamPlayer.findMany({
          where: {
            teamId: battingTeamId,
            playerId: { in: [parsed.data.strikerId, parsed.data.nonStrikerId] },
          },
          select: { playingXI: true },
        });
        if (selected.length !== 2 || selected.some((p) => !p.playingXI)) {
          throw Object.assign(
            new Error("Starting batters must be in the selected playing XI"),
            { status: 400 },
          );
        }
      }
      if (bowlingXI) {
        const selectedBowler = await tx.teamPlayer.findUnique({
          where: { teamId_playerId: { teamId: bowlingTeamId, playerId: parsed.data.bowlerId } },
          select: { playingXI: true },
        });
        if (!selectedBowler?.playingXI) {
          throw Object.assign(
            new Error("Starting bowler must be in the selected playing XI"),
            { status: 400 },
          );
        }
      }

      const created = await tx.innings.create({
        data: {
          matchId: id,
          number,
          battingTeamId,
          bowlingTeamId,
          strikerId: parsed.data.strikerId,
          nonStrikerId: parsed.data.nonStrikerId,
          bowlerId: parsed.data.bowlerId,
        },
      });
      await tx.match.update({
        where: { id },
        data: { status: MatchStatus.LIVE },
      });
      await tx.activityLog.create({
        data: {
          actorId: user.id,
          action: "START_INNINGS",
          entityType: "Match",
          entityId: id,
          details: String(number),
        },
      });
      return created;
    });

    return NextResponse.json(innings, { status: 201 });
  } catch (error) {
    const err = error as Error & { status?: number };
    if (err.status) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Start innings failed", error);
    return NextResponse.json({ error: "Could not start innings" }, { status: 500 });
  }
}
