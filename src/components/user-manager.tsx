"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Role } from "@prisma/client";

type UserItem = {
  id: string;
  name: string;
  email: string;
  role: Role;
  tournamentRoles: { tournamentId: string; tournament: { name: string } }[];
  scoringMatches: { matchId: string }[];
};
type TournamentOption = { id: string; name: string };
type MatchOption = { id: string; teamA: { shortName: string }; teamB: { shortName: string }; scheduledAt: string };

async function request(method: string, body: unknown) {
  const response = await fetch("/api/admin/users", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Request failed");
}

export function UserManager({
  users,
  tournaments,
  matches,
  currentUserId,
}: {
  users: UserItem[];
  tournaments: TournamentOption[];
  matches: MatchOption[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError("");
    setMessage("");
    try {
      await request("POST", {
        name: data.get("name"),
        email: data.get("email"),
        password: data.get("password"),
        role: data.get("role"),
        tournamentIds: data.getAll("tournamentIds"),
        matchIds: data.getAll("matchIds"),
      });
      form.reset();
      setMessage("User created and permissions assigned.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create user");
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="page-title"><div><span className="eyebrow">Workspace security</span><h1>Access control</h1><p>Create staff accounts and grant access only to the tournaments or matches they need.</p></div><span className="pill">{users.length} accounts</span></div>
    <div className="notice"><strong>Roles:</strong> Super Admin has full access. Tournament Admin manages assigned tournaments. Scorer updates assigned match scores. Viewer accounts cannot access the admin workspace.</div>
    <section className="panel">
      <div className="panel-head"><div><h2>Create a staff account</h2><p>Passwords are hashed before storage. Share credentials securely.</p></div></div>
      <form className="panel-body" onSubmit={create}>
        <div className="form-grid">
          <label className="form-field">Full name<input name="name" required minLength={2} maxLength={100} /></label>
          <label className="form-field">Email<input name="email" type="email" required maxLength={254} /></label>
          <label className="form-field">Initial password<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
          <label className="form-field">Role<select name="role" defaultValue="SCORER"><option value="SUPER_ADMIN">Super Admin</option><option value="TOURNAMENT_ADMIN">Tournament Admin</option><option value="SCORER">Scorer</option><option value="VIEWER">Viewer</option></select></label>
          <label className="form-field">Tournament access<select name="tournamentIds" multiple size={4}>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}</select><span className="score-sub">Used for Tournament Admin accounts. Ctrl-click to select multiple.</span></label>
          <label className="form-field">Assigned scoring matches<select name="matchIds" multiple size={4}>{matches.map((match) => <option key={match.id} value={match.id}>{match.teamA.shortName} v {match.teamB.shortName} · {new Date(match.scheduledAt).toLocaleDateString()}</option>)}</select><span className="score-sub">Used for Scorer accounts. Ctrl-click to select multiple.</span></label>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {message && <div className="form-success" role="status">{message}</div>}
        <div className="form-actions"><button className="button" disabled={pending}>{pending ? "Creating..." : "Create account"}</button></div>
      </form>
    </section>
    <section className="panel">
      <div className="panel-head"><div><h2>Users and permissions</h2><p>Change roles or remove access by clearing assignments.</p></div></div>
      {users.map((user) => <PermissionEditor key={user.id} user={user} tournaments={tournaments} matches={matches} currentUserId={currentUserId} onChanged={() => router.refresh()} />)}
      {!users.length && <div className="empty">No staff accounts found.</div>}
    </section>
  </>;
}

function PermissionEditor({
  user,
  tournaments,
  matches,
  currentUserId,
  onChanged,
}: {
  user: UserItem;
  tournaments: TournamentOption[];
  matches: MatchOption[];
  currentUserId: string;
  onChanged: () => void;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await request("PATCH", {
        id: user.id,
        role: form.get("role"),
        tournamentIds: form.getAll("tournamentIds"),
        matchIds: form.getAll("matchIds"),
      });
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update permissions");
    } finally {
      setPending(false);
    }
  }
  const selectedTournaments = new Set(user.tournamentRoles.map(({ tournamentId }) => tournamentId));
  const selectedMatches = new Set(user.scoringMatches.map(({ matchId }) => matchId));
  return <details className="details-editor">
    <summary>{user.name} · {user.email} · {user.role.replace("_", " ")}{user.id === currentUserId ? " · You" : ""}</summary>
    <form onSubmit={save} style={{ marginTop: 16 }}>
      <div className="form-grid">
        <label className="form-field">Role<select name="role" defaultValue={user.role}><option value="SUPER_ADMIN">Super Admin</option><option value="TOURNAMENT_ADMIN">Tournament Admin</option><option value="SCORER">Scorer</option><option value="VIEWER">Viewer</option></select></label>
        <label className="form-field">Tournament access<select name="tournamentIds" multiple size={4} defaultValue={[...selectedTournaments]}>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}</select></label>
        <label className="form-field wide">Scoring match assignments<select name="matchIds" multiple size={5} defaultValue={[...selectedMatches]}>{matches.map((match) => <option key={match.id} value={match.id}>{match.teamA.shortName} v {match.teamB.shortName} · {new Date(match.scheduledAt).toLocaleString()}</option>)}</select></label>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="form-actions"><button className="button small" disabled={pending || (user.id === currentUserId && user.role === "SUPER_ADMIN")}>{pending ? "Saving..." : "Save permissions"}</button><span className="score-sub">Clear all selections to remove assigned access.</span></div>
    </form>
  </details>;
}
