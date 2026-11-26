import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateHistory, historicalBaseline, calculateDiscount } from "../history.js";

process.env.TZ = "UTC";
const DAY = 86_400_000;
const EPOCH = Date.UTC(2011, 0, 1);
const NOW = Date.UTC(2026, 10, 25, 12);
const minute = time => (time - EPOCH) / 60_000;
const changesAt = (day, price, shipping = 0) => [minute(Date.UTC(2026, 10, day)), price, shipping];
const history = changes => ({
  asin: "B0G4VQJN55", domainId: 1, series: "BUY_BOX_SHIPPING",
  changes, lastUpdate: minute(NOW), capturedAt: NOW
});

test("extractor's live adapter history gives a $9.99 daily median across 90 complete days", async () => {
  const fixture = JSON.parse(await readFile(new URL("./fixtures/adapter-history.json", import.meta.url)));
  const baseline = historicalBaseline(fixture, fixture.capturedAt);
  assert.equal(baseline.recordedDays, 90);
  assert.equal(baseline.medianCents, 999);
  assert.equal(baseline.windowStart, "2026-08-27");
  assert.equal(baseline.windowEnd, "2026-11-24");
  assert.equal(calculateDiscount(849, baseline).percentage.toFixed(1), "15.0");
});

test("weights the baseline by daily history rather than by number of price changes", () => {
  const input = history([
    ...changesAt(1, 1000), ...changesAt(2, 1100),
    ...changesAt(2, 1200).map((value, i) => i === 0 ? value + 60 : value),
    ...changesAt(2, 1300).map((value, i) => i === 0 ? value + 120 : value),
    ...changesAt(3, 1000), ...changesAt(24, 2000)
  ]);
  assert.equal(historicalBaseline(input, NOW).medianCents, 1000);
});

test("compares daily lows using the selected period and method", () => {
  const input = history([minute(NOW - 100 * DAY), 2000, 0, ...changesAt(1, 1000), ...changesAt(24, 500)]);
  const baseline = (period, method) => historicalBaseline(input, NOW, { period, method });
  assert.equal(baseline(90, "median").referenceCents, 2000);
  assert.equal(baseline(30, "median").referenceCents, 1000);
  assert.equal(baseline(30, "low").referenceCents, 500);
  assert.equal(baseline(30, "average").referenceCents, (6 * 2000 + 23 * 1000 + 500) / 30);
  assert.equal(calculateDiscount(1000, baseline(30, "low")).percentage, -100);
});

test("includes shipping and takes each complete day's low", () => {
  const input = history([...changesAt(1, 1000, 200), ...changesAt(24, 900, 0)]);
  const baseline = historicalBaseline(input, NOW);
  assert.equal(baseline.recordedDays, 24);
  assert.equal(baseline.medianCents, 1200);
  assert.equal(calculateDiscount(1500, baseline).percentage, -25);
  assert.equal(calculateDiscount(1200, baseline).percentage, 0);
});

test("does not treat unavailable intervals as cheap prices or complete recorded days", () => {
  const input = history([...changesAt(1, 1000), ...changesAt(10, -1, -1), ...changesAt(20, 800)]);
  const baseline = historicalBaseline(input, NOW);
  assert.equal(baseline.recordedDays, 14);
  assert.equal(baseline.medianCents, 1000);
});

test("excludes the incomplete current day and history not yet observed through a full day", () => {
  const input = history([...changesAt(1, 1000), ...changesAt(25, 1)]);
  assert.equal(historicalBaseline(input, NOW).medianCents, 1000);
  input.lastUpdate = minute(Date.UTC(2026, 10, 24, 12));
  input.changes = changesAt(1, 1000);
  assert.equal(historicalBaseline(input, NOW).recordedDays, 23);
});

test("low excludes today's price in the shopper's local timezone, including across daylight saving", () => {
  process.env.TZ = "America/New_York";
  try {
    const now = Date.UTC(2026, 10, 25, 3);
    const input = { ...history([minute(Date.UTC(2026, 9, 1)), 1000, 0, minute(Date.UTC(2026, 10, 24, 23)), 500, 0]), lastUpdate: minute(now), capturedAt: now };
    const baseline = historicalBaseline(input, now, { period: 30, method: "low" });
    assert.equal(baseline.referenceCents, 1000);
    assert.equal(baseline.recordedDays, 30);
  } finally { process.env.TZ = "UTC"; }
});

test("rejects insufficient, malformed, out-of-order, stale, and mismatched history", () => {
  assert.equal(historicalBaseline(history(changesAt(24, 1000)), NOW), null);
  assert.equal(validateHistory(history([1, 1000]), NOW), null);
  assert.equal(validateHistory(history([...changesAt(2, 1000), ...changesAt(1, 1000)]), NOW), null);
  assert.equal(validateHistory({ ...history(changesAt(1, 1000)), domainId: 3 }, NOW), null);
  assert.equal(validateHistory({ ...history(changesAt(1, 1000)), capturedAt: NOW - DAY }, NOW), null);
  assert.equal(validateHistory({ ...history(changesAt(1, 1000)), lastUpdate: minute(NOW - 3 * DAY) }, NOW), null);
  assert.equal(calculateDiscount(0, { medianCents: 1000 }), null);
});
