"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type PlayerChoice = { id: string; name: string; playingXI: boolean; substitute: boolean };
type TeamSquad = { id: string; name: string; shortName: string; players: PlayerChoice[] };
type Delivery = {
  id: string;
  sequence: number;
  batterId: string | null;
  bowlerId: string | null;
  batterRuns: number;
  extraRuns: number;
  extraType: string | null;
  isWicket: boolean;
  dismissal: string | null;
  note: string;
};
type InningsData = {
  id: string;
  number: number;
  status: string;
  strikerId: string | null;
  nonStrikerId: string | null;
  bowlerId: string | null;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  battingTeam: { id: string; name: string; shortName: string };
  bowlingTeam: { id: string; name: string; shortName: string };
  batting: { playerId: string; name: string; runs: number; balls: number; fours: number; sixes: number; dismissal: string }[];
  bowling: { playerId: string; name: string; overs: string; runs: number; wickets: number }[];
  commentary: { text: string; batter: string; bowler: string }[];
  deliveries: Delivery[];
};
type LiveMatchData = {
  id: string;
  status: string;
  overs: number;
  result: string;
  winnerId: string | null;
  battingFirstId: string | null;
  teamA: { id: string; name: string; shortName: string };
  teamB: { id: string; name: string; shortName: string };
  innings: InningsData[];
};

async function postJson(url: string, method: string, body: unknown) {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Request failed");
}

