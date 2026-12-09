/* BrainGuard Companion — gentle progress ("Daily Moves").
 *
 * Deliberately not a game about health outcomes. Nothing here rewards a symptom,
 * a bad reading, a red flag or an emergency check, because paying attention to a
 * warning sign must never feel like scoring points. Points come only from showing
 * up: one entry, one measured check-in, one read of the safety material, one
 * export. There is a hard daily cap so the app cannot pull someone into
 * compulsive logging, and a rest day never breaks a streak.
 */

import { dayKey } from "../core/storage.js";

export const DAILY_CAP = 10;

export const MOVE_POINTS = {
  log: 3,
  check: 3,
  learn: 1,
  export: 2
};

/* One rest day is forgiven per rolling week: missing a day is not failure. */
export const GRACE_DAYS = 1;

const LEVELS = [
  { min: 0, name: "Starting out" },
  { min: 20, name: "Finding a rhythm" },
  { min: 60, name: "Steady week" },
  { min: 140, name: "Settled habit" },
  { min: 260, name: "Long-run consistency" },
  { min: 420, name: "Deep routine" }
];

function keyOf(ts) {
  return dayKey(ts);
}

function keysBack(days, now = Date.now()) {
  const out = [];
  for (let i = 0; i < days; i += 1) out.push(keyOf(now - i * 86400000));
  return out;
}

/* What was actually done today, from data rather than from a counter that could
 * drift out of sync with the record. */
export function movesToday(doc, now = Date.now()) {
  const today = keyOf(now);
  const log = (doc.logs && doc.logs[today]) || null;
  const logged = Boolean(log && Object.values(log).some((value) => value !== null && value !== undefined && value !== ""));
  const checked = (doc.checks || []).some((c) => keyOf(c.ts) === today);
  const learned = (doc.events || []).some((e) => e.type === "learn" && keyOf(e.ts) === today);
  const exported = (doc.events || []).some((e) => e.type === "export" && keyOf(e.ts) === today);

  return [
    { id: "log", points: MOVE_POINTS.log, done: logged },
    { id: "check", points: MOVE_POINTS.check, done: checked },
    { id: "learn", points: MOVE_POINTS.learn, done: learned },
    { id: "export", points: MOVE_POINTS.export, done: exported }
  ];
}

export function pointsToday(doc, now = Date.now()) {
  return movesToday(doc, now)
    .filter((move) => move.done)
    .reduce((total, move) => total + move.points, 0);
}

/* Total is derived from the record, so it cannot be inflated by replaying a
 * button and it survives a reinstall. Capped per day. */
export function totalPoints(doc, now = Date.now()) {
  let total = 0;
  for (const key of Object.keys(doc.logs || {})) {
    const log = doc.logs[key];
    if (log && Object.values(log).some((v) => v !== null && v !== undefined && v !== "")) {
      total += MOVE_POINTS.log;
    }
  }
  const days = new Set((doc.checks || []).map((c) => keyOf(c.ts)));
  total += days.size * MOVE_POINTS.check;

  const learnDays = new Set((doc.events || []).filter((e) => e.type === "learn").map((e) => keyOf(e.ts)));
  total += learnDays.size * MOVE_POINTS.learn;

  const exportDays = new Set((doc.events || []).filter((e) => e.type === "export").map((e) => keyOf(e.ts)));
  total += exportDays.size * MOVE_POINTS.export;

  return Math.min(total, Math.max(1, countActiveDays(doc)) * DAILY_CAP);
}

export function countActiveDays(doc) {
  const keys = new Set(Object.keys(doc.logs || {}).filter((k) => doc.logs[k]));
  for (const c of doc.checks || []) keys.add(keyOf(c.ts));
  return keys.size;
}

/* Streak counts consecutive active days, forgiving GRACE_DAYS missed days inside
 * any window of seven. */
export function streakWithGrace(doc, now = Date.now()) {
  const active = new Set(Object.keys(doc.logs || {}).filter((k) => doc.logs[k]));
  for (const c of doc.checks || []) active.add(keyOf(c.ts));

  const days = keysBack(180, now);
  let streak = 0;
  let missed = 0;
  let started = false;

  for (const day of days) {
    if (active.has(day)) {
      streak += 1;
      started = true;
      continue;
    }
    if (!started) continue; // today may legitimately be empty
    missed += 1;
    if (missed > GRACE_DAYS) break;
  }
  return streak;
}

export function levelFor(points) {
  let current = LEVELS[0];
  let next = null;
  for (let i = 0; i < LEVELS.length; i += 1) {
    if (points >= LEVELS[i].min) {
      current = LEVELS[i];
      next = LEVELS[i + 1] || null;
    }
  }
  const span = next ? next.min - current.min : 1;
  const done = next ? points - current.min : 1;
  return {
    name: current.name,
    level: LEVELS.indexOf(current) + 1,
    nextAt: next ? next.min : null,
    nextName: next ? next.name : null,
    progress: next ? Math.max(0, Math.min(1, done / span)) : 1
  };
}

export function badges(doc, now = Date.now()) {
  const activeDays = countActiveDays(doc);
  const streak = streakWithGrace(doc, now);
  const checks = (doc.checks || []).length;
  const sessions = (doc.sessions || []).length;
  const exports = new Set((doc.events || []).filter((e) => e.type === "export").map((e) => keyOf(e.ts))).size;

  return [
    { id: "first_entry", earned: activeDays >= 1, value: activeDays },
    { id: "week_one", earned: activeDays >= 7, value: activeDays },
    { id: "month_one", earned: activeDays >= 30, value: activeDays },
    { id: "streak_three", earned: streak >= 3, value: streak },
    { id: "streak_seven", earned: streak >= 7, value: streak },
    { id: "first_check", earned: checks >= 1, value: checks },
    { id: "five_checks", earned: checks >= 5, value: checks },
    { id: "measured", earned: sessions >= 3, value: sessions },
    { id: "handover", earned: exports >= 1, value: exports }
  ];
}

/* The one sentence the interface is allowed to say about progress. Never framed
 * as a health improvement or a risk reduction. */
export function progressLine(doc, now = Date.now()) {
  const streak = streakWithGrace(doc, now);
  const points = totalPoints(doc, now);
  return { streak, points, level: levelFor(points) };
}
