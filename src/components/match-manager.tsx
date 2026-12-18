"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Role } from "@prisma/client";

type TournamentChoice = { id: string; name: string; overs: number };
type TeamChoice = { id: string; name: string; shortName: string; tournamentId: string };
type MatchItem = {
  id: string;
  scheduledAt: string;
  venue: string;
  overs: number;
  status: string;
  result: string;
  tournamentId: string;
  tournament: { name: string };
  teamA: TeamChoice;
  teamB: TeamChoice;
  winnerId: string | null;
  tossWinnerId: string | null;
  battingFirstId: string | null;
  featured: boolean;
};

async function request(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Request failed");
}

export function MatchManager({
  matches,
  tournaments,
  teams,
  role,
}: {
  matches: MatchItem[];
  tournaments: TournamentChoice[];
  teams: TeamChoice[];
  role: Role;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setPending(true);
    setError("");
    setMessage("");
    try {
      await request("/api/admin/matches", "POST", {
        tournamentId: values.get("tournamentId"),
        teamAId: values.get("teamAId"),
        teamBId: values.get("teamBId"),
        scheduledAt: values.get("scheduledAt"),
        venue: values.get("venue"),
        overs: Number(values.get("overs")),
        featured: values.get("featured") === "on",
      });
      form.reset();
      setMessage("Match scheduled.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not schedule match");
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="page-title"><div><span className="eyebrow">Match centre</span><h1>Matches & scoring</h1><p>Schedule fixtures, manage match state and open the live scoring desk.</p></div><span className="pill">{matches.length} matches</span></div>
    {role !== "SCORER" && <section className="panel">
      <div className="panel-head"><div><h2>Schedule a match</h2><p>Choose two teams from the same tournament.</p></div></div>
      <form className="panel-body" onSubmit={create}>
        <div className="form-grid">
          <label className="form-field">Tournament<select name="tournamentId" required defaultValue=""><option value="" disabled>Select tournament</option>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}</select></label>
          <label className="form-field">Overs<input name="overs" type="number" min={1} max={100} defaultValue={20} required /></label>
          <label className="form-field">Team A<select name="teamAId" required defaultValue=""><option value="" disabled>Select team</option>{teams.map((team) => <option value={team.id} key={team.id}>{team.name}</option>)}</select></label>
          <label className="form-field">Team B<select name="teamBId" required defaultValue=""><option value="" disabled>Select team</option>{teams.map((team) => <option value={team.id} key={team.id}>{team.name}</option>)}</select></label>
          <label className="form-field">Date and time<input name="scheduledAt" type="datetime-local" required /></label>
          <label className="form-field">Venue<input name="venue" maxLength={200} placeholder="Ground or city" /></label>
          <label className="form-field" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}><input name="featured" type="checkbox" style={{ width: "auto" }} /> Feature on homepage</label>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {message && <div className="form-success" role="status">{message}</div>}
        {!tournaments.length && <div className="form-error">Create a tournament and add at least two teams before scheduling.</div>}
        <div className="form-actions"><button className="button" disabled={pending || !tournaments.length || teams.length < 2}>{pending ? "Scheduling..." : "Schedule match"}</button></div>
      </form>
    </section>}
    <section className="panel">
      <div className="panel-head"><div><h2>Fixtures</h2><p>Upcoming games, live scoreboards and final results.</p></div></div>
      {!matches.length && <div className="empty">No matches found for your account.</div>}
      {matches.map((match) => <MatchEditor key={match.id} match={match} role={role} onChanged={() => router.refresh()} />)}
    </section>
  </>;
}

