import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { commentaryFor, scoreSummary } from "@/lib/score";

type RouteContext = { params: Promise<{ id: string }> };
const noStoreHeaders = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const match = await prisma.match.findUnique({
    where: { id },
    include: {
      tournament: { select: { id: true, name: true, slug: true, published: true } },
      teamA: { select: { id: true, name: true, shortName: true, logoUrl: true } },
      teamB: { select: { id: true, name: true, shortName: true, logoUrl: true } },
      innings: {
        orderBy: { number: "asc" },
        include: {
          deliveries: {
            orderBy: { sequence: "asc" },
            include: {
              batter: { select: { id: true, name: true } },
              bowler: { select: { id: true, name: true } },
              dismissedPlayer: { select: { id: true, name: true } },
            },
          },
          battingTeam: { select: { id: true, name: true, shortName: true } },
          bowlingTeam: { select: { id: true, name: true, shortName: true } },
        },
      },
    },
  });
  if (!match || !match.tournament.published) {
    return NextResponse.json(
      { error: "Match not found" },
      { status: 404, headers: noStoreHeaders },
    );
  }
  const innings = match.innings.map((inn) => {
    const summary = scoreSummary(inn.deliveries, match.overs);
    const batters = new Map<string, { playerId: string; name: string; runs: number; balls: number; fours: number; sixes: number; dismissal: string }>();
    const bowlers = new Map<string, { playerId: string; name: string; balls: number; runs: number; wickets: number }>();
    for (const delivery of inn.deliveries) {
      if (delivery.batterId && delivery.batter) {
        const row = batters.get(delivery.batterId) ?? {
          playerId: delivery.batterId,
          name: delivery.batter.name,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          dismissal: "",
        };
        row.runs += delivery.batterRuns;
        if (delivery.extraType !== "WIDE") row.balls += 1;
        if (delivery.batterRuns === 4) row.fours += 1;
        if (delivery.batterRuns === 6) row.sixes += 1;
        if (delivery.dismissedPlayerId === delivery.batterId) {
          row.dismissal = delivery.dismissal || "out";
        }
        batters.set(delivery.batterId, row);
      }
      if (delivery.isWicket && delivery.dismissedPlayerId && delivery.dismissedPlayer) {
        const row = batters.get(delivery.dismissedPlayerId) ?? {
          playerId: delivery.dismissedPlayerId,
          name: delivery.dismissedPlayer.name,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          dismissal: "",
        };
        row.dismissal = delivery.dismissal || "out";
        batters.set(delivery.dismissedPlayerId, row);
      }
      if (delivery.bowlerId && delivery.bowler) {
        const row = bowlers.get(delivery.bowlerId) ?? {
          playerId: delivery.bowlerId,
          name: delivery.bowler.name,
          balls: 0,
          runs: 0,
          wickets: 0,
        };
        if (delivery.extraType !== "WIDE" && delivery.extraType !== "NO_BALL") row.balls += 1;
        if (!["BYE", "LEG_BYE", "PENALTY"].includes(delivery.extraType || "")) {
          row.runs += delivery.batterRuns + delivery.extraRuns;
        }
        if (delivery.isWicket && !["Run out", "Retired hurt", "Obstructing the field"].includes(delivery.dismissal || "")) {
          row.wickets += 1;
        }
        bowlers.set(delivery.bowlerId, row);
      }
    }
    let legalBallIndex = 0;
    const commentary = inn.deliveries.map((delivery) => {
      const item = {
        text: commentaryFor(delivery, legalBallIndex),
        batter: delivery.batter?.name ?? "Batter",
        bowler: delivery.bowler?.name ?? "Bowler",
      };
      if (delivery.extraType !== "WIDE" && delivery.extraType !== "NO_BALL") legalBallIndex += 1;
      return item;
    });
    return {
      id: inn.id,
      number: inn.number,
      status: inn.status,
      strikerId: inn.strikerId,
      nonStrikerId: inn.nonStrikerId,
      bowlerId: inn.bowlerId,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      ...summary,
      batting: [...batters.values()],
      bowling: [...bowlers.values()].map((bowler) => ({
        ...bowler,
        overs: `${Math.floor(bowler.balls / 6)}.${bowler.balls % 6}`,
      })),
      commentary: commentary.slice(-30).reverse(),
      deliveries: inn.deliveries.map((delivery) => ({
        id: delivery.id,
        sequence: delivery.sequence,
        batterId: delivery.batterId,
        bowlerId: delivery.bowlerId,
        batterRuns: delivery.batterRuns,
        extraRuns: delivery.extraRuns,
        extraType: delivery.extraType,
        isWicket: delivery.isWicket,
        dismissal: delivery.dismissal,
        note: delivery.note,
      })),
    };
  });
  return NextResponse.json(
    {
      id: match.id,
      status: match.status,
      scheduledAt: match.scheduledAt,
      venue: match.venue,
      overs: match.overs,
      tossWinnerId: match.tossWinnerId,
      battingFirstId: match.battingFirstId,
      winnerId: match.winnerId,
      result: match.result,
      tournament: {
        id: match.tournament.id,
        name: match.tournament.name,
        slug: match.tournament.slug,
      },
      teamA: match.teamA,
      teamB: match.teamB,
      innings,
    },
    { headers: noStoreHeaders },
  );
}