export function ScoringDashboard({
  matchId,
  initialTeams,
}: {
  matchId: string;
  initialTeams: TeamSquad[];
}) {
  const [match, setMatch] = useState<LiveMatchData | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [playerSelection, setPlayerSelection] = useState<{
    inningsId: string;
    strikerId: string;
    nonStrikerId: string;
    bowlerId: string;
  } | null>(null);
  const [startTeamOverride, setStartTeamOverride] = useState<string | null>(null);
  const [wicketType, setWicketType] = useState("Bowled");
  const [dismissedPlayerId, setDismissedPlayerId] = useState("");
  const [completionWinner, setCompletionWinner] = useState("");
  const [completionResult, setCompletionResult] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/matches/${matchId}`, { cache: "no-store" });
      const data = (await response.json()) as LiveMatchData & { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not load scoreboard");
      setMatch(data);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load scoreboard");
    }
  }, [matchId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    if (match?.status !== "LIVE") return;
    const timer = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(timer);
  }, [load, match?.status]);

  const currentInnings = useMemo(
    () => match?.innings.find((innings) => innings.status === "IN_PROGRESS") || null,
    [match],
  );
  const lastInnings = match?.innings[match.innings.length - 1];
  const reviewInnings = currentInnings || lastInnings || null;
  const isSecondInnings = match?.innings.length === 1 && lastInnings?.status === "COMPLETED";
  const battingTeam = reviewInnings ? initialTeams.find((team) => team.id === reviewInnings.battingTeam.id) : undefined;
  const bowlingTeam = reviewInnings ? initialTeams.find((team) => team.id === reviewInnings.bowlingTeam.id) : undefined;
  const battingOptions = battingTeam?.players ?? [];
  const bowlingOptions = bowlingTeam?.players ?? [];
  const dismissible = currentInnings ? [currentInnings.strikerId, currentInnings.nonStrikerId].filter((value): value is string => Boolean(value)) : [];
  const selection = currentInnings && playerSelection?.inningsId === currentInnings.id ? playerSelection : null;
  const strikerId = selection?.strikerId ?? currentInnings?.strikerId ?? "";
  const nonStrikerId = selection?.nonStrikerId ?? currentInnings?.nonStrikerId ?? "";
  const bowlerId = selection?.bowlerId ?? currentInnings?.bowlerId ?? "";
  const calculatedStartTeam =
    match?.innings.length === 1 && match.innings[0].status === "COMPLETED"
      ? match.innings[0].battingTeam.id === initialTeams[0]?.id
        ? initialTeams[1]?.id || ""
        : initialTeams[0]?.id || ""
      : match?.battingFirstId || initialTeams[0]?.id || "";
  const startBattingTeam = startTeamOverride ?? calculatedStartTeam;

  function changePlayerSelection(field: "strikerId" | "nonStrikerId" | "bowlerId", value: string) {
    if (!currentInnings) return;
    setPlayerSelection((previous) => {
      const base = previous?.inningsId === currentInnings.id
        ? previous
        : {
            inningsId: currentInnings.id,
            strikerId: currentInnings.strikerId || "",
            nonStrikerId: currentInnings.nonStrikerId || "",
            bowlerId: currentInnings.bowlerId || "",
          };
      return { ...base, [field]: value };
    });
  }

  async function perform(action: unknown, successMessage?: string) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      await postJson(`/api/admin/matches/${matchId}/score`, "POST", action);
      setPlayerSelection(null);
      if (typeof action === "object" && action !== null && "isWicket" in action && action.isWicket) {
        setDismissedPlayerId("");
      }
      if (successMessage) setMessage(successMessage);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Scoring action failed");
    } finally {
      setPending(false);
    }
  }

  async function beginInnings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await postJson(`/api/admin/matches/${matchId}/start`, "POST", {
        battingTeamId: form.get("battingTeamId"),
        strikerId: form.get("strikerId"),
        nonStrikerId: form.get("nonStrikerId"),
        bowlerId: form.get("bowlerId"),
      });
      setStartTeamOverride(null);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start innings");
    } finally {
      setPending(false);
    }
  }

  async function finishMatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await postJson(`/api/admin/matches/${matchId}`, "PATCH", {
        status: "COMPLETED",
        winnerId: completionWinner || null,
        result: completionResult || (completionWinner ? "Match completed" : "No result"),
      });
      await load();
      setMessage("Match result published.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not complete the match");
    } finally {
      setPending(false);
    }
  }

  if (!match) return <div className="card empty">{error || "Loading live scoring…"}</div>;
  const battingRoster = initialTeams.find((team) => team.id === startBattingTeam)?.players ?? [];
  const bowlingRoster = initialTeams.find((team) => team.id !== startBattingTeam)?.players ?? [];
  const battingSelectOptions = battingRoster.some((player) => player.playingXI)
    ? battingRoster.filter((player) => player.playingXI)
    : battingRoster;
  const bowlingSelectOptions = bowlingRoster.some((player) => player.playingXI)
    ? bowlingRoster.filter((player) => player.playingXI)
    : bowlingRoster;
  const canStart = match.status === "SCHEDULED" || match.status === "LIVE";
  const canComplete = match.status === "LIVE" || match.status === "PAUSED";

  return <>
    <div className="page-title">
      <div><span className="eyebrow">{match.teamA.name} v {match.teamB.name}</span><h1>Live scoring desk</h1><p>Ball-by-ball scorekeeping. Updates appear publicly within seconds.</p></div>
      <Link className="button secondary small" href={`/matches/${matchId}`} target="_blank">Public scorecard ↗</Link>
    </div>
    <div className="notice">Scoring changes are saved immediately. The public match centre refreshes automatically every 5 seconds.</div>
    {error && <div className="form-error" role="alert" style={{ marginBottom: 14 }}>{error}</div>}
    {message && <div className="form-success" role="status" style={{ marginBottom: 14 }}>{message}</div>}
    {!currentInnings && canStart && match.innings.length < 2 && <section className="panel">
      <div className="panel-head"><div><h2>{isSecondInnings ? "Start second innings" : "Start match"}</h2><p>{isSecondInnings ? "The first innings is complete. Select the chase line-up." : "Choose the batting and bowling line-ups to begin scoring."}</p></div></div>
      <form className="panel-body" onSubmit={beginInnings}>
        <div className="form-grid">
          <label className="form-field">Batting team<select name="battingTeamId" value={startBattingTeam} onChange={(event) => setStartTeamOverride(event.target.value)} required>
            <option value={initialTeams[0]?.id}>{initialTeams[0]?.name}</option><option value={initialTeams[1]?.id}>{initialTeams[1]?.name}</option>
          </select></label>
          <label className="form-field">Striker<select name="strikerId" required defaultValue=""><option value="" disabled>Select batter</option>{battingSelectOptions.map((player) => <option value={player.id} key={player.id}>{player.name}{player.playingXI ? " · XI" : ""}</option>)}</select></label>
          <label className="form-field">Non-striker<select name="nonStrikerId" required defaultValue=""><option value="" disabled>Select batter</option>{battingSelectOptions.map((player) => <option value={player.id} key={player.id}>{player.name}{player.playingXI ? " · XI" : ""}</option>)}</select></label>
          <label className="form-field">Bowler<select name="bowlerId" required defaultValue=""><option value="" disabled>Select bowler</option>{bowlingSelectOptions.map((player) => <option value={player.id} key={player.id}>{player.name}{player.playingXI ? " · XI" : ""}</option>)}</select></label>
        </div>
        {!battingSelectOptions.length || !bowlingSelectOptions.length ? <div className="form-error">Add players to both team rosters before starting an innings.</div> : null}
        <div className="form-actions"><button className="button" disabled={pending || !battingSelectOptions.length || !bowlingSelectOptions.length}>{pending ? "Starting..." : "Start innings"}</button></div>
      </form>
    </section>}
    {currentInnings && <section className="live-score">
      <div className="live-score-top"><span>{currentInnings.number === 1 ? "First" : "Second"} innings · {currentInnings.battingTeam.name} batting</span><span className={`pill ${match.status === "LIVE" ? "live" : ""}`}>{match.status.toLowerCase()}</span></div>
      <div className="live-score-value">{currentInnings.runs}<span className="score-wicket-count">/{currentInnings.wickets}</span></div>
      <div className="live-score-meta">Overs {currentInnings.overs} / {match.overs} · RR {currentInnings.runRate.toFixed(2)} · Target {match.innings.length > 1 ? match.innings[0].runs + 1 : "—"}</div>
      <div className="form-grid" style={{ marginTop: 16 }}>
        <label className="form-field" style={{ color: "#d0ded4" }}>Striker<select value={strikerId} onChange={(event) => changePlayerSelection("strikerId", event.target.value)}><option value="">Select batter</option>{battingOptions.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>
        <label className="form-field" style={{ color: "#d0ded4" }}>Non-striker<select value={nonStrikerId} onChange={(event) => changePlayerSelection("nonStrikerId", event.target.value)}><option value="">Select batter</option>{battingOptions.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>
        <label className="form-field" style={{ color: "#d0ded4" }}>Bowler<select value={bowlerId} onChange={(event) => changePlayerSelection("bowlerId", event.target.value)}><option value="">Select bowler</option>{bowlingOptions.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>
        <div className="form-field" style={{ justifyContent: "end" }}><span>&nbsp;</span><button className="button light" type="button" disabled={pending || !strikerId || !nonStrikerId || !bowlerId} onClick={() => void perform({ action: "players", strikerId, nonStrikerId, bowlerId }, "Players updated.")}>Apply players</button></div>
      </div>
      {match.status === "PAUSED" && <div className="form-actions"><button className="button light small" type="button" disabled={pending} onClick={() => void postJson(`/api/admin/matches/${matchId}`, "PATCH", { status: "LIVE" }).then(load).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not resume match"))}>Resume match</button></div>}
      {match.status === "LIVE" && <>
        <div className="score-controls">{[0, 1, 2, 3, 4, 5, 6].map((runs) => <button key={runs} className={runs === 4 || runs === 6 ? "button light" : "button"} type="button" disabled={pending} onClick={() => void perform({ action: "delivery", batterRuns: runs })}>{runs}</button>)}</div>
        <div className="form-actions">
          {(["WIDE", "NO_BALL", "BYE", "LEG_BYE"] as const).map((extra) => <button key={extra} className="button secondary small" type="button" disabled={pending} onClick={() => void perform({ action: "delivery", batterRuns: 0, extraRuns: 1, extraType: extra })}>{extra.replace("_", " ")} +1</button>)}
          <label className="form-field" style={{ color: "#d0ded4", display: "flex", flexDirection: "row", alignItems: "center", gap: 7 }}>
            <select value={dismissedPlayerId} onChange={(event) => setDismissedPlayerId(event.target.value)} style={{ width: "auto", padding: "8px" }}><option value="">Wicket: striker</option>{dismissible.map((playerId) => <option key={playerId} value={playerId}>{battingOptions.find((player) => player.id === playerId)?.name}</option>)}</select>
            <select value={wicketType} onChange={(event) => setWicketType(event.target.value)} style={{ width: "auto", padding: "8px" }}>{["Bowled", "Caught", "LBW", "Run out", "Stumped", "Hit wicket"].map((item) => <option key={item}>{item}</option>)}</select>
            <button className="button danger small" type="button" disabled={pending} onClick={() => void perform({ action: "delivery", isWicket: true, dismissal: wicketType, dismissedPlayerId: dismissedPlayerId || strikerId })}>Record wicket</button>
          </label>
          <button className="button secondary small" type="button" disabled={pending || !currentInnings.deliveries.length} onClick={() => window.confirm("Undo the last delivery?") && void perform({ action: "undo" }, "Last delivery undone.")}>Undo last ball</button>
          <button className="button secondary small" type="button" disabled={pending} onClick={() => window.confirm("End this innings?") && void perform({ action: "end_innings" }, "Innings ended.")}>End innings</button>
          <button className="button secondary small" type="button" disabled={pending} onClick={() => void postJson(`/api/admin/matches/${matchId}`, "PATCH", { status: "PAUSED" }).then(load).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not pause match"))}>Pause</button>
        </div>
      </>}
    </section>}
    {!currentInnings && match.innings.length >= 2 && match.status !== "COMPLETED" && <div className="notice">Both innings are complete. Add the final result below to publish the match.</div>}
    {reviewInnings && <section className="panel" style={{ marginTop: 16 }}>
      <div className="panel-head"><div><h2>{currentInnings ? "Live scorecard" : `${reviewInnings.number === 1 ? "First" : "Second"} innings scorecard`}</h2><p>{reviewInnings.battingTeam.name} batting · {reviewInnings.bowlingTeam.name} bowling</p></div></div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>Dismissal</th></tr></thead><tbody>
        {reviewInnings.batting.map((player) => <tr key={player.playerId}><td><strong>{player.name}</strong></td><td>{player.runs}</td><td>{player.balls}</td><td>{player.fours}</td><td>{player.sixes}</td><td>{player.dismissal || "not out"}</td></tr>)}
      </tbody></table></div>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Bowler</th><th>O</th><th>R</th><th>W</th></tr></thead><tbody>
        {reviewInnings.bowling.map((player) => <tr key={player.playerId}><td><strong>{player.name}</strong></td><td>{player.overs}</td><td>{player.runs}</td><td>{player.wickets}</td></tr>)}
      </tbody></table></div>
      <div className="panel-body"><h3 className="scoring-commentary-title">Recent commentary & delivery correction</h3>
        {reviewInnings.deliveries.slice().reverse().slice(0, 12).map((delivery) => <DeliveryEditor key={delivery.id} delivery={delivery} inningsId={reviewInnings.id} matchId={matchId} disabled={pending || match.status === "COMPLETED"} onDone={load} onError={setError} />)}
      </div>
    </section>}
    {canComplete && <section className="panel" style={{ marginTop: 16 }}>
      <div className="panel-head"><div><h2>Complete match</h2><p>Publish the final result after the innings are finished.</p></div></div>
      <form className="panel-body" onSubmit={finishMatch}>
        <div className="form-grid">
          <label className="form-field">Winner<select value={completionWinner} onChange={(event) => setCompletionWinner(event.target.value)}><option value="">No result / tie</option><option value={match.teamA.id}>{match.teamA.name}</option><option value={match.teamB.id}>{match.teamB.name}</option></select></label>
          <label className="form-field">Result summary<input value={completionResult} onChange={(event) => setCompletionResult(event.target.value)} maxLength={500} placeholder="e.g. Tigers won by 5 wickets" /></label>
        </div>
        <div className="form-actions"><button className="button" disabled={pending || Boolean(currentInnings)}>{pending ? "Publishing..." : "Complete match"}</button>{Boolean(currentInnings) && <span className="score-sub">End the current innings before completing this match.</span>}</div>
      </form>
    </section>}
  </>;
}

function DeliveryEditor({
  delivery,
  inningsId,
  matchId,
  disabled,
  onDone,
  onError,
}: {
  delivery: Delivery;
  inningsId: string;
  matchId: string;
  disabled: boolean;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setPending(true);
    try {
      await postJson(`/api/admin/matches/${matchId}/score`, "POST", {
        action: "edit",
        inningsId,
        deliveryId: delivery.id,
        batterRuns: Number(values.get("batterRuns")),
        extraRuns: Number(values.get("extraRuns")),
        extraType: values.get("extraType") || null,
        isWicket: values.get("isWicket") === "on",
        dismissal: values.get("dismissal"),
        note: values.get("note"),
      });
      setEditing(false);
      onDone();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not edit delivery");
    } finally {
      setPending(false);
    }
  }
  const description = delivery.isWicket ? `WICKET · ${delivery.dismissal || "out"}` : delivery.extraType ? `${delivery.extraType.replace("_", " ")} +${delivery.extraRuns}${delivery.batterRuns ? `, ${delivery.batterRuns} off bat` : ""}` : `${delivery.batterRuns} run${delivery.batterRuns === 1 ? "" : "s"}`;
  return <div className="commentary-item">
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
      <span><span className="commentary-over">Ball {delivery.sequence}</span>{description}{delivery.note ? ` · ${delivery.note}` : ""}</span>
      <button className="button secondary small" type="button" disabled={disabled || pending} onClick={() => setEditing((current) => !current)}>{editing ? "Close" : "Edit"}</button>
    </div>
    {editing && <form onSubmit={save} className="form-actions">
      <label className="form-field">Batter runs<input name="batterRuns" type="number" min={0} max={100} defaultValue={delivery.batterRuns} /></label>
      <label className="form-field">Extras<input name="extraRuns" type="number" min={0} max={100} defaultValue={delivery.extraRuns} /></label>
      <label className="form-field">Extra type<select name="extraType" defaultValue={delivery.extraType || ""}><option value="">None</option><option value="WIDE">Wide</option><option value="NO_BALL">No ball</option><option value="BYE">Bye</option><option value="LEG_BYE">Leg bye</option><option value="PENALTY">Penalty</option></select></label>
      <label className="form-field">Dismissal<input name="dismissal" defaultValue={delivery.dismissal || ""} /></label>
      <label className="form-field">Note<input name="note" defaultValue={delivery.note} maxLength={240} /></label>
      <label className="form-field" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}><input name="isWicket" type="checkbox" defaultChecked={delivery.isWicket} style={{ width: "auto" }} /> Wicket</label>
      <button className="button small" disabled={pending}>{pending ? "Saving..." : "Save delivery"}</button>
    </form>}
  </div>;
}
