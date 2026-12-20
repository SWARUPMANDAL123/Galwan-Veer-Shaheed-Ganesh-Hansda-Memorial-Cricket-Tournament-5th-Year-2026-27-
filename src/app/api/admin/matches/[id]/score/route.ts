import { InningsStatus, MatchStatus, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { canScoreMatch } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { scoreSummary } from "@/lib/score";

const extraTypeSchema = z.enum(["WIDE", "NO_BALL", "BYE", "LEG_BYE", "PENALTY"]).nullable();
const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("delivery"),
    batterRuns: z.number().int().min(0).max(100).default(0),
    extraRuns: z.number().int().min(0).max(100).default(0),
    extraType: extraTypeSchema.default(null),
    isWicket: z.boolean().default(false),
    dismissal: z.string().max(40).optional(),
    dismissedPlayerId: z.string().nullable().optional(),
    note: z.string().max(240).default(""),
  }),
  z.object({ action: z.literal("undo") }),
  z.object({
    action: z.literal("edit"),
    inningsId: z.string().min(1),
    deliveryId: z.string().min(1),
    batterRuns: z.number().int().min(0).max(100),
    extraRuns: z.number().int().min(0).max(100),
    extraType: extraTypeSchema,
    isWicket: z.boolean(),
    dismissal: z.string().max(40).optional(),
    dismissedPlayerId: z.string().nullable().optional(),
    note: z.string().max(240).default(""),
  }),
  z.object({
    action: z.literal("players"),
    strikerId: z.string().nullable(),
    nonStrikerId: z.string().nullable(),
    bowlerId: z.string().nullable(),
  }),
  z.object({ action: z.literal("end_innings") }),
]);

type RouteContext = { params: Promise<{ id: string }> };

function isExpectedScoringError(error: unknown): error is Error {
  if (!(error instanceof Error)) return false;
  return [
    "Striker, non-striker, and bowler must be different players",
    "Selected player does not belong to the correct team",
    "Dismissed player must be the current batter",
    "Choose the striker, non-striker, and bowler before recording a delivery",
    "There are no deliveries to undo",
    "You can only edit deliveries from the latest innings",
    "Delivery not found in this innings",
    "Dismissed player must belong to the batting team",
    "The innings has reached its over limit",
  ].includes(error.message);
}

async function finishSecondInnings(
  tx: Prisma.TransactionClient,
  matchId: string,
  battingTeamId: string,
  firstInningsNumber: number,
  runs: number,
  wickets: number,
) {
  if (firstInningsNumber !== 2) return;
  const firstInnings = await tx.innings.findUnique({
    where: { matchId_number: { matchId, number: 1 } },
    include: { deliveries: true },
  });
  if (!firstInnings) throw new Error("First innings not found");
  const firstScore = scoreSummary(firstInnings.deliveries, 10000).runs;
  let winnerId: string | null;
  let result: string;
  if (runs > firstScore) {
    winnerId = battingTeamId;
    const team = await tx.team.findUniqueOrThrow({
      where: { id: battingTeamId },
      select: { shortName: true },
    });
    const wicketsRemaining = Math.max(1, 10 - wickets);
    result = `${team.shortName} won by ${wicketsRemaining} wicket${wicketsRemaining === 1 ? "" : "s"}`;
  } else if (runs === firstScore) {
    winnerId = null;
    result = "Match tied";
  } else {
    winnerId = firstInnings.battingTeamId;
    const team = await tx.team.findUniqueOrThrow({
      where: { id: winnerId },
      select: { shortName: true },
    });
    result = `${team.shortName} won by ${firstScore - runs} runs`;
  }
  await tx.match.update({
    where: { id: matchId },
    data: { status: MatchStatus.COMPLETED, winnerId, result },
  });
}

