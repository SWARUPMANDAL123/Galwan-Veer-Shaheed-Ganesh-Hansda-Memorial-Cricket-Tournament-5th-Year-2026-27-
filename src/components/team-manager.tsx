"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ImageUpload } from "@/components/image-upload";

type PlayerChoice = { id: string; name: string };
type Membership = {
  playerId: string;
  jerseyNumber: number | null;
  isCaptain: boolean;
  isWicketkeeper: boolean;
  playingXI: boolean;
  substitute: boolean;
  player: PlayerChoice;
};
type TeamItem = {
  id: string;
  name: string;
  shortName: string;
  logoUrl: string | null;
  tournamentId: string;
  tournament: { name: string };
  players: Membership[];
};
type TournamentChoice = { id: string; name: string };

async function request(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Request failed");
}

export function TeamManager({
  teams,
  tournaments,
  players,
}: {
  teams: TeamItem[];
  tournaments: TournamentChoice[];
  players: PlayerChoice[];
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
      await request("/api/admin/teams", "POST", {
        tournamentId: values.get("tournamentId"),
        name: values.get("name"),
        shortName: values.get("shortName"),
        logoUrl: values.get("logoUrl"),
      });
      form.reset();
      setMessage("Team created.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create team");
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="page-title"><div><span className="eyebrow">Squads</span><h1>Teams & rosters</h1><p>Build team line-ups, manage captains and choose the playing XI.</p></div><span className="pill">{teams.length} teams</span></div>
    {!tournaments.length && <div className="notice">Create or get assigned a tournament before adding teams.</div>}
    <section className="panel">
      <div className="panel-head"><div><h2>Add a team</h2><p>Teams belong to one tournament.</p></div></div>
      <form className="panel-body" onSubmit={create}>
        <div className="form-grid">
          <label className="form-field">Tournament<select name="tournamentId" required defaultValue=""><option value="" disabled>Select tournament</option>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}</select></label>
          <label className="form-field">Team name<input name="name" required minLength={2} maxLength={80} /></label>
          <label className="form-field">Short name<input name="shortName" required minLength={2} maxLength={8} placeholder="e.g. RCB" /></label>
          <label className="form-field">Logo URL<input name="logoUrl" type="url" /></label>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {message && <div className="form-success" role="status">{message}</div>}
        <div className="form-actions"><button className="button" disabled={pending || !tournaments.length}>{pending ? "Creating..." : "Add team"}</button></div>
      </form>
    </section>
    <section className="panel">
      <div className="panel-head"><div><h2>Team directory</h2><p>Manage player registrations and match-day roles.</p></div></div>
      {!teams.length && <div className="empty">Teams will appear here after you add them.</div>}
      {teams.map((team) => <TeamEditor key={team.id} team={team} players={players} onChanged={() => router.refresh()} />)}
    </section>
  </>;
}

