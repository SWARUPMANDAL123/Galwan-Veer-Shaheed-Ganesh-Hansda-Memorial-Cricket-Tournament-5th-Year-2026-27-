import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarDays, MapPin, Trophy } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { SiteHeader } from "@/components/site-header";
import { prisma } from "@/lib/prisma";
import { scoreSummary } from "@/lib/score";

export const dynamic = "force-dynamic";

const matchInclude = {
  tournament: { select: { name: true, slug: true } },
  teamA: { select: { id: true, name: true, shortName: true, logoUrl: true } },
  teamB: { select: { id: true, name: true, shortName: true, logoUrl: true } },
  innings: { include: { deliveries: true }, orderBy: { number: "asc" as const } },
} satisfies Prisma.MatchInclude;

type HomeMatch = Prisma.MatchGetPayload<{ include: typeof matchInclude }>;

export default async function Home() {
  const [tournaments, liveMatches, upcomingMatches, recentResults, posts, sponsors, settings] = await Promise.all([
    prisma.tournament.findMany({
      where: { published: true },
      include: { _count: { select: { teams: true, matches: true } } },
      orderBy: [{ featured: "desc" }, { startDate: "asc" }],
      take: 8,
    }),
    prisma.match.findMany({
      where: { tournament: { published: true }, status: { in: ["LIVE", "PAUSED"] } },
      include: matchInclude,
      orderBy: { scheduledAt: "desc" },
      take: 3,
    }),
    prisma.match.findMany({
      where: { tournament: { published: true }, status: "SCHEDULED" },
      include: matchInclude,
      orderBy: { scheduledAt: "asc" },
      take: 3,
    }),
    prisma.match.findMany({
      where: { tournament: { published: true }, status: "COMPLETED" },
      include: matchInclude,
      orderBy: { scheduledAt: "desc" },
      take: 3,
    }),
    prisma.sitePost.findMany({ where: { published: true }, orderBy: { createdAt: "desc" }, take: 3 }),
    prisma.sponsor.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: 8 }),
    prisma.siteSettings.findUnique({ where: { id: "main" } }),
  ]);
  const featured = tournaments[0];

  return (
    <>
      <SiteHeader />
      <main>
        <section className="home-hero">
          {featured?.bannerUrl && (
            <Image
              src={featured.bannerUrl}
              alt=""
              fill
              priority
              unoptimized
              sizes="100vw"
              className="home-hero-image"
            />
          )}
          <div className="home-hero-shade" />
          <div className="home-hero-content">
            <span className="eyebrow">{featured ? "Featured tournament" : "Boundary · Cricket, played together"}</span>
            <h1>{featured ? featured.name : "Every cricket story starts somewhere."}</h1>
            <p>
              {featured?.description ||
                (featured
                  ? `${featured.overs}-over cricket · ${featured.venue || "Venue to be announced"}`
                  : "Follow the tournaments, teams and match-day moments bringing your local cricket community together.")}
            </p>
            <div className="home-hero-meta">
              {featured && <span><CalendarDays size={15} />{new Date(featured.startDate).toLocaleDateString()} – {new Date(featured.endDate).toLocaleDateString()}</span>}
              {featured?.venue && <span><MapPin size={15} />{featured.venue}</span>}
            </div>
            <div className="hero-actions">
              {featured && <Link className="button light" href={`/tournaments/${featured.slug}`}>Explore tournament <ArrowRight size={16} /></Link>}
              <Link className={featured ? "button hero-outline" : "button light"} href="/matches">View match centre</Link>
            </div>
            {featured && <div className="home-hero-stats">
              <span><strong>{featured._count.teams}</strong> teams</span>
              <span><strong>{featured._count.matches}</strong> fixtures</span>
              <span><strong>{featured.overs}</strong> overs</span>
            </div>}
          </div>
        </section>

        <section className="section container" id="live">
          <div className="section-heading">
            <div><span className="eyebrow">Match day</span><h2>Live matches</h2><p>Follow every run as it happens.</p></div>
            <Link className="text-link" href="/matches">All matches <ArrowRight size={15} /></Link>
          </div>
          <div className="match-card-grid">
            {liveMatches.map((match) => <MatchCard key={match.id} match={match} />)}
            {!liveMatches.length && <div className="empty-panel"><span className="empty-icon"><Trophy size={20} /></span><strong>No live matches right now</strong><span>Check the fixtures for the next game.</span><Link href="/matches">Browse matches <ArrowRight size={14} /></Link></div>}
          </div>
        </section>

        <section className="section container">
          <div className="section-heading">
            <div><span className="eyebrow">Coming up</span><h2>Upcoming matches</h2><p>Plan your next match-day watch.</p></div>
            <Link className="text-link" href="/matches">Full schedule <ArrowRight size={15} /></Link>
          </div>
          <div className="match-card-grid">
            {upcomingMatches.map((match) => <MatchCard key={match.id} match={match} />)}
            {!upcomingMatches.length && <div className="empty-panel"><span className="empty-icon"><CalendarDays size={20} /></span><strong>No upcoming fixtures</strong><span>Newly scheduled games will appear here.</span></div>}
          </div>
        </section>

        <section className="section container">
          <div className="section-heading">
            <div><span className="eyebrow">Full time</span><h2>Recent results</h2><p>Catch up on the latest completed games.</p></div>
            <Link className="text-link" href="/matches">All results <ArrowRight size={15} /></Link>
          </div>
          <div className="match-card-grid">
            {recentResults.map((match) => <MatchCard key={match.id} match={match} />)}
            {!recentResults.length && <div className="empty-panel"><span className="empty-icon"><Trophy size={20} /></span><strong>No results yet</strong><span>Completed match scorecards will show up here.</span></div>}
          </div>
        </section>

        <section className="section container" id="tournaments">
          <div className="section-heading">
            <div><span className="eyebrow">Find your next match</span><h2>Featured tournaments</h2><p>Discover competitions happening around your community.</p></div>
            <Link className="text-link" href="/tournaments">All tournaments <ArrowRight size={15} /></Link>
          </div>
          <div className="card-grid">
            {tournaments.slice(0, 3).map((tournament) => (
              <Link className="card tournament-card tournament-feature-card" href={`/tournaments/${tournament.slug}`} key={tournament.id}>
                {tournament.bannerUrl && <div className="tournament-card-image"><Image src={tournament.bannerUrl} alt="" fill unoptimized sizes="(max-width: 640px) 100vw, 33vw" /></div>}
                <div className="tournament-card-content">
                  <div className="tournament-card-heading">
                    {tournament.logoUrl && <Image src={tournament.logoUrl} alt="" width={42} height={42} unoptimized className="tournament-logo" />}
                    <span className="pill">{tournament.format.replace("_", " ")}</span>
                  </div>
                  <h3>{tournament.name}</h3>
                  <p>{tournament.description || `${tournament.overs}-over cricket · ${tournament.venue || "Venue to be announced"}`}</p>
                  <div className="card-bottom"><span>{tournament._count.teams} teams · {tournament._count.matches} matches</span><span className="card-arrow"><ArrowRight size={17} /></span></div>
                </div>
              </Link>
            ))}
            {!tournaments.length && <div className="empty-panel"><span className="empty-icon"><Trophy size={20} /></span><strong>Tournaments are on the way</strong><span>Published competitions will appear here.</span></div>}
          </div>
        </section>

        {posts.length > 0 && <section className="section container">
          <div className="section-heading"><div><span className="eyebrow">From the organizers</span><h2>News & announcements</h2></div></div>
          <div className="card-grid">{posts.map((post) => <article className="card news-card" key={post.id}>
            <span className="pill">{post.type.toLowerCase()}</span><h3>{post.title}</h3>
            <p>{post.body}</p><div className="score-sub">{new Date(post.createdAt).toLocaleDateString()}</div>
          </article>)}</div>
        </section>}

        {sponsors.length > 0 && <section className="section container">
          <div className="section-heading"><div><span className="eyebrow">With thanks</span><h2>Our partners</h2></div></div>
          <div className="sponsor-grid">{sponsors.map((sponsor) => <a className="sponsor-card" key={sponsor.id} href={sponsor.websiteUrl || "#partners"} target={sponsor.websiteUrl ? "_blank" : undefined} rel={sponsor.websiteUrl ? "noreferrer" : undefined}>
            {sponsor.logoUrl ? <Image src={sponsor.logoUrl} alt={`${sponsor.name} logo`} width={160} height={50} unoptimized /> : <span className="sponsor-mark"><Trophy size={17} /></span>}
            <strong>{sponsor.name}</strong>
          </a>)}</div>
        </section>}
      </main>
      <footer className="site-footer">
        <div className="site-footer-main" id="about">
          <div className="site-footer-about">
            <Link href="/" className="brand"><span className="brand-mark"><Trophy size={17} /></span>boundary</Link>
            <p>Made for the people who bring local cricket to life. Follow the fixtures, cheer on your teams and keep every match moving.</p>
          </div>
          <div className="site-footer-links"><strong>Explore</strong><Link href="/">Home</Link><Link href="/matches">Matches & results</Link><Link href="/tournaments">Tournaments</Link></div>
          <div className="site-footer-links"><strong>Get in touch</strong>
            {settings?.contactEmail ? <a href={`mailto:${settings.contactEmail}`}>{settings.contactEmail}</a> : <span>Contact details coming soon</span>}
            {settings?.contactPhone && <a href={`tel:${settings.contactPhone}`}>{settings.contactPhone}</a>}
            {settings?.contactLocation && <span>{settings.contactLocation}</span>}
          </div>
        </div>
        <div className="site-footer-bottom"><span>© {new Date().getFullYear()} Boundary Cricket</span><span>Cricket, played together.</span></div>
      </footer>
    </>
  );
}

