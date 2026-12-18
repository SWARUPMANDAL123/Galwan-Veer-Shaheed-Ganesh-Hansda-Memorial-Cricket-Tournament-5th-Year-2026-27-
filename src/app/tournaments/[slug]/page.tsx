import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { prisma } from "@/lib/prisma";
import { getPublishedStandings } from "@/lib/standings";
import { scoreSummary } from "@/lib/score";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

export default async function TournamentPage({ params }: PageProps) {
  const { slug } = await params;
  const [tournament, table] = await Promise.all([
    prisma.tournament.findUnique({
      where: { slug, published: true },
      include: {
        teams: { include: { players: { include: { player: true } } }, orderBy: { name: "asc" } },
        matches: {
          include: {
            teamA: true,
            teamB: true,
            innings: { include: { deliveries: true }, orderBy: { number: "asc" } },
          },
          orderBy: { scheduledAt: "asc" },
        },
      },
    }),
    getPublishedStandings(slug),
  ]);
  if (!tournament || !table) notFound();
  const matches = tournament.matches.filter((match) => match.status !== "CANCELLED");
  return <>
    <SiteHeader />
    <main>
      <section className="hero" style={{ paddingTop: 44, paddingBottom: 45, backgroundImage: tournament.bannerUrl ? `linear-gradient(90deg,#10221ae8,#174e34b0),url("${tournament.bannerUrl}")` : undefined, backgroundSize: "cover", backgroundPosition: "center" }}>
        <div className="hero-content">
          <span className="eyebrow">{tournament.format.replace("_", " ")} tournament</span>
          <h1 className="tournament-page-title">{tournament.name}</h1>
          <p>{tournament.description || `${tournament.overs}-over cricket tournament${tournament.venue ? ` at ${tournament.venue}` : ""}.`}</p>
          <div className="tournament-hero-meta">{new Date(tournament.startDate).toLocaleDateString()} – {new Date(tournament.endDate).toLocaleDateString()} · {tournament.teams.length} teams · {matches.length} matches</div>
        </div>
      </section>
      <div className="container" style={{ paddingTop: 28, paddingBottom: 52 }}>
        {tournament.prize && <div className="notice"><strong>Prize:</strong> {tournament.prize}</div>}
        <section className="panel" id="points-table">
          <div className="panel-head"><div><h2>Points table</h2><p>Standings are calculated from completed match results.</p></div></div>
          <div className="table-wrap"><table className="data-table">
            <thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>L</th><th>NR</th><th>Pts</th><th>NRR</th></tr></thead>
            <tbody>{table.standings.length ? table.standings.map((row, index) => <tr key={row.id}><td>{index + 1}</td><td><strong>{row.name}</strong></td><td>{row.played}</td><td>{row.won}</td><td>{row.lost}</td><td>{row.noResults}</td><td><strong>{row.points}</strong></td><td>{row.netRunRate.toFixed(3)}</td></tr>) : <tr><td colSpan={8} className="empty">Teams will appear once registered.</td></tr>}</tbody>
          </table></div>
        </section>
        <section className="section" style={{ paddingBottom: 16 }}>
          <div className="section-heading"><div><span className="eyebrow">The line-up</span><h2>Teams & players</h2></div></div>
          <div className="card-grid">
            {tournament.teams.map((team) => <article className="card" key={team.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {team.logoUrl && <Image src={team.logoUrl} alt="" width={40} height={40} unoptimized style={{ width: 40, height: 40, objectFit: "contain" }} />}
                <span className="pill">{team.shortName}</span>
              </div><h3 className="public-team-title">{team.name}</h3>
              <p className="public-team-count">{team.players.length} registered players</p>
              <div className="public-team-roster">{team.players.slice(0, 7).map((member) => <div key={member.playerId}>{member.player.name}{member.isCaptain ? " · Captain" : ""}{member.isWicketkeeper ? " · WK" : ""}</div>)}</div>
            </article>)}
            {!tournament.teams.length && <div className="card empty">Teams will be announced soon.</div>}
          </div>
        </section>
        <section className="section" style={{ paddingTop: 17 }}>
          <div className="section-heading"><div><span className="eyebrow">The fixtures</span><h2>Matches</h2></div></div>
          <div className="card">
            {matches.map((match, index) => {
              const latest = match.innings[match.innings.length - 1];
              const summary = latest ? scoreSummary(latest.deliveries, match.overs) : null;
              return <Link key={match.id} className="match-row" href={`/matches/${match.id}`} style={{ padding: "14px 0" }}>
                <div><span className={`pill ${match.status === "LIVE" ? "live" : ""}`}>{match.status.toLowerCase()}</span><div className="score-sub" style={{ marginTop: 6 }}>Match {index + 1}</div></div>
                <div><div className="match-teams"><span>{match.teamA.name}</span><span className="versus">v</span><span>{match.teamB.name}</span></div><div className="score-sub">{match.result || new Date(match.scheduledAt).toLocaleString()} · {match.venue}</div></div>
                <div>{summary ? <><div className="score">{latest?.battingTeamId === match.teamAId ? match.teamA.shortName : match.teamB.shortName} {summary.runs}/{summary.wickets}</div><div className="score-sub">{summary.overs} overs</div></> : <div className="score-sub">Match centre →</div>}</div>
              </Link>;
            })}
            {!matches.length && <div className="empty">Fixtures will be announced soon.</div>}
          </div>
        </section>
        {tournament.rules && <section className="section"><div className="section-heading"><div><span className="eyebrow">Tournament details</span><h2>Rules</h2></div></div><div className="card tournament-rules">{tournament.rules}</div></section>}
      </div>
    </main>
  </>;
}
