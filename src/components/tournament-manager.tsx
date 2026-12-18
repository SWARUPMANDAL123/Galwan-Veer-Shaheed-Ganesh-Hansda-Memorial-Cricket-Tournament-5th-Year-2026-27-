"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ImageUpload } from "@/components/image-upload";
import Link from "next/link";

export type TournamentItem = {
  id: string;
  name: string;
  description: string;
  format: "ROUND_ROBIN" | "KNOCKOUT" | "LEAGUE";
  overs: number;
  startDate: string;
  endDate: string;
  venue: string;
  rules: string;
  prize: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  published: boolean;
  featured: boolean;
  teams: number;
  matches: number;
};

async function send(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Request failed");
}

function dateInput(value: string) {
  return new Date(value).toISOString().slice(0, 10);
}

export function TournamentManager({
  tournaments,
  canCreate,
  canDelete,
}: {
  tournaments: TournamentItem[];
  canCreate: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setPending(true);
    setError("");
    setMessage("");
    const form = new FormData(formElement);
    try {
      await send("/api/admin/tournaments", "POST", {
        name: form.get("name"),
        description: form.get("description"),
        format: form.get("format"),
        overs: Number(form.get("overs")),
        startDate: form.get("startDate"),
        endDate: form.get("endDate"),
        venue: form.get("venue"),
        rules: form.get("rules"),
        prize: form.get("prize"),
        logoUrl: form.get("logoUrl"),
        bannerUrl: form.get("bannerUrl"),
        published: form.get("published") === "on",
        featured: form.get("featured") === "on",
      });
      formElement.reset();
      setMessage("Tournament created.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create tournament");
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="page-title"><div><span className="eyebrow">Competitions</span><h1>Tournaments</h1><p>Create and publish competitions, set rules, dates and prizes.</p></div><span className="pill">{tournaments.length} total</span></div>
    {canCreate && <section className="panel">
      <div className="panel-head"><div><h2>Create a tournament</h2><p>Set up the details shown on your public tournament page.</p></div></div>
      <form className="panel-body" onSubmit={create}>
        <div className="form-grid">
          <label className="form-field">Tournament name<input name="name" required minLength={2} maxLength={100} /></label>
          <label className="form-field">Format<select name="format" defaultValue="ROUND_ROBIN"><option value="ROUND_ROBIN">Round robin</option><option value="LEAGUE">League</option><option value="KNOCKOUT">Knockout</option></select></label>
          <label className="form-field">Overs per innings<input name="overs" type="number" min={1} max={100} defaultValue={20} required /></label>
          <label className="form-field">Venue<input name="venue" maxLength={200} placeholder="Ground or city" /></label>
          <label className="form-field">Start date<input name="startDate" type="date" required /></label>
          <label className="form-field">End date<input name="endDate" type="date" required /></label>
          <label className="form-field">Winning prize<input name="prize" maxLength={1000} placeholder="Optional" /></label>
          <label className="form-field">Tournament logo URL<input name="logoUrl" type="url" /></label>
          <label className="form-field">Banner image URL<input name="bannerUrl" type="url" /></label>
          <label className="form-field wide">Description<textarea name="description" maxLength={5000} /></label>
          <label className="form-field wide">Tournament rules<textarea name="rules" maxLength={5000} /></label>
          <label className="form-field" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}><input name="published" type="checkbox" style={{ width: "auto" }} /> Publish on public website</label>
          <label className="form-field" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}><input name="featured" type="checkbox" style={{ width: "auto" }} /> Feature on homepage</label>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {message && <div className="form-success" role="status">{message}</div>}
        <div className="form-actions"><button className="button" disabled={pending}>{pending ? "Creating..." : "Create tournament"}</button></div>
      </form>
    </section>}
    <section className="panel">
      <div className="panel-head"><div><h2>Manage tournaments</h2><p>Editing and publishing changes are reflected on public pages.</p></div></div>
      {!tournaments.length && <div className="empty">Create your first tournament above to get started.</div>}
      {tournaments.map((tournament) => <TournamentEditor key={tournament.id} tournament={tournament} canDelete={canDelete} onChanged={() => router.refresh()} />)}
    </section>
  </>;
}

