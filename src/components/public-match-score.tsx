"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import {
  PUBLIC_SCORE_POLL_INTERVAL_MS,
  shouldContinuePublicScorePolling,
} from "@/lib/live-score-polling";

type MatchData = {
  id: string;
  status: string;
  scheduledAt: string;
  venue: string;
  overs: number;
  tossWinnerId: string | null;
  battingFirstId: string | null;
  result: string;
  tournament: { name: string; slug: string };
  teamA: { id: string; name: string; shortName: string; logoUrl: string | null };
  teamB: { id: string; name: string; shortName: string; logoUrl: string | null };
  innings: {
    id: string;
    number: number;
    status: string;
    strikerId: string | null;
    nonStrikerId: string | null;
    bowlerId: string | null;
    runs: number;
    wickets: number;
    overs: string;
    extras: number;
    runRate: number;
    battingTeam: { name: string; shortName: string };
    bowlingTeam: { name: string; shortName: string };
    batting: { playerId: string; name: string; runs: number; balls: number; fours: number; sixes: number; dismissal: string }[];
    bowling: { playerId: string; name: string; overs: string; runs: number; wickets: number }[];
    commentary: { text: string; batter: string; bowler: string }[];
    deliveries: { id: string; sequence: number; batterRuns: number; extraRuns: number; extraType: string | null; isWicket: boolean }[];
  }[];
};

