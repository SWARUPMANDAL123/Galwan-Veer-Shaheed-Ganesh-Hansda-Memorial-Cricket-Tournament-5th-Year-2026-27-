import type { Delivery } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scoreSummary } from "@/lib/score";

const tournamentInclude = {
  teams: { select: { id: true, name: true, shortName: true, logoUrl: true } },
  matches: {
    where: { status: "COMPLETED" as const },
    include: { innings: { include: { deliveries: true } } },
  },
};

type StandingsInput = {
  id: string;
  name: string;
  slug: string;
  teams: { id: string; name: string; shortName: string; logoUrl: string | null }[];
  matches: {
    teamAId: string;
    teamBId: string;
    winnerId: string | null;
    overs: number;
    innings: { battingTeamId: string; deliveries: Delivery[] }[];
  }[];
};

function calculate(tournament: StandingsInput, overrides: { teamId: string; pointsDelta: number }[]) {
  const table = new Map(
    tournament.teams.map((team) => [
      team.id,
      {
        team,
        played: 0,
        won: 0,
        lost: 0,
        noResults: 0,
        points: 0,
        runsFor: 0,
        ballsFor: 0,
        runsAgainst: 0,
        ballsAgainst: 0,
      },
    ]),
  );
  for (const match of tournament.matches) {
    const inningByTeam = new Map<string, { runs: number; balls: number }>();
    for (const inning of match.innings) {
      const summary = scoreSummary(inning.deliveries, match.overs);
      inningByTeam.set(inning.battingTeamId, {
        runs: summary.runs,
        balls: summary.allOut ? match.overs * 6 : summary.legalBalls,
      });
    }
    for (const teamId of [match.teamAId, match.teamBId]) {
      const row = table.get(teamId);
      if (!row) continue;
      row.played += 1;
      const batting = inningByTeam.get(teamId);
      const bowling = inningByTeam.get(teamId === match.teamAId ? match.teamBId : match.teamAId);
      if (batting) {
        row.runsFor += batting.runs;
        row.ballsFor += batting.balls;
      }
      if (bowling) {
        row.runsAgainst += bowling.runs;
        row.ballsAgainst += bowling.balls;
      }
      if (!match.winnerId || inningByTeam.size < 2) {
        row.noResults += 1;
        row.points += 1;
      } else if (match.winnerId === teamId) {
        row.won += 1;
        row.points += 2;
      } else {
        row.lost += 1;
      }
    }
  }
  for (const override of overrides) {
    const row = table.get(override.teamId);
    if (row) row.points += override.pointsDelta;
  }
  return [...table.values()]
    .map((row) => ({
      ...row.team,
      played: row.played,
      won: row.won,
      lost: row.lost,
      noResults: row.noResults,
      points: row.points,
      netRunRate:
        (row.runsFor / (row.ballsFor || 1)) * 6 -
        (row.runsAgainst / (row.ballsAgainst || 1)) * 6,
    }))
    .sort((a, b) => b.points - a.points || b.netRunRate - a.netRunRate || a.name.localeCompare(b.name));
}

async function getStandings(where: { id?: string; slug?: string; published?: boolean }) {
  const tournament = await prisma.tournament.findFirst({ where, include: tournamentInclude });
  if (!tournament) return null;
  const overrides = await prisma.standingOverride.findMany({
    where: { tournamentId: tournament.id },
    select: { teamId: true, pointsDelta: true },
  });
  return {
    tournament: { id: tournament.id, name: tournament.name, slug: tournament.slug },
    standings: calculate(tournament, overrides),
  };
}

export function getPublishedStandings(slug: string) {
  return getStandings({ slug, published: true });
}

export function getTournamentStandingsById(id: string) {
  return getStandings({ id });
}
