import Link from "next/link";
import {
  Activity,
  CalendarDays,
  Plus,
  Trophy,
  Users,
  UserRound,
  Zap,
} from "lucide-react";
import { Role } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function AdminDashboard() {
  const user = (await auth())!.user;
  const tournamentScope = user.role === Role.SUPER_ADMIN
    ? {}
    : { tournament: { admins: { some: { userId: user.id } } } };
  const matchScope = user.role === Role.SUPER_ADMIN
    ? {}
    : user.role === Role.TOURNAMENT_ADMIN
      ? tournamentScope
      : { scorers: { some: { userId: user.id } } };

  const [tournaments, teams, players, matches, live, upcoming, completed, recentMatches, activity] = await Promise.all([
    prisma.tournament.count({ where: user.role === Role.SUPER_ADMIN ? {} : { admins: { some: { userId: user.id } } } }),
    prisma.team.count({ where: user.role === Role.SUPER_ADMIN ? {} : { tournament: { admins: { some: { userId: user.id } } } } }),
    prisma.player.count({
      where: user.role === Role.SUPER_ADMIN
        ? {}
        : {
            teams: {
              some: {
                team: { tournament: { admins: { some: { userId: user.id } } } },
              },
            },
          },
    }),
    prisma.match.count({ where: matchScope }),
    prisma.match.count({ where: { ...matchScope, status: "LIVE" } }),
    prisma.match.count({ where: { ...matchScope, status: "SCHEDULED" } }),
    prisma.match.count({ where: { ...matchScope, status: "COMPLETED" } }),
    prisma.match.findMany({
      where: matchScope,
      include: { teamA: true, teamB: true, tournament: true },
      orderBy: { scheduledAt: "desc" },
      take: 5,
    }),
    prisma.activityLog.findMany({ where: user.role === Role.SUPER_ADMIN ? {} : { actorId: user.id }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const stats = [
    { label: "Tournaments", value: tournaments, note: "In your workspace", icon: Trophy },
    { label: "Teams", value: teams, note: "Across managed tournaments", icon: Users },
    { label: "Registered players", value: players, note: "On team rosters", icon: UserRound },
    { label: "Total matches", value: matches, note: "Scheduled and played", icon: CalendarDays },
  ];
  return (
    <>
      <div className="page-title">
        <div><span className="eyebrow">Control room</span><h1>Good {new Date().getHours() < 12 ? "morning" : "day"}, {user.name?.split(" ")[0] || "Admin"}</h1><p>Here’s what’s happening across your cricket workspace.</p></div>
        <span className="pill">Live workspace</span>
      </div>
      <div className="stat-grid">
        {stats.map(({ label, value, note, icon: Icon }) => (
          <div className="stat-card" key={label}><Icon size={17} color="#0c8b55" /><div className="stat-label" style={{ marginTop: 11 }}>{label}</div><div className="stat-value">{value}</div><div className="stat-note">{note}</div></div>
        ))}
      </div>
      <div className="stat-grid" style={{ gridTemplateColumns: "repeat(3,minmax(0,1fr))", marginTop: -12 }}>
        <div className="stat-card"><div className="stat-label">Live matches</div><div className="stat-value" style={{ color: "#d94e46" }}>{live}</div><div className="stat-note">Currently in progress</div></div>
        <div className="stat-card"><div className="stat-label">Upcoming</div><div className="stat-value">{upcoming}</div><div className="stat-note">Ready to be played</div></div>
        <div className="stat-card"><div className="stat-label">Completed</div><div className="stat-value">{completed}</div><div className="stat-note">Final results recorded</div></div>
      </div>
      <div className="admin-grid">
        <section className="panel">
          <div className="panel-head"><div><h2>Recent matches</h2><p>Fixtures and results in your workspace</p></div><Link href="/admin/matches" className="button secondary small">View matches</Link></div>
          {recentMatches.length ? <div className="table-wrap"><table className="data-table">
            <thead><tr><th>Match</th><th>Tournament</th><th>Scheduled</th><th>Status</th></tr></thead>
            <tbody>{recentMatches.map((match) => <tr key={match.id}>
              <td><strong>{match.teamA.shortName} v {match.teamB.shortName}</strong></td>
              <td>{match.tournament.name}</td>
              <td>{new Date(match.scheduledAt).toLocaleDateString()}</td>
              <td><span className={`pill ${match.status === "LIVE" ? "live" : ""}`}>{match.status.toLowerCase()}</span></td>
            </tr>)}</tbody>
          </table></div> : <div className="empty">No matches yet. Schedule the first fixture to get started.</div>}
        </section>
        <div>
          <section className="panel">
            <div className="panel-head"><div><h2>Quick actions</h2><p>Jump into your next task</p></div><Zap size={16} color="#0c8b55" /></div>
            <div className="panel-body action-grid">
              {user.role === Role.SUPER_ADMIN && <Link className="quick-action" href="/admin/tournaments"><Plus size={14} />Create tournament</Link>}
              {user.role !== Role.SCORER && <Link className="quick-action" href="/admin/teams"><Plus size={14} />Add a team</Link>}
              {user.role !== Role.SCORER && <Link className="quick-action" href="/admin/players"><Plus size={14} />Add a player</Link>}
              <Link className="quick-action" href="/admin/matches"><Plus size={14} />Schedule match</Link>
              <Link className="quick-action" href="/admin/matches"><Activity size={14} />Start live scoring</Link>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><div><h2>Activity log</h2><p>Recent changes by your team</p></div></div>
            {activity.length ? <div className="panel-body" style={{ paddingTop: 5 }}>{activity.map((item) => <div key={item.id} className="commentary-item"><strong>{item.action.replaceAll("_", " ").toLowerCase()}</strong><div className="score-sub">{item.entityType} · {new Date(item.createdAt).toLocaleString()}</div></div>)}</div> : <div className="empty">Changes are recorded here as you manage your workspace.</div>}
          </section>
        </div>
      </div>
    </>
  );
}
