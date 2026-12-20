import assert from "node:assert/strict";
import { test } from "node:test";
import { shouldContinuePublicScorePolling } from "@/lib/live-score-polling";

test("spectator polling continues until a match reaches a terminal state", () => {
  for (const status of [null, "SCHEDULED", "PAUSED", "LIVE"]) {
    assert.equal(shouldContinuePublicScorePolling(status), true, status ?? "unknown");
  }

  assert.equal(shouldContinuePublicScorePolling("COMPLETED"), false);
  assert.equal(shouldContinuePublicScorePolling("CANCELLED"), false);
});
