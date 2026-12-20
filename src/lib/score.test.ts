import assert from "node:assert/strict";
import { test } from "node:test";
import type { Delivery } from "@prisma/client";
import { commentaryFor, scoreSummary } from "@/lib/score";

function delivery(
  sequence: number,
  values: Partial<Pick<Delivery, "batterRuns" | "extraRuns" | "extraType" | "isWicket" | "dismissal">> = {},
): Delivery {
  return {
    id: `delivery-${sequence}`,
    inningsId: "innings-1",
    sequence,
    batterId: null,
    nonStrikerId: null,
    bowlerId: null,
    batterRuns: values.batterRuns ?? 0,
    extraRuns: values.extraRuns ?? 0,
    extraType: values.extraType ?? null,
    isWicket: values.isWicket ?? false,
    dismissal: values.dismissal ?? null,
    dismissedPlayerId: null,
    note: "",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

test("score summary separates legal balls from wides and no-balls", () => {
  const summary = scoreSummary([
    delivery(1, { batterRuns: 4 }),
    delivery(2, { extraRuns: 1, extraType: "WIDE" }),
    delivery(3, { batterRuns: 2, extraRuns: 1, extraType: "NO_BALL" }),
    delivery(4, { extraRuns: 2, extraType: "BYE" }),
    delivery(5, { isWicket: true, dismissal: "Bowled" }),
  ], 20);

  assert.equal(summary.runs, 10);
  assert.equal(summary.wickets, 1);
  assert.equal(summary.legalBalls, 3);
  assert.equal(summary.overs, "0.3");
  assert.equal(summary.extras, 4);
});

test("successive one-run scoring actions update the innings total", () => {
  const firstDelivery = delivery(1, { batterRuns: 1 });
  assert.equal(scoreSummary([firstDelivery], 20).runs, 1);

  const consecutiveDeliveries = [
    firstDelivery,
    delivery(2, { batterRuns: 1 }),
    delivery(3, { batterRuns: 1 }),
  ];
  const summary = scoreSummary(consecutiveDeliveries, 20);

  assert.equal(summary.runs, 3);
  assert.equal(summary.legalBalls, 3);
  assert.equal(summary.overs, "0.3");
});

test("all-out run rate uses the full innings allocation", () => {
  const deliveries = Array.from({ length: 10 }, (_, index) =>
    delivery(index + 1, { batterRuns: index === 0 ? 18 : 0, isWicket: true }),
  );
  const summary = scoreSummary(deliveries, 20);

  assert.equal(summary.allOut, true);
  assert.equal(summary.runRate, 0.9);
});

test("commentary labels use legal ball position for an extra delivery", () => {
  const wide = delivery(7, { extraRuns: 1, extraType: "WIDE" });
  assert.equal(commentaryFor(wide, 6), "1.1: 1 wide");
});
