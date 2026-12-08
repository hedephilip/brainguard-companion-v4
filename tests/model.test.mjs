import test from "node:test";
import assert from "node:assert/strict";

import {
  scoreSleep,
  scoreBp,
  scoreDiet,
  scoreSmoke,
  scoreStress,
  scoreMood,
  moveScoreFor,
  computeDomains,
  factorAverages,
  robustBaseline,
  zAgainst,
  median,
  mean,
  summarize
} from "../src/domain/scoring.js";
import { blankDoc, shiftDays, dayKey } from "../src/core/storage.js";

test("sleep scores fall as hours leave the 7-9 window", () => {
  assert.equal(scoreSleep({ sleepH: 8 }), 100);
  assert.ok(scoreSleep({ sleepH: 6 }) < scoreSleep({ sleepH: 7 }));
  assert.ok(scoreSleep({ sleepH: 4 }) < scoreSleep({ sleepH: 6 }));
  assert.equal(scoreSleep({}), null, "a missing answer is not a zero");
});

test("sleep quality shifts the score but stays clamped", () => {
  const base = scoreSleep({ sleepH: 8 });
  assert.ok(scoreSleep({ sleepH: 8, sleepQ: 5 }) >= base);
  assert.ok(scoreSleep({ sleepH: 8, sleepQ: 1 }) <= base);
  assert.ok(scoreSleep({ sleepH: 1, sleepQ: 1 }) >= 0);
  assert.ok(scoreSleep({ sleepH: 9, sleepQ: 5 }) <= 100);
});

test("blood pressure bands match the documented thresholds", () => {
  assert.equal(scoreBp({ bpSys: 118, bpDia: 76 }), 100);
  assert.equal(scoreBp({ bpSys: 142, bpDia: 92 }), 38);
  assert.equal(scoreBp({ bpSys: 185, bpDia: 125 }), 4);
  assert.equal(scoreBp({ bpSys: 120 }), null, "a single number is not a reading");
});

test("diet averages only the answered components", () => {
  assert.equal(scoreDiet({ dietVeg: "twice" }), 100);
  assert.equal(scoreDiet({ dietSalt: "twice" }), 20);
  assert.equal(scoreDiet({}), null);
  const mixed = scoreDiet({ dietVeg: "twice", dietSalt: "twice" });
  assert.ok(mixed > 20 && mixed < 100);
});

test("categorical factors map to their documented values", () => {
  assert.equal(scoreSmoke({ smoke: "none" }), 100);
  assert.equal(scoreSmoke({ smoke: "daily" }), 12);
  assert.equal(scoreSmoke({ smoke: "bogus" }), null);
  assert.equal(scoreStress({ stress: 10 }), 10);
  assert.equal(scoreMood({ mood: 5 }), 100);
});

test("movement is scored across a rolling week, not a single day", () => {
  const logs = [
    { date: "2026-12-01", moveMin: 30 },
    { date: "2026-12-02", moveMin: 30 },
    { date: "2026-12-03", moveMin: 30 },
    { date: "2026-12-04", moveMin: 30 },
    { date: "2026-12-05", moveMin: 30 }
  ];
  assert.equal(moveScoreFor(logs, "2026-12-05"), 100);
  assert.equal(moveScoreFor([], "2026-12-05"), null);
});

test("a missing domain is excluded from the index, not scored as zero", () => {
  const logs = [
    { date: "2026-12-01", sleepH: 8, sleepQ: 4 },
    { date: "2026-12-02", sleepH: 8, sleepQ: 4 },
    { date: "2026-12-03", sleepH: 8, sleepQ: 4 }
  ];
  const result = computeDomains(logs, [], "2026-12-03");
  assert.equal(result.index, 100, "sleep alone scores 100");
  assert.ok(result.coverage < 0.5, "but coverage reports how little that is");
  assert.equal(result.partial, true);
});

test("coverage reaches 1 when every domain has data and sessions exist", () => {
  const logs = [];
  for (let i = 0; i < 7; i += 1) {
    logs.push({
      date: shiftDays("2026-12-07", -i),
      sleepH: 8,
      sleepQ: 4,
      stress: 2,
      mood: 5,
      moveMin: 40,
      bpSys: 118,
      bpDia: 76,
      smoke: "none",
      alcohol: "none",
      dietVeg: "twice",
      dietFried: "never",
      dietSalt: "never",
      connect: "daily",
      hear: "no",
      vision: "no",
      mindDays: 3
    });
  }
  const sessions = [1, 2, 3, 4].map((n) => ({
    ts: Date.now() - n * 86400000,
    metrics: { tapRate: 3 + n * 0.1, swayRms: 20 + n, rtMedian: 300 + n }
  }));
  const result = computeDomains(logs, sessions, "2026-12-07");
  assert.equal(result.partial, false);
  assert.ok(result.coverage >= 0.99);
  assert.ok(result.index > 60);
});

test("robust baseline floors the spread so three points cannot fake a sigma", () => {
  const base = robustBaseline([3.2, 3.2, 3.2]);
  assert.ok(base.mad > 0, "identical values still produce a positive spread");
  const z = zAgainst([3.2, 3.2, 3.2], 3.4);
  assert.ok(Math.abs(z) < 5, "a small wobble is not a ten-sigma event");
});

test("zAgainst needs at least two baseline points", () => {
  assert.equal(zAgainst([3], 4), null);
  assert.equal(zAgainst([], 4), null);
});

test("mean and median handle empty input", () => {
  assert.equal(mean([]), null);
  assert.equal(median([]), null);
  assert.equal(median([1, 2, 3]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
});

test("summarize tolerates an empty document", () => {
  const summary = summarize(blankDoc(), dayKey(Date.now()));
  assert.equal(summary.index, null);
  assert.equal(summary.partial, true);
});

test("factorAverages reports n per factor so the UI can gate trends", () => {
  const logs = [{ date: "2026-12-01", sleepH: 7 }, { date: "2026-12-02", stress: 4 }];
  const averages = factorAverages(logs, 7, "2026-12-02");
  assert.equal(averages.sleep.n, 1);
  assert.equal(averages.stress.n, 1);
  assert.equal(averages.bp.n, 0);
  assert.equal(averages.bp.value, null);
});