function TournamentEditor({ tournament, canDelete, onChanged }: { tournament: TournamentItem; canDelete: boolean; onChanged: () => void }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [logoUrl, setLogoUrl] = useState(tournament.logoUrl || "");
  const [bannerUrl, setBannerUrl] = useState(tournament.bannerUrl || "");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await send(`/api/admin/tournaments/${tournament.id}`, "PATCH", {
        name: form.get("name"),
        description: form.get("description"),
        format: form.get("format"),
        overs: Number(form.get("overs")),
        startDate: form.get("startDate"),
        endDate: form.get("endDate"),
        venue: form.get("venue"),
        rules: form.get("rules"),
        prize: form.get("prize"),
        logoUrl,
        bannerUrl,
        published: form.get("published") === "on",
        featured: form.get("featured") === "on",
      });
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save tournament");
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete "${tournament.name}" and all of its matches and teams? This cannot be undone.`)) return;
    setPending(true);
    setError("");
    try {
      await send(`/api/admin/tournaments/${tournament.id}`, "DELETE");
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete tournament");
    } finally {
      setPending(false);
    }
  }

  return <details className="details-editor">
    <summary>{tournament.name} · {tournament.teams} teams · {tournament.matches} matches · {tournament.published ? "Published" : "Draft"}</summary>
    <form onSubmit={save} style={{ marginTop: 16 }}>
      <div className="form-actions" style={{ marginTop: 0, marginBottom: 12 }}>
        <Link className="button secondary small" href={`/admin/tournaments/${tournament.id}/standings`}>Manage points table</Link>
      </div>
      <div className="form-grid">
        <label className="form-field">Name<input name="name" defaultValue={tournament.name} required /></label>
        <label className="form-field">Format<select name="format" defaultValue={tournament.format}><option value="ROUND_ROBIN">Round robin</option><option value="LEAGUE">League</option><option value="KNOCKOUT">Knockout</option></select></label>
        <label className="form-field">Overs<input name="overs" type="number" min={1} max={100} defaultValue={tournament.overs} required /></label>
        <label className="form-field">Venue<input name="venue" defaultValue={tournament.venue} /></label>
        <label className="form-field">Start date<input name="startDate" type="date" defaultValue={dateInput(tournament.startDate)} required /></label>
        <label className="form-field">End date<input name="endDate" type="date" defaultValue={dateInput(tournament.endDate)} required /></label>
        <label className="form-field">Prize<input name="prize" defaultValue={tournament.prize} /></label>
        <label className="form-field">Logo URL<input value={logoUrl} onChange={(event) => setLogoUrl(event.target.value)} type="url" /></label>
        <label className="form-field">Banner URL<input value={bannerUrl} onChange={(event) => setBannerUrl(event.target.value)} type="url" /></label>
        <label className="form-field wide">Description<textarea name="description" defaultValue={tournament.description} /></label>
        <label className="form-field wide">Rules<textarea name="rules" defaultValue={tournament.rules} /></label>
        <label className="form-field" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}><input name="published" type="checkbox" defaultChecked={tournament.published} style={{ width: "auto" }} /> Published</label>
        <label className="form-field" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}><input name="featured" type="checkbox" defaultChecked={tournament.featured} style={{ width: "auto" }} /> Featured on homepage</label>
      </div>
      <div className="form-actions">
        <ImageUpload tournamentId={tournament.id} field="logo" onUploaded={setLogoUrl} />
        <ImageUpload tournamentId={tournament.id} field="banner" onUploaded={setBannerUrl} />
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="form-actions"><button className="button small" disabled={pending}>{pending ? "Saving..." : "Save changes"}</button>{canDelete && <button className="button danger small" onClick={() => void remove()} type="button" disabled={pending}>Delete tournament</button>}</div>
    </form>
  </details>;
}
