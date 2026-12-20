export const PUBLIC_SCORE_POLL_INTERVAL_MS = 5_000;

export function shouldContinuePublicScorePolling(status: string | null) {
  return status !== "COMPLETED" && status !== "CANCELLED";
}