function MatchEditor({ match, role, onChanged }: { match: MatchItem; role: Role; onChanged: () => void }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const administrator = role === "SUPER_ADMIN" || role === "TOURNAMENT_ADMIN";

  async function patch(data: unknown) {
    setPending(true);
    setError("");
    try {
      await request(`/api/admin/matches/${match.id}`, "PATCH", data);
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update match");
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!window.confirm("Delete this match and its scorecards? This cannot be undone.")) return;
    setPending(true);
    setError("");
    try {
      await request(`/api/admin/matches/${match.id}`, "DELETE");
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete match");
    } finally {
      setPending(false);
    }
  }

  const canScore = role === "SUPER_ADMIN" || role === "TOURNAMENT_ADMIN" || role === "SCORER";
  return <details className="details-editor">
    <summary><span className={`pill ${match.status === "LIVE" ? "live" : ""}`}>{match.status.toLowerCase()}</span>　{match.teamA.name} v {match.teamB.name} · {match.tournament.name} · {new Date(match.scheduledAt).toLocaleString()}</summary>
    <div style={{ marginTop: 16 }}>
      <div className="form-actions" style={{ marginTop: 0 }}>
        {(match.status === "SCHEDULED" || match.status === "LIVE" || match.status === "PAUSED") && canScore && <Link className="button small" href={`/admin/matches/${match.id}/scoring`}>{match.status === "SCHEDULED" ? "Start match & scoring" : "Open live scoring"}</Link>}
        {match.status === "LIVE" && canScore && <button className="button secondary small" type="button" onClick={() => void patch({ status: "PAUSED" })} disabled={pending}>Pause match</button>}
        {match.status === "PAUSED" && canScore && <button className="button secondary small" type="button" onClick={() => void patch({ status: "LIVE" })} disabled={pending}>Resume match</button>}
        {match.status === "SCHEDULED" && administrator && <button className="button danger small" type="button" onClick={() => void patch({ status: "CANCELLED" })} disabled={pending}>Cancel match</button>}
        {administrator && match.status !== "LIVE" && match.status !== "COMPLETED" && <button className="button danger small" type="button" onClick={() => void remove()} disabled={pending}>Delete</button>}
      </div>
      {administrator && <details style={{ marginTop: 14 }}>
        <summary className="match-editor-summary">Edit fixture and result</summary>
        <MatchDetailsForm match={match} onSave={patch} pending={pending} />
      </details>}
      {error && <div className="form-error" role="alert">{error}</div>}
    </div>
  </details>;
}

function MatchDetailsForm({
  match,
  onSave,
  pending,
}: {
  match: MatchItem;
  onSave: (data: unknown) => void;
  pending: boolean;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    onSave({
      scheduledAt: values.get("scheduledAt"),
      venue: values.get("venue"),
      overs: Number(values.get("overs")),
      tossWinnerId: values.get("tossWinnerId") || null,
      battingFirstId: values.get("battingFirstId") || null,
      ...(values.get("status") ? { status: values.get("status") } : {}),
      ...(values.get("status") === "COMPLETED" ? {
        winnerId: values.get("winnerId") || null,
        result: values.get("result"),
      } : {}),
      featured: values.get("featured") === "on",
    });
  }
  return <form onSubmit={submit} className="panel-body" style={{ padding: "14px 0 0" }}>
    <div className="form-grid">
      <label className="form-field">Date and time<input name="scheduledAt" type="datetime-local" defaultValue={new Date(match.scheduledAt).toISOString().slice(0, 16)} required /></label>
      <label className="form-field">Venue<input name="venue" defaultValue={match.venue} /></label>
      <label className="form-field">Overs<input name="overs" type="number" min={1} max={100} defaultValue={match.overs} required /></label>
      <label className="form-field">Toss winner<select name="tossWinnerId" defaultValue={match.tossWinnerId || ""}><option value="">Not recorded</option><option value={match.teamA.id}>{match.teamA.name}</option><option value={match.teamB.id}>{match.teamB.name}</option></select></label>
      <label className="form-field">Batting first<select name="battingFirstId" defaultValue={match.battingFirstId || ""}><option value="">Not recorded</option><option value={match.teamA.id}>{match.teamA.name}</option><option value={match.teamB.id}>{match.teamB.name}</option></select></label>
      <label className="form-field" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}><input name="featured" type="checkbox" defaultChecked={match.featured} style={{ width: "auto" }} /> Featured match</label>
      {match.status === "LIVE" || match.status === "PAUSED" ? <label className="form-field">Finish match<select name="status" defaultValue=""><option value="">Keep match status</option><option value="COMPLETED">Complete match</option></select></label> : null}
      {(match.status === "LIVE" || match.status === "PAUSED") && <label className="form-field">Winner<select name="winnerId" defaultValue={match.winnerId || ""}><option value="">No winner / no result</option><option value={match.teamA.id}>{match.teamA.name}</option><option value={match.teamB.id}>{match.teamB.name}</option></select></label>}
      {(match.status === "LIVE" || match.status === "PAUSED") && <label className="form-field">Result<input name="result" defaultValue={match.result} placeholder="e.g. Team won by 5 wickets" /></label>}
    </div>
    <div className="form-actions"><button className="button secondary small" disabled={pending}>Save fixture</button></div>
  </form>;
}
