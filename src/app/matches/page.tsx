import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { prisma } from "@/lib/prisma";
import { scoreSummary } from "@/lib/score";

export const dynamic = "force-dynamic";

export default async function MatchesPage() {
  const matches = await prisma.match.findMany({
    where: { tournament: { published: true }, status: { not: "CANCELLED" } },
    include: {
      tournament: { select: { name: true } },
      teamA: { select: { name: true, shortName: true } },
      teamB: { select: { name: true, shortName: true } },
      innings: { include: { deliveries: true }, orderBy: { number: "asc" } },
    },
    orderBy: [{ status: "asc" }, { scheduledAt: "asc" }],
  });
  return <>
    <SiteHeader />
    <main className="container" style={{ paddingTop: 35, paddingBottom: 60 }}>
      <div className="page-title"><div><span className="eyebrow">Match centre</span><h1>Fixtures & results</h1><p>Follow live cricket, upcoming matches and completed scorecards.</p></div></div>
      <div className="card">
        {matches.map((match) => {
          const latest = match.innings[match.innings.length - 1];
          const score = latest ? scoreSummary(latest.deliveries, match.overs) : null;
          return <Link key={match.id} href={`/matches/${match.id}`} className="match-row" style={{ padding: "14px 0" }}>
            <div><span className={`pill ${match.status === "LIVE" ? "live" : ""}`}>{match.status.toLowerCase()}</span><div className="score-sub" style={{ marginTop: 6 }}>{match.tournament.name}</div></div>
            <div><div className="match-teams"><span>{match.teamA.name}</span><span className="versus">v</span><span>{match.teamB.name}</span></div><div className="score-sub">{match.result || new Date(match.scheduledAt).toLocaleString()} · {match.venue}</div></div>
            <div>{score ? <><div className="score">{latest?.battingTeamId === match.teamAId ? match.teamA.shortName : match.teamB.shortName} {score.runs}/{score.wickets}</div><div className="score-sub">Overs {score.overs}</div></> : <div className="score-sub">Open match centre →</div>}</div>
          </Link>;
        })}
        {!matches.length && <div className="empty">There are no published matches yet.</div>}
      </div>
    </main>
  </>;
}