function MatchCard({ match }: { match: HomeMatch }) {
  const latest = match.innings[match.innings.length - 1];
  const summary = latest ? scoreSummary(latest.deliveries, match.overs) : null;
  const live = match.status === "LIVE" || match.status === "PAUSED";

  return (
    <Link href={`/matches/${match.id}`} className={`fixture-card${live ? " is-live" : ""}`}>
      <div className="fixture-card-top">
        <span className={`pill ${live ? "live" : ""}`}>{match.status === "PAUSED" ? "Paused" : match.status.toLowerCase()}</span>
        <span className="fixture-tournament">{match.tournament.name}</span>
      </div>
      <div className="fixture-teams">
        <TeamMark name={match.teamA.name} shortName={match.teamA.shortName} logoUrl={match.teamA.logoUrl} />
        <span className="fixture-vs">VS</span>
        <TeamMark name={match.teamB.name} shortName={match.teamB.shortName} logoUrl={match.teamB.logoUrl} />
      </div>
      {summary && latest ? <div className="fixture-scoreline">
        <span><strong>{latest.battingTeamId === match.teamA.id ? match.teamA.shortName : match.teamB.shortName}</strong> {summary.runs}/{summary.wickets}</span>
        <span>{summary.overs} overs</span>
      </div> : <div className="fixture-scoreline fixture-schedule">
        <span><CalendarDays size={14} />{new Date(match.scheduledAt).toLocaleString()}</span>
        {match.venue && <span><MapPin size={14} />{match.venue}</span>}
      </div>}
      {match.result && <p className="fixture-result">{match.result}</p>}
      <div className="fixture-card-bottom"><span>{live ? "Open live score" : match.status === "COMPLETED" ? "View scorecard" : "Match details"}</span><ArrowRight size={15} /></div>
    </Link>
  );
}

function TeamMark({ name, shortName, logoUrl }: { name: string; shortName: string; logoUrl: string | null }) {
  return <div className="team-mark">
    {logoUrl ? <Image src={logoUrl} alt="" width={42} height={42} unoptimized /> : <span aria-hidden="true">{shortName.slice(0, 3)}</span>}
    <strong>{name}</strong>
  </div>;
}
