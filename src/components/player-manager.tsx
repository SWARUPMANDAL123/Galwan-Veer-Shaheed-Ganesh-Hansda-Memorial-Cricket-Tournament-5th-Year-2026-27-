"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type PlayerItem = {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  battingStyle: string;
  bowlingStyle: string;
  teams: { team: { id: string; name: string; tournamentId: string } }[];
};
type TeamChoice = { id: string; name: string; tournamentId: string; tournament: { name: string } };

async function request(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Request failed");
}

export function PlayerManager({ players, teams }: { players: PlayerItem[]; teams: TeamChoice[] }) {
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
      await request("/api/admin/players", "POST", {
        name: values.get("name"),
        email: values.get("email"),
        phone: values.get("phone"),
        battingStyle: values.get("battingStyle"),
        bowlingStyle: values.get("bowlingStyle"),
        teamId: values.get("teamId"),
      });
      form.reset();
      setMessage("Player registered and added to the team.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not register player");
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="page-title"><div><span className="eyebrow">Player directory</span><h1>Players</h1><p>Register players and maintain their profile details.</p></div><span className="pill">{players.length} players</span></div>
    {!teams.length && <div className="notice">Add a team first to register players into a roster.</div>}
    <section className="panel">
      <div className="panel-head"><div><h2>Register a player</h2><p>Player details are shared across the teams you manage.</p></div></div>
      <form className="panel-body" onSubmit={create}>
        <div className="form-grid">
          <label className="form-field">Full name<input name="name" required minLength={2} maxLength={100} /></label>
          <label className="form-field">Team<select name="teamId" required defaultValue=""><option value="" disabled>Select team</option>{teams.map((team) => <option value={team.id} key={team.id}>{team.name} · {team.tournament.name}</option>)}</select></label>
          <label className="form-field">Email<input name="email" type="email" maxLength={254} /></label>
          <label className="form-field">Phone<input name="phone" maxLength={30} /></label>
          <label className="form-field">Batting style<input name="battingStyle" maxLength={60} placeholder="Right-hand bat" /></label>
          <label className="form-field">Bowling style<input name="bowlingStyle" maxLength={60} placeholder="Right-arm medium" /></label>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {message && <div className="form-success" role="status">{message}</div>}
        <div className="form-actions"><button className="button" disabled={pending || !teams.length}>{pending ? "Registering..." : "Register player"}</button></div>
      </form>
    </section>
    <section className="panel">
      <div className="panel-head"><div><h2>Registered players</h2><p>Update player profile information or remove a player.</p></div></div>
      {!players.length && <div className="empty">Player registrations will appear here.</div>}
      {players.map((player) => <PlayerEditor key={player.id} player={player} onChanged={() => router.refresh()} />)}
    </section>
  </>;
}

function PlayerEditor({ player, onChanged }: { player: PlayerItem; onChanged: () => void }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await request(`/api/admin/players/${player.id}`, "PATCH", {
        name: values.get("name"),
        email: values.get("email"),
        phone: values.get("phone"),
        battingStyle: values.get("battingStyle"),
        bowlingStyle: values.get("bowlingStyle"),
      });
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update player");
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Remove ${player.name}? Players appearing on a scorecard cannot be deleted.`)) return;
    setPending(true);
    setError("");
    try {
      await request(`/api/admin/players/${player.id}`, "DELETE");
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not remove player");
    } finally {
      setPending(false);
    }
  }

  return <details className="details-editor">
    <summary>{player.name} · {player.teams.map(({ team }) => team.name).join(", ") || "No team"}{player.email ? ` · ${player.email}` : ""}</summary>
    <form onSubmit={save} style={{ marginTop: 16 }}>
      <div className="form-grid">
        <label className="form-field">Name<input name="name" defaultValue={player.name} required /></label>
        <label className="form-field">Email<input name="email" type="email" defaultValue={player.email || ""} /></label>
        <label className="form-field">Phone<input name="phone" defaultValue={player.phone} /></label>
        <label className="form-field">Batting style<input name="battingStyle" defaultValue={player.battingStyle} /></label>
        <label className="form-field">Bowling style<input name="bowlingStyle" defaultValue={player.bowlingStyle} /></label>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="form-actions"><button className="button small" disabled={pending}>Save profile</button><button type="button" className="button danger small" onClick={() => void remove()} disabled={pending}>Delete player</button></div>
    </form>
  </details>;
}
