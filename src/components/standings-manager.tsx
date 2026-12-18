"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type StandingsData = {
  tournament: { id: string; name: string };
  standings: { id: string; name: string; played: number; won: number; lost: number; noResults: number; points: number; netRunRate: number }[];
  overrides: { id: string; teamId: string; pointsDelta: number; reason: string; actorId: string; createdAt: string }[];
};

export function StandingsManager({ data }: { data: StandingsData }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/admin/tournaments/${data.tournament.id}/standings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId: values.get("teamId"),
          pointsDelta: Number(values.get("pointsDelta")),
          reason: values.get("reason"),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not correct standings");
      form.reset();
      setMessage("Points correction saved with an audit record.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not correct standings");
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="page-title"><div><span className="eyebrow"><Link href="/admin/tournaments">Tournaments</Link> / Standings</span><h1>{data.tournament.name}</h1><p>Results, points and net run rate are calculated from completed scorecards.</p></div></div>
    <div className="notice">Points use 2 for a win and 1 for a no-result. Net Run Rate is recalculated from completed innings. Any correction below is added to the automatic total and permanently audited.</div>
    <section className="panel">
      <div className="panel-head"><div><h2>Automatic points table</h2><p>Sorted by points, then net run rate.</p></div></div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>L</th><th>NR</th><th>Pts</th><th>NRR</th></tr></thead>
        <tbody>{data.standings.map((row, index) => <tr key={row.id}><td>{index + 1}</td><td><strong>{row.name}</strong></td><td>{row.played}</td><td>{row.won}</td><td>{row.lost}</td><td>{row.noResults}</td><td><strong>{row.points}</strong></td><td>{row.netRunRate.toFixed(3)}</td></tr>)}</tbody>
      </table></div>
      {!data.standings.length && <div className="empty">Add teams to this tournament to generate a points table.</div>}
    </section>
    <section className="panel">
      <div className="panel-head"><div><h2>Correct standings</h2><p>Adjust team points when required, with a reason for the audit trail.</p></div></div>
      <form className="panel-body" onSubmit={submit}>
        <div className="form-grid">
          <label className="form-field">Team<select name="teamId" required defaultValue=""><option value="" disabled>Select team</option>{data.standings.map((team) => <option value={team.id} key={team.id}>{team.name}</option>)}</select></label>
          <label className="form-field">Points adjustment<input name="pointsDelta" type="number" min={-100} max={100} defaultValue={0} required /></label>
          <label className="form-field wide">Reason<input name="reason" minLength={5} maxLength={500} required placeholder="Explain why this correction is needed" /></label>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {message && <div className="form-success" role="status">{message}</div>}
        <div className="form-actions"><button className="button" disabled={pending || !data.standings.length}>{pending ? "Saving..." : "Record points correction"}</button></div>
      </form>
    </section>
    <section className="panel">
      <div className="panel-head"><div><h2>Correction audit</h2><p>Every manual points adjustment remains visible.</p></div></div>
      {data.overrides.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Recorded</th><th>Team</th><th>Adjustment</th><th>Reason</th><th>Actor ID</th></tr></thead><tbody>
        {data.overrides.map((override) => <tr key={override.id}><td>{new Date(override.createdAt).toLocaleString()}</td><td>{data.standings.find((team) => team.id === override.teamId)?.name || "Team removed"}</td><td>{override.pointsDelta > 0 ? "+" : ""}{override.pointsDelta}</td><td>{override.reason}</td><td>{override.actorId}</td></tr>)}
      </tbody></table></div> : <div className="empty">No manual corrections have been made.</div>}
    </section>
  </>;
}
