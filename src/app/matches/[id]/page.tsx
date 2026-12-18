import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { PublicMatchScore } from "@/components/public-match-score";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

export default async function MatchPage({ params }: PageProps) {
  const { id } = await params;
  const match = await prisma.match.findUnique({
    where: { id },
    select: { id: true, tournament: { select: { name: true, slug: true, published: true } } },
  });
  if (!match || !match.tournament.published) notFound();
  return <>
    <SiteHeader />
    <main className="container" style={{ paddingTop: 30, paddingBottom: 55 }}>
      <div className="section-heading">
        <div><span className="eyebrow"><Link href={`/tournaments/${match.tournament.slug}`}>{match.tournament.name}</Link></span><h2>Match centre</h2><p>Live score, scorecard, and ball-by-ball updates.</p></div>
      </div>
      <PublicMatchScore matchId={id} />
    </main>
  </>;
}