function TeamEditor({
  team,
  players,
  onChanged,
}: {
  team: TeamItem;
  players: PlayerChoice[];
  onChanged: () => void;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await request(`/api/admin/teams/${team.id}`, "PATCH", {
        name: values.get("name"),
        shortName: values.get("shortName"),
        logoUrl: values.get("logoUrl"),
      });
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update team");
    } finally {
      setPending(false);
    }
  }

  async function addPlayer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const playerId = values.get("playerId");
    if (!playerId) return;
    setPending(true);
    setError("");
    try {
      await request(`/api/admin/teams/${team.id}/players`, "POST", { playerId, playingXI: false });
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not add player");
    } finally {
      setPending(false);
    }
  }

  async function setRole(playerId: string, role: "isCaptain" | "isWicketkeeper" | "playingXI" | "substitute", value: boolean) {
    setPending(true);
    setError("");
    try {
      const membership = team.players.find((row) => row.playerId === playerId);
      await request(`/api/admin/teams/${team.id}/players`, "POST", {
        playerId,
        ...(membership?.jerseyNumber !== null && membership?.jerseyNumber !== undefined ? { jerseyNumber: membership.jerseyNumber } : {}),
        [role]: value,
        ...(role === "playingXI" && value ? { substitute: false } : {}),
        ...(role === "substitute" && value ? { playingXI: false } : {}),
      });
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update player role");
    } finally {
      setPending(false);
    }
  }

  async function removePlayer(playerId: string) {
    if (!window.confirm("Remove this player from the team?")) return;
    setPending(true);
    setError("");
    try {
      await request(`/api/admin/teams/${team.id}/players?playerId=${encodeURIComponent(playerId)}`, "DELETE");
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not remove player");
    } finally {
      setPending(false);
    }
  }

  async function removeTeam() {
    if (!window.confirm(`Delete ${team.name}? Teams with scheduled or completed matches cannot be deleted.`)) return;
    setPending(true);
    setError("");
    try {
      await request(`/api/admin/teams/${team.id}`, "DELETE");
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete team");
    } finally {
      setPending(false);
    }
  }

  const rosterIds = new Set(team.players.map(({ playerId }) => playerId));
  const availablePlayers = players.filter((player) => !rosterIds.has(player.id));

  return <details className="details-editor">
    <summary>{team.name} · {team.tournament.name} · {team.players.length} players</summary>
    <form onSubmit={update} style={{ marginTop: 16 }}>
      <div className="form-grid">
        <label className="form-field">Team name<input name="name" required defaultValue={team.name} /></label>
        <label className="form-field">Short name<input name="shortName" required defaultValue={team.shortName} /></label>
        <label className="form-field">Logo URL<input name="logoUrl" type="url" defaultValue={team.logoUrl || ""} /></label>
      </div>
      <div className="form-actions">
        <button className="button secondary small" disabled={pending}>Save team details</button>
        <ImageUpload tournamentId={team.tournamentId} teamId={team.id} field="logo" hasLogo={Boolean(team.logoUrl)} onUploaded={onChanged} />
        <button className="button danger small" type="button" onClick={() => void removeTeam()} disabled={pending}>Delete team</button>
      </div>
    </form>
    <div style={{ marginTop: 19 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 9 }}>
        <strong className="roster-heading">Roster</strong>
        <span className="score-sub">{team.players.filter((member) => member.playingXI).length}/11 in playing XI</span>
      </div>
      {team.players.length > 0 && <div className="table-wrap"><table className="data-table" style={{ minWidth: 690 }}>
        <thead><tr><th>Player</th><th>Captain</th><th>WK</th><th>XI</th><th>Sub</th><th>Action</th></tr></thead>
        <tbody>{team.players.map((member) => <tr key={member.playerId}>
          <td><strong>{member.player.name}</strong>{member.jerseyNumber !== null ? ` #${member.jerseyNumber}` : ""}</td>
          {(["isCaptain", "isWicketkeeper", "playingXI", "substitute"] as const).map((role) => <td key={role}><input type="checkbox" checked={member[role]} onChange={(event) => void setRole(member.playerId, role, event.target.checked)} aria-label={`${role} for ${member.player.name}`} disabled={pending} /></td>)}
          <td><button className="button danger small" onClick={() => void removePlayer(member.playerId)} type="button" disabled={pending}>Remove</button></td>
        </tr>)}</tbody>
      </table></div>}
      <form onSubmit={addPlayer} style={{ display: "flex", alignItems: "end", gap: 9, flexWrap: "wrap", marginTop: 12 }}>
        <label className="form-field" style={{ minWidth: 220 }}>Add existing player<select name="playerId" defaultValue="" required><option value="" disabled>Select a player</option>{availablePlayers.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>
        <button className="button secondary small" disabled={pending || !availablePlayers.length}>Add to roster</button>
        {!availablePlayers.length && <span className="score-sub">Create a player first.</span>}
      </form>
    </div>
    {error && <div className="form-error" role="alert">{error}</div>}
  </details>;
}
