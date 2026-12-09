import test from "node:test";
import assert from "node:assert/strict";

import {
  DAILY_CAP,
  badges,
  levelFor,
  movesToday,
  pointsToday,
  streakWithGrace,
  totalPoints
} from "../src/domain/gamify.js";
import { dayKey } from "../src/core/storage.js";

const NOW = Date.UTC(2026, 11, 9, 9, 0, 0);
const today = dayKey(NOW);
const yesterday = dayKey(NOW - 86400000);
const twoAgo = dayKey(NOW - 2 * 86400000);

function doc(overrides = {}) {
  return {
    logs: {},
    checks: [],
    sessions: [],
    events: [],
    ...overrides
  };
}

test("moves reflect recorded activity, not button presses", () => {
  const empty = movesToday(doc(), NOW);
  assert.equal(empty.every((m) => !m.done), true);
  assert.equal(pointsToday(doc(), NOW), 0);

  const filled = doc({
    logs: { [today]: { sleepH: 7 } },
    checks: [{ ts: NOW, condition: "stroke", level: "routine" }],
    events: [{ type: "learn", ts: NOW }]
  });
  const moves = movesToday(filled, NOW);
  assert.equal(moves.find((m) => m.id === "log").done, true);
  assert.equal(moves.find((m) => m.id === "check").done, true);
  assert.equal(moves.find((m) => m.id === "learn").done, true);
  assert.equal(moves.find((m) => m.id === "export").done, false);
  assert.equal(pointsToday(filled, NOW), 7);
});

test("an empty log entry does not count as showing up", () => {
  const blank = doc({ logs: { [today]: { sleepH: null, moveMin: "" } } });
  assert.equal(movesToday(blank, NOW).find((m) => m.id === "log").done, false);
  assert.equal(totalPoints(blank, NOW), 0);
});

test("emergency check-ins never award more than a routine one", () => {
  const routine = doc({ checks: [{ ts: NOW, condition: "stroke", level: "routine" }] });
  const emergency = doc({ checks: [{ ts: NOW, condition: "stroke", level: "emergency" }] });
  assert.equal(pointsToday(routine, NOW), pointsToday(emergency, NOW));
});

test("points are derived from the record and cannot be farmed by repeating a click", () => {
  const once = doc({ logs: { [today]: { sleepH: 7 } } });
  const twice = doc({ logs: { [today]: { sleepH: 7, moveMin: 10 } } });
  assert.equal(totalPoints(once, NOW), 3);
  assert.equal(totalPoints(twice, NOW), 3, "two entries on one day still earn one daily move");
});

test("a single missed day does not break the streak, two do", () => {
  const withGap = doc({ logs: { [today]: { sleepH: 7 }, [twoAgo]: { sleepH: 7 } } });
  assert.equal(streakWithGrace(withGap, NOW), 2, "one rest day is forgiven");

  const twoGaps = doc({
    logs: {
      [today]: { sleepH: 7 },
      [dayKey(NOW - 3 * 86400000)]: { sleepH: 7 }
    }
  });
  assert.equal(streakWithGrace(twoGaps, NOW), 1);
});

test("an empty today does not zero yesterday's streak", () => {
  const d = doc({ logs: { [yesterday]: { sleepH: 7 }, [twoAgo]: { sleepH: 7 } } });
  assert.equal(streakWithGrace(d, NOW), 2);
});

test("levels advance and expose the next threshold", () => {
  const at0 = levelFor(0);
  assert.equal(at0.level, 1);
  assert.equal(at0.nextAt, 20);

  const at20 = levelFor(20);
  assert.equal(at20.level, 2);
  assert.equal(at20.name, "Finding a rhythm");

  const top = levelFor(9999);
  assert.equal(top.nextAt, null);
  assert.equal(top.progress, 1);
});

test("badges describe consistency, not health outcomes", () => {
  const d = doc({ logs: { [today]: { sleepH: 7 } }, checks: [{ ts: NOW, condition: "stroke", level: "routine" }] });
  const earned = badges(d, NOW).filter((b) => b.earned).map((b) => b.id);
  assert.ok(earned.includes("first_entry"));
  assert.ok(earned.includes("first_check"));
  assert.ok(!earned.includes("week_one"));

  for (const badge of badges(d, NOW)) {
    assert.ok(!/risk|improv|health|symptom/i.test(badge.id), "badge ids must not imply a clinical outcome");
  }
});

test("the daily cap bounds what one day can add", () => {
  const heavy = doc({
    logs: { [today]: { sleepH: 7 } },
    checks: [{ ts: NOW, condition: "a", level: "routine" }],
    events: [
      { type: "learn", ts: NOW },
      { type: "export", ts: NOW }
    ]
  });
  assert.ok(pointsToday(heavy, NOW) <= DAILY_CAP);
});
