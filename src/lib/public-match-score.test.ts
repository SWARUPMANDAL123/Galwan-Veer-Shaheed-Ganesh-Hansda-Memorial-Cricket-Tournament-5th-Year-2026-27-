import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "@/app/api/matches/[id]/route";
import { prisma } from "@/lib/prisma";

test("public match API exposes each committed one-run delivery without caching", async (context) => {
  const deliveries: Array<{
    id: string;
    sequence: number;
    batterId: string;
    batterRuns: number;
    extraRuns: number;
    extraType: null;
    isWicket: boolean;
    dismissal: null;
    dismissedPlayerId: null;
    note: string;
    bowlerId: string;
    batter: { id: string; name: string };
    bowler: { id: string; name: string };
    dismissedPlayer: null;
  }> = [];
  const match = {
    id: "match-1",
    status: "LIVE",
    scheduledAt: new Date("2026-12-20T12:00:00.000Z"),
    venue: "Ground",
    overs: 20,
    tossWinnerId: null,
    battingFirstId: "team-a",
    winnerId: null,
    result: "",
    tournament: { id: "tournament-1", name: "Tournament", slug: "tournament", published: true },
    teamA: { id: "team-a", name: "Team A", shortName: "A", logoUrl: null },
    teamB: { id: "team-b", name: "Team B", shortName: "B", logoUrl: null },
    innings: [{
      id: "innings-1",
      number: 1,
      status: "IN_PROGRESS",
      strikerId: "batter-1",
      nonStrikerId: "batter-2",
      bowlerId: "bowler-1",
      battingTeam: { id: "team-a", name: "Team A", shortName: "A" },
      bowlingTeam: { id: "team-b", name: "Team B", shortName: "B" },
      deliveries,
    }],
  };

  const originalFindUnique = prisma.match.findUnique;
  context.after(() => {
    Reflect.set(prisma.match, "findUnique", originalFindUnique);
  });
  Reflect.set(prisma.match, "findUnique", async (args: { where: { id?: string } }) => {
    assert.equal(args.where.id, "match-1");
    return match as never;
  });

  const scoreOneRun = () => {
    const sequence = deliveries.length + 1;
    deliveries.push({
      id: `delivery-${sequence}`,
      sequence,
      batterId: "batter-1",
      batterRuns: 1,
      extraRuns: 0,
      extraType: null,
      isWicket: false,
      dismissal: null,
      dismissedPlayerId: null,
      note: "",
      bowlerId: "bowler-1",
      batter: { id: "batter-1", name: "Batter" },
      bowler: { id: "bowler-1", name: "Bowler" },
      dismissedPlayer: null,
    });
  };
  const readPublicScore = () =>
    GET(new Request("https://example.test/api/matches/match-1"), {
      params: Promise.resolve({ id: "match-1" }),
    });

  scoreOneRun();
  const firstResponse = await readPublicScore();
  const firstScore = await firstResponse.json();
  assert.equal(firstResponse.headers.get("cache-control"), "no-store, no-cache, must-revalidate, max-age=0");
  assert.equal(firstScore.innings[0].runs, 1);
  assert.equal(firstScore.innings[0].overs, "0.1");
  assert.equal(firstScore.innings[0].batting[0].runs, 1);
  assert.equal(firstScore.innings[0].bowling[0].runs, 1);

  scoreOneRun();
  scoreOneRun();
  const consecutiveResponse = await readPublicScore();
  const consecutiveScore = await consecutiveResponse.json();
  assert.equal(consecutiveScore.innings[0].runs, 3);
  assert.equal(consecutiveScore.innings[0].overs, "0.3");
  assert.equal(consecutiveScore.innings[0].deliveries.length, 3);
  assert.equal(consecutiveScore.innings[0].commentary.length, 3);
});
