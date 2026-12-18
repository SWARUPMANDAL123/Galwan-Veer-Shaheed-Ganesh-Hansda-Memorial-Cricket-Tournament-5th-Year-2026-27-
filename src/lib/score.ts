import type { Delivery } from "@prisma/client";

export function scoreSummary(deliveries: Delivery[], limitOvers: number) {
  const runs = deliveries.reduce((sum, delivery) => sum + delivery.batterRuns + delivery.extraRuns, 0);
  const wickets = deliveries.filter((delivery) => delivery.isWicket).length;
  const legalBalls = deliveries.filter(
    (delivery) => delivery.extraType !== "WIDE" && delivery.extraType !== "NO_BALL",
  ).length;
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const allOut = wickets >= 10;
  const allOutBalls = limitOvers * 6;
  const ballsForRate = allOut ? Math.max(legalBalls, allOutBalls) : legalBalls;
  const runRate = ballsForRate ? (runs * 6) / ballsForRate : 0;
  const extras = deliveries.reduce((sum, delivery) => sum + delivery.extraRuns, 0);
  return { runs, wickets, legalBalls, overs, extras, runRate, allOut };
}

export function commentaryFor(delivery: Delivery, overIndex: number) {
  const over = Math.floor(overIndex / 6);
  const ball = (overIndex % 6) + 1;
  const outcome = delivery.isWicket
    ? `WICKET${delivery.dismissal ? `, ${delivery.dismissal}` : ""}`
    : delivery.extraType
      ? `${delivery.extraRuns} ${delivery.extraType.toLowerCase().replace("_", " ")}${delivery.batterRuns ? ` + ${delivery.batterRuns} runs` : ""}`
      : `${delivery.batterRuns} run${delivery.batterRuns === 1 ? "" : "s"}`;
  return `${over}.${ball}: ${outcome}${delivery.note ? ` — ${delivery.note}` : ""}`;
}