export async function POST(request: Request, { params }: RouteContext) {
  const user = (await auth())?.user;
  if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: matchId } = await params;
  if (!(await canScoreMatch(user.id, user.role, matchId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = actionSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid scoring action" },
      { status: 400 },
    );
  }

  // Validate delivery-level rules that do not need DB state
  const action = parsed.data;
  if ((action.action === "delivery" || action.action === "edit") && action.extraType === "WIDE" && action.extraRuns < 1) {
    return NextResponse.json({ error: "A wide must add at least one extra run" }, { status: 400 });
  }
  if ((action.action === "delivery" || action.action === "edit") && action.extraType === "NO_BALL" && action.extraRuns < 1) {
    return NextResponse.json({ error: "A no-ball must add at least one extra run" }, { status: 400 });
  }
  if (
    (action.action === "delivery" || action.action === "edit") &&
    action.isWicket &&
    action.extraType === "WIDE" &&
    action.dismissal !== "Run out"
  ) {
    return NextResponse.json({ error: "Only a run out can be recorded on a wide" }, { status: 400 });
  }
  if (
    (action.action === "delivery" || action.action === "edit") &&
    action.isWicket &&
    action.extraType === "NO_BALL" &&
    action.dismissal !== "Run out" &&
    action.dismissal !== "Obstructing the field"
  ) {
    return NextResponse.json(
      { error: "Only a run out or obstruction can be recorded on a no-ball" },
      { status: 400 },
    );
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const logAndReturn = async <T>(value: T) => {
        await tx.activityLog.create({
          data: {
            actorId: user.id,
            action: `SCORING_${action.action.toUpperCase()}`,
            entityType: "Match",
            entityId: matchId,
          },
        });
        return value;
      };

      // Lock the match row for the entire transaction so concurrent scoring
      // requests are serialised. This prevents duplicate sequence numbers,
      // duplicate innings, and inconsistent scorecards.
      const [matchRow] = await tx.$queryRaw<
        {
          id: string;
          status: string;
          overs: number;
          teamAId: string;
          teamBId: string;
        }[]
      >`SELECT "id", "status", "overs", "teamAId", "teamBId"
        FROM "Match"
        WHERE "id" = ${matchId}
        FOR UPDATE`;

      if (!matchRow) throw Object.assign(new Error("Match not found"), { status: 404 });

      if (
        matchRow.status !== MatchStatus.LIVE &&
        !(
          matchRow.status === MatchStatus.PAUSED &&
          (action.action === "edit" || action.action === "undo")
        )
      ) {
        throw Object.assign(
          new Error("Match is not live; resume it before scoring"),
          { status: 409 },
        );
      }

      const latestInnings = await tx.innings.findFirst({
        where: { matchId },
        orderBy: { number: "desc" },
      });

      if (!latestInnings) {
        throw Object.assign(new Error("Start an innings before scoring"), { status: 409 });
      }

      const innings = latestInnings;

      if (
        innings.status === InningsStatus.COMPLETED &&
        action.action !== "edit" &&
        action.action !== "undo"
      ) {
        throw Object.assign(
          new Error("The innings has ended; only delivery corrections are allowed"),
          { status: 409 },
        );
      }

      // ---- players action ------------------------------------------------
      if (action.action === "players") {
        const battingIds = [action.strikerId, action.nonStrikerId].filter(
          (v): v is string => Boolean(v),
        );
        const bowlingIds = [action.bowlerId].filter((v): v is string => Boolean(v));
        if (
          new Set(battingIds).size !== battingIds.length ||
          battingIds.some((pid) => bowlingIds.includes(pid))
        ) {
          throw new Error("Striker, non-striker, and bowler must be different players");
        }
        const checks = await Promise.all([
          ...battingIds.map((playerId) =>
            tx.teamPlayer.findUnique({
              where: { teamId_playerId: { teamId: innings.battingTeamId, playerId } },
            }),
          ),
          ...bowlingIds.map((playerId) =>
            tx.teamPlayer.findUnique({
              where: { teamId_playerId: { teamId: innings.bowlingTeamId, playerId } },
            }),
          ),
        ]);
        if (checks.some((row) => !row)) {
          throw new Error("Selected player does not belong to the correct team");
        }
        return logAndReturn(await tx.innings.update({
          where: { id: innings.id },
          data: {
            strikerId: action.strikerId,
            nonStrikerId: action.nonStrikerId,
            bowlerId: action.bowlerId,
          },
        }));
      }

      // Fetch deliveries with the lock already held on the match row
      const deliveries = await tx.delivery.findMany({
        where: { inningsId: innings.id },
        orderBy: { sequence: "asc" },
      });

      // ---- undo action ---------------------------------------------------
      if (action.action === "undo") {
        const last = deliveries[deliveries.length - 1];
        if (!last) throw new Error("There are no deliveries to undo");
        await tx.delivery.delete({ where: { id: last.id } });
        return logAndReturn(await tx.innings.update({
          where: { id: innings.id },
          data: {
            strikerId: last.batterId,
            nonStrikerId: last.nonStrikerId,
            bowlerId: last.bowlerId,
            status: InningsStatus.IN_PROGRESS,
          },
        }));
      }

      // ---- edit action ---------------------------------------------------
      if (action.action === "edit") {
        if (action.inningsId !== innings.id) {
          throw new Error("You can only edit deliveries from the latest innings");
        }
        const existing = deliveries.find((d) => d.id === action.deliveryId);
        if (!existing) throw new Error("Delivery not found in this innings");
        if (action.isWicket && action.dismissedPlayerId) {
          const member = await tx.teamPlayer.findUnique({
            where: {
              teamId_playerId: {
                teamId: innings.battingTeamId,
                playerId: action.dismissedPlayerId,
              },
            },
          });
          if (!member) throw new Error("Dismissed player must belong to the batting team");
        }
        const updated = await tx.delivery.update({
          where: { id: action.deliveryId },
          data: {
            batterRuns: action.batterRuns,
            extraRuns: action.extraRuns,
            extraType: action.extraType,
            isWicket: action.isWicket,
            dismissal: action.isWicket ? action.dismissal ?? "out" : null,
            dismissedPlayerId: action.isWicket
              ? (action.dismissedPlayerId ?? existing.batterId)
              : null,
            note: action.note,
          },
        });
        const amended = deliveries.map((d) => (d.id === updated.id ? updated : d));
        const summary = scoreSummary(amended, matchRow.overs);
        return logAndReturn(await tx.innings.update({
          where: { id: innings.id },
          data: {
            status:
              summary.wickets >= 10 || summary.legalBalls >= matchRow.overs * 6
                ? InningsStatus.COMPLETED
                : InningsStatus.IN_PROGRESS,
          },
        }));
      }

      // ---- end_innings action --------------------------------------------
      const summaryBefore = scoreSummary(deliveries, matchRow.overs);
      if (action.action === "end_innings") {
        const closed = await tx.innings.update({
          where: { id: innings.id },
          data: { status: InningsStatus.COMPLETED },
        });
        await finishSecondInnings(
          tx,
          matchId,
          innings.battingTeamId,
          innings.number,
          summaryBefore.runs,
          summaryBefore.wickets,
        );
        return logAndReturn(closed);
      }

      // ---- delivery action -----------------------------------------------
      if (summaryBefore.legalBalls >= matchRow.overs * 6) {
        throw new Error("The innings has reached its over limit");
      }
      if (summaryBefore.wickets >= 10) {
        throw new Error("The innings has ended; only delivery corrections are allowed");
      }
      if (!innings.strikerId || !innings.nonStrikerId || !innings.bowlerId) {
        throw new Error(
          "Choose the striker, non-striker, and bowler before recording a delivery",
        );
      }
      if (action.isWicket) {
        const dismissedPlayerId = action.dismissedPlayerId ?? innings.strikerId;
        if (![innings.strikerId, innings.nonStrikerId].includes(dismissedPlayerId)) {
          throw new Error("Dismissed player must be the current batter");
        }
      }

      // sequence is deliveries.length + 1; the UNIQUE constraint on
      // (inningsId, sequence) is the final backstop against duplicates if
      // somehow two requests slip through (they can't — the FOR UPDATE lock
      // serialises them — but the constraint provides defence-in-depth).
      const sequence = deliveries.length + 1;
      const delivery = await tx.delivery.create({
        data: {
          inningsId: innings.id,
          sequence,
          batterId: innings.strikerId,
          nonStrikerId: innings.nonStrikerId,
          bowlerId: innings.bowlerId,
          batterRuns: action.batterRuns,
          extraRuns: action.extraRuns,
          extraType: action.extraType,
          isWicket: action.isWicket,
          dismissal: action.isWicket ? action.dismissal ?? "out" : null,
          dismissedPlayerId: action.isWicket
            ? (action.dismissedPlayerId ?? innings.strikerId)
            : null,
          note: action.note,
        },
      });

      const completedDeliveries = [...deliveries, delivery];
      const summary = scoreSummary(completedDeliveries, matchRow.overs);
      const legal =
        action.extraType !== "WIDE" && action.extraType !== "NO_BALL";

      let strikerId: string | null = innings.strikerId;
      let nonStrikerId: string | null = innings.nonStrikerId;
      if ((action.batterRuns + action.extraRuns) % 2 === 1) {
        [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
      }
      if (legal && summary.legalBalls > 0 && summary.legalBalls % 6 === 0) {
        [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
      }
      if (action.isWicket) {
        if (delivery.dismissedPlayerId === strikerId) strikerId = null;
        else if (delivery.dismissedPlayerId === nonStrikerId) nonStrikerId = null;
      }

      const inningsEnded =
        summary.wickets >= 10 || summary.legalBalls >= matchRow.overs * 6;
      let targetReached = false;
      if (innings.number === 2) {
        const first = await tx.innings.findUnique({
          where: { matchId_number: { matchId, number: 1 } },
          include: { deliveries: true },
        });
        if (first) {
          targetReached =
            summary.runs > scoreSummary(first.deliveries, matchRow.overs).runs;
        }
      }
      const matchEnded =
        innings.number === 2 && (targetReached || inningsEnded);

      const updatedInnings = await tx.innings.update({
        where: { id: innings.id },
        data: {
          strikerId,
          nonStrikerId,
          status:
            inningsEnded || matchEnded
              ? InningsStatus.COMPLETED
              : InningsStatus.IN_PROGRESS,
        },
      });
      if (matchEnded) {
        await finishSecondInnings(
          tx,
          matchId,
          innings.battingTeamId,
          innings.number,
          summary.runs,
          summary.wickets,
        );
      }
      return logAndReturn(updatedInnings);
    });

    return NextResponse.json({ ok: true, result });
  } catch (error) {
    const err = error as Error & { status?: number };
    // HTTP status attached by our throwing code
    if (err.status) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (isExpectedScoringError(error)) {
      const status =
        (error as Error).message.includes("over limit") ? 409 : 400;
      return NextResponse.json({ error: (error as Error).message }, { status });
    }
    console.error("Scoring action failed", error);
    return NextResponse.json(
      { error: "Scoring action could not be saved" },
      { status: 500 },
    );
  }
}
