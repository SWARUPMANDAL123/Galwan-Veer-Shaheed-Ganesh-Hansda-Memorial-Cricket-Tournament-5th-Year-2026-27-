import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function TournamentsPage() {
  const tournaments = await prisma.tournament.findMany({
    where: { published: true },
    include: { _count: { select: { teams: true, matches: true } } },
    orderBy: [{ featured: "desc" }, { startDate: "asc" }],
  });
  return <>
    <SiteHeader />
    <main className="container" style={{ paddingTop: 35, paddingBottom: 60 }}>
      <div className="page-title"><div><span className="eyebrow">Competitions</span><h1>Tournaments</h1><p>Explore public tournaments, teams, fixtures, and standings.</p></div></div>
      <div className="card-grid">
        {tournaments.map((tournament) => <article className="card tournament-card" key={tournament.id}>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            {tournament.logoUrl && <Image src={tournament.logoUrl} alt="" width={42} height={42} unoptimized style={{ width: 42, height: 42, borderRadius: 9, objectFit: "contain" }} />}
            <span className="pill">{tournament.format.replace("_", " ")}</span>
          </div>
          <h3>{tournament.name}</h3>
          <p>{tournament.description || `${tournament.overs}-over cricket · ${tournament.venue || "Venue to be announced"}`}</p>
          <div className="card-bottom"><span>{tournament._count.teams} teams · {tournament._count.matches} matches</span><Link href={`/tournaments/${tournament.slug}`}><ArrowRight size={17} /></Link></div>
        </article>)}
        {!tournaments.length && <div className="card empty">No tournaments have been published yet.</div>}
      </div>
    </main>
  </>;
}