export function PublicMatchScore({ matchId }: { matchId: string }) {
  const [match, setMatch] = useState<MatchData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let controller: AbortController | undefined;
    let status: string | null = null;

    const load = async () => {
      const requestController = new AbortController();
      controller = requestController;
      try {
        const response = await fetch(`/api/matches/${matchId}`, {
          cache: "no-store",
          signal: requestController.signal,
        });
        if (!response.ok) throw new Error("Unable to load match score");
        const data = (await response.json()) as MatchData;
        if (active) {
          status = data.status;
          setMatch(data);
          setError("");
        }
      } catch {
        if (active && !requestController.signal.aborted) {
          setError("The live score could not be loaded. Retrying automatically.");
        }
      } finally {
        if (active && shouldContinuePublicScorePolling(status)) {
          timer = window.setTimeout(
            () => void load(),
            PUBLIC_SCORE_POLL_INTERVAL_MS,
          );
        }
      }
    };

    void load();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      controller?.abort();
    };
  }, [matchId]);

  if (!match) {
    return error
      ? <div className="card form-error" role="alert">{error}</div>
      : <div className="card empty">Loading scorecard…</div>;
  }
  const latest = match.innings[match.innings.length - 1];
  const firstInnings = match.innings[0];
  const target = match.innings.length > 1 ? firstInnings.runs + 1 : null;
  const [completedOvers = "0", ballsInOver = "0"] = latest?.overs.split(".") ?? [];
  const legalBalls = Number(completedOvers) * 6 + Number(ballsInOver);
  const ballsRemaining = target === null ? 0 : Math.max(0, match.overs * 6 - legalBalls);
  const runsRequired = target === null || !latest ? 0 : Math.max(0, target - latest.runs);
  const requiredRate = ballsRemaining > 0 ? (runsRequired * 6) / ballsRemaining : 0;
  const currentBatters = latest
    ? [latest.batting.find((player) => player.playerId === latest.strikerId), latest.batting.find((player) => player.playerId === latest.nonStrikerId)].filter((player) => player !== undefined)
    : [];
  const currentBowler = latest?.bowling.find((player) => player.playerId === latest.bowlerId);
  const recentDeliveries = latest?.deliveries.slice(-6) ?? [];
  const tossWinner = match.tossWinnerId === match.teamA.id ? match.teamA : match.tossWinnerId === match.teamB.id ? match.teamB : null;

  return (
    <div className="scorecard">
      {error && <div className="card form-error" role="alert">{error}</div>}
      <header className="scorecard-hero" id="summary">
        <div className="scorecard-kicker"><span>{match.tournament.name}</span><span className={`pill ${match.status === "LIVE" ? "live" : ""}`}>{match.status.toLowerCase()}</span></div>
        <div className="scorecard-teams">
          {[match.teamA, match.teamB].map((team, index) => <div className="scorecard-team" key={team.id}>
            {team.logoUrl ? <Image src={team.logoUrl} alt="" width={46} height={46} unoptimized /> : <span className="scorecard-team-mark">{team.shortName.slice(0, 3)}</span>}
            <strong>{team.name}</strong>
            {index === 0 && <span className="scorecard-versus">VS</span>}
          </div>)}
        </div>
        <div className="scorecard-match-meta">{new Date(match.scheduledAt).toLocaleString()}<span>·</span>{match.venue || "Venue to be announced"}</div>
        {tossWinner && <div className="scorecard-toss">{tossWinner.name} won the toss{match.battingFirstId ? ` · ${match.battingFirstId === match.teamA.id ? match.teamA.name : match.teamB.name} batting first` : ""}</div>}
        {latest ? <div className="scorecard-main-score">
          <div>
            <span className="scorecard-batting-team">{latest.battingTeam.name} batting</span>
            <div className="live-score-value">{latest.runs}<span>/{latest.wickets}</span></div>
            <div className="live-score-meta">{latest.overs} overs <span>·</span> RR {latest.runRate.toFixed(2)} <span>·</span> Extras {latest.extras}</div>
          </div>
          {target !== null && <div className="chase-summary">
            <span>Target <strong>{target}</strong></span>
            <span>Need <strong>{runsRequired}</strong> from {ballsRemaining} balls</span>
            <span>Required rate <strong>{requiredRate.toFixed(2)}</strong></span>
          </div>}
        </div> : <div className="scorecard-scheduled">Match scheduled for {new Date(match.scheduledAt).toLocaleString()}</div>}
        {match.innings.length > 1 && <div className="scorecard-first-innings">First innings · {firstInnings.battingTeam.shortName} {firstInnings.runs}/{firstInnings.wickets} ({firstInnings.overs} ov)</div>}
        {match.result && <div className="scorecard-result">{match.result}</div>}
      </header>

      <nav className="scorecard-tabs" aria-label="Match scorecard sections">
        <a href="#summary">Summary</a><a href="#scorecard-batting">Scorecard</a><a href="#scorecard-commentary">Commentary</a><a href="#statistics">Statistics</a><a href={`/tournaments/${match.tournament.slug}#points-table`}>Points table</a>
      </nav>

      {latest && <>
        <section className="scorecard-panel" id="statistics">
          <div className="scorecard-section-title"><div><span className="eyebrow">In play</span><h2>{match.status === "LIVE" ? "At the crease" : "Innings snapshot"}</h2></div></div>
          <div className="player-stat-grid">
            <div className="player-stat-card">
              <span className="player-stat-label">Batters</span>
              {currentBatters.length ? currentBatters.map((player) => <div className="active-player" key={player.playerId}>
                <strong>{player.name}{player.playerId === latest.strikerId ? " *" : ""}</strong><span>{player.runs} <small>({player.balls})</small></span><small>SR {player.balls ? ((player.runs / player.balls) * 100).toFixed(1) : "0.0"}</small>
              </div>) : <span className="score-sub">Batter figures appear after the first delivery.</span>}
            </div>
            <div className="player-stat-card">
              <span className="player-stat-label">Current bowler</span>
              {currentBowler ? <div className="active-player active-bowler"><strong>{currentBowler.name}</strong><span>{currentBowler.overs}-{currentBowler.runs}-{currentBowler.wickets}</span><small>Economy {(() => {
                const [overs = "0", balls = "0"] = currentBowler.overs.split(".");
                const bowled = Number(overs) * 6 + Number(balls);
                return bowled ? ((currentBowler.runs * 6) / bowled).toFixed(2) : "0.00";
              })()}</small></div> : <span className="score-sub">Bowling figures appear after the first delivery.</span>}
            </div>
            <div className="player-stat-card recent-balls-card">
              <span className="player-stat-label">Last 6 deliveries</span>
              {recentDeliveries.length ? <div className="ball-indicators">{recentDeliveries.map((delivery) => {
                const label = delivery.isWicket ? "W" : delivery.extraType ? delivery.extraType === "WIDE" ? "Wd" : delivery.extraType === "NO_BALL" ? "Nb" : delivery.extraType === "LEG_BYE" ? "Lb" : "B" : String(delivery.batterRuns);
                return <span className={`ball-indicator${delivery.isWicket ? " wicket" : delivery.batterRuns === 4 || delivery.batterRuns === 6 ? " boundary" : ""}`} key={delivery.id}>{label}</span>;
              })}</div> : <span className="score-sub">Ball updates will appear here.</span>}
            </div>
          </div>
        </section>

        <section className="scorecard-panel" id="scorecard-batting">
          <div className="scorecard-section-title"><div><span className="eyebrow">Match figures</span><h2>Scorecard</h2></div></div>
          {match.innings.map((innings) => <section className="innings-card" key={innings.id}>
            <div className="innings-card-heading"><div><h3>{innings.number === 1 ? "1st" : "2nd"} innings · {innings.battingTeam.name}</h3><span>{innings.runs}/{innings.wickets} · {innings.overs} overs</span></div><strong>RR {innings.runRate.toFixed(2)}</strong></div>
            <div className="table-wrap">
              <table className="data-table scorecard-table">
                <thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th><th>Dismissal</th></tr></thead>
                <tbody>{innings.batting.map((player) => <tr key={player.playerId}><td><strong>{player.name}</strong></td><td>{player.runs}</td><td>{player.balls}</td><td>{player.fours}</td><td>{player.sixes}</td><td>{player.balls ? ((player.runs / player.balls) * 100).toFixed(1) : "—"}</td><td>{player.dismissal || "not out"}</td></tr>)}</tbody>
              </table>
            </div>
            <div className="innings-bowling">
              <h4>Bowling</h4>
              <div className="table-wrap"><table className="data-table scorecard-table">
                <thead><tr><th>Bowler</th><th>O</th><th>R</th><th>W</th><th>Eco</th></tr></thead>
                <tbody>{innings.bowling.map((player) => {
                  const [overs = "0", balls = "0"] = player.overs.split(".");
                  const bowled = Number(overs) * 6 + Number(balls);
                  return <tr key={player.playerId}><td><strong>{player.name}</strong></td><td>{player.overs}</td><td>{player.runs}</td><td>{player.wickets}</td><td>{bowled ? ((player.runs * 6) / bowled).toFixed(2) : "—"}</td></tr>;
                })}</tbody>
              </table></div>
            </div>
          </section>)}
        </section>
      </>}

      <section className="scorecard-panel" id="scorecard-commentary">
        <div className="scorecard-section-title"><div><span className="eyebrow">Ball by ball</span><h2>Commentary</h2></div></div>
        {match.innings.map((innings) => <section className="innings-commentary" key={innings.id}>
          <h3>{innings.number === 1 ? "1st" : "2nd"} innings · {innings.battingTeam.name}</h3>
          <div className="commentary-list">{innings.commentary.length ? innings.commentary.map((item, index) => <div className="commentary-item" key={`${item.text}-${index}`}><span className="commentary-over">{item.text.split(":")[0]}</span>{item.bowler} to {item.batter} — {item.text.split(": ").slice(1).join(": ")}</div>) : <div className="score-sub">Commentary will appear as the match is scored.</div>}</div>
        </section>)}
        {!match.innings.length && <div className="empty">The scorecard will be available when play begins.</div>}
      </section>
    </div>
  );
}
