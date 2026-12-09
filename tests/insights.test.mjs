import test from "node:test";
import assert from "node:assert/strict";

import { insights, provenanceFor, provenanceVerified, referral, diffSummary, RULESET } from "../src/domain/insights.js";
import { shiftDays } from "../src/core/storage.js";

const TODAY = "2026-12-07";

function daysBack(n, patch) {
  const out = [];
  for (let i = n - 1; i >= 0; i -= 1) out.push(Object.assign({ date: shiftDays(TODAY, -i) }, patch));
  return out;
}

test("no data produces no cards rather than an empty reassurance", () => {
  assert.deepEqual(insights({ logs: [], sessions: [], today: TODAY }), []);
});

test("three clean days produce the steady card", () => {
  const list = insights({ logs: daysBack(3, { sleepH: 8, moveMin: 60, stress: 3, mood: 4 }), sessions: [], today: TODAY });
  assert.equal(list.length, 1);
  assert.equal(list[0].id, "steady");
  assert.equal(list[0].sev, "good");
});

test("a crisis blood pressure reading escalates to urgent and sorts first", () => {
  const logs = daysBack(3, { sleepH: 8 });
  logs[logs.length - 1].bpSys = 186;
  logs[logs.length - 1].bpDia = 124;
  const list = insights({ logs, sessions: [], today: TODAY });
  assert.equal(list[0].id, "bp_crisis");
  assert.equal(list[0].sev, "urgent");
  assert.equal(list[0].vars.v, "186/124");
});

test("short sleep fires below 6.5 hours averaged over the week", () => {
  const list = insights({ logs: daysBack(7, { sleepH: 5.2, moveMin: 40 }), sessions: [], today: TODAY });
  const card = list.find((i) => i.id === "sleep_short");
  assert.ok(card, "expected a sleep card");
  assert.equal(card.sev, "act");

  const ok = insights({ logs: daysBack(7, { sleepH: 7.5, moveMin: 40 }), sessions: [], today: TODAY });
  assert.ok(!ok.some((i) => i.id === "sleep_short"));
});

test("low movement needs at least three logged days", () => {
  const sparse = insights({ logs: daysBack(2, { moveMin: 5 }), sessions: [], today: TODAY });
  assert.ok(!sparse.some((i) => i.id === "move_low"), "two days is not enough to judge a week");
  const full = insights({ logs: daysBack(7, { moveMin: 5, sleepH: 8 }), sessions: [], today: TODAY });
  assert.ok(full.some((i) => i.id === "move_low"));
});

test("the cross-factor card needs two co-occurring weeks", () => {
  const logs = daysBack(14, { sleepH: 5.8, moveMin: 10 });
  const list = insights({ logs, sessions: [], today: TODAY });
  assert.ok(list.some((i) => i.id === "pattern_sleep_move"));

  const singleWeek = insights({ logs: daysBack(9, { sleepH: 5.8, moveMin: 10 }), sessions: [], today: TODAY });
  assert.ok(!singleWeek.some((i) => i.id === "pattern_sleep_move"));
});

test("mood, connection, smoking and alcohol rules fire on their thresholds", () => {
  const lowMood = insights({ logs: daysBack(7, { mood: 1, sleepH: 8 }), sessions: [], today: TODAY });
  assert.ok(lowMood.some((i) => i.id === "mood_low"));

  const isolated = insights({ logs: daysBack(7, { connect: "rare", sleepH: 8 }), sessions: [], today: TODAY });
  assert.ok(isolated.some((i) => i.id === "connect_low"));

  const smoker = insights({ logs: daysBack(3, { smoke: "daily", sleepH: 8 }), sessions: [], today: TODAY });
  assert.ok(smoker.some((i) => i.id === "smoke_daily"));

  const drinker = insights({ logs: daysBack(3, { alcohol: "high", sleepH: 8 }), sessions: [], today: TODAY });
  assert.ok(drinker.some((i) => i.id === "alcohol_high"));
});

test("a sensor change needs two consecutive same-direction sessions after a baseline", () => {
  const sessions = [
    { ts: 1, metrics: { tapRate: 3.3 } },
    { ts: 2, metrics: { tapRate: 3.3 } },
    { ts: 3, metrics: { tapRate: 2.2 } },
    { ts: 4, metrics: { tapRate: 2.1 } }
  ];
  const list = insights({ logs: daysBack(3, { sleepH: 8 }), sessions, today: TODAY });
  const card = list.find((i) => i.id === "sensor_change");
  assert.ok(card, "expected a measured-change card");
  assert.ok(Number(card.vars.d) > 1);
});

test("changing metrics collapse into one card, not one per metric", () => {
  const sessions = [
    { ts: 1, metrics: { tapRate: 3.3, swayRms: 20, rtMedian: 300 } },
    { ts: 2, metrics: { tapRate: 3.3, swayRms: 20, rtMedian: 300 } },
    { ts: 3, metrics: { tapRate: 2.0, swayRms: 40, rtMedian: 420 } },
    { ts: 4, metrics: { tapRate: 1.9, swayRms: 42, rtMedian: 430 } }
  ];
  const list = insights({ logs: daysBack(3, { sleepH: 8 }), sessions, today: TODAY });
  assert.equal(list.filter((i) => i.id === "sensor_change").length, 1);
});

test("every card carries provenance and no card claims verification", () => {
  const list = insights({ logs: daysBack(7, { sleepH: 5, moveMin: 5 }), sessions: [], today: TODAY });
  assert.ok(list.length > 0);
  for (const item of list) {
    assert.ok(item.prov, "provenance is always attached");
    assert.equal(item.prov.ruleset, RULESET.id);
    assert.equal(item.prov.verified, false, "citations stay unverified until checked");
    assert.equal(item.prov.guideline, null);
  }
  assert.equal(provenanceVerified(list), false);
  assert.equal(provenanceFor("does_not_exist").verified, false);
});

test("referral maps the worst card to a timeframe", () => {
  assert.deepEqual(referral([]), { level: "none", insight: null });
  assert.equal(referral([{ sev: "urgent" }]).level, "now");
  assert.equal(referral([{ sev: "act" }]).level, "soon");
  assert.equal(referral([{ sev: "watch" }]).level, "watch");
  assert.equal(referral([{ sev: "good" }]).level, "routine");
});

test("diffSummary reports movement and ignores noise below five points", () => {
  const previous = { ts: Date.now() - 3 * 86400000, index: 60, factors: { sleep: 70, bp: 50 } };
  const current = { index: 66, factors: { sleep: 76, bp: 52 } };
  const diff = diffSummary(previous, current);
  assert.equal(diff.indexDelta, 6);
  assert.equal(diff.changed.length, 1);
  assert.equal(diff.changed[0].id, "sleep");
  assert.equal(diff.daysAgo, 3);
});

test("diffSummary returns null without a previous snapshot", () => {
  assert.equal(diffSummary(null, { index: 1 }), null);
  assert.equal(diffSummary({ index: 1 }, null), null);
});

test("an above-target reading does not claim symptoms the user never reported", async () => {
  const { STRINGS } = await import("../src/ui/i18n.js");
  const logs = daysBack(3, { sleepH: 8 });
  logs[logs.length - 1].bpSys = 145;
  logs[logs.length - 1].bpDia = 92;
  const card = insights({ logs, sessions: [], today: TODAY }).find((i) => i.id === "bp_high");
  assert.ok(card, "expected an above-target card");
  assert.equal(card.bodyKey, "in_bp_high_b");
  assert.ok(!/reported symptoms/i.test(STRINGS[card.bodyKey]), "copy must not assert an unanswered symptom question");
});

test("a crisis reading branches on the symptom answer", async () => {
  const { STRINGS } = await import("../src/ui/i18n.js");
  const base = daysBack(3, { sleepH: 8 });
  const last = base[base.length - 1];
  last.bpSys = 186;
  last.bpDia = 124;

  const calm = insights({ logs: base, sessions: [], today: TODAY }).find((i) => i.id === "bp_crisis");
  assert.equal(calm.bodyKey, "in_bp_b_calm");

  last.bpSymptoms = "yes";
  const urgent = insights({ logs: base, sessions: [], today: TODAY }).find((i) => i.id === "bp_crisis");
  assert.equal(urgent.bodyKey, "in_bp_b");
  assert.ok(/emergency services/i.test(STRINGS[urgent.bodyKey]));
});