/* BrainGuard Companion — weekly plan.
 *
 * Three to five actions drawn from the user's weakest factors. The rule that
 * matters: an action library entry has to name its evidence, and the rotation is
 * deterministic per week so a plan does not silently rewrite itself mid-week.
 */

import { factorAverages, FACTORS } from "./scoring.js";
import { insights } from "./insights.js";
import { weekStartKey, dayKey } from "../core/storage.js";

export const PLAN_LIBRARY = {
  sleep: [
    { key: "pa_sleep_1", ev: "AHA LE8 2022" },
    { key: "pa_sleep_2", ev: "Sabia 2021" }
  ],
  stress: [
    { key: "pa_stress_1", ev: "AHA LE8 2022" },
    { key: "pa_stress_2", ev: "WHO 2019" }
  ],
  move: [
    { key: "pa_move_1", ev: "WHO 2020" },
    { key: "pa_move_2", ev: "WHO 2020" }
  ],
  bp: [{ key: "pa_bp_1", ev: "INTERSTROKE 2016" }],
  diet: [
    { key: "pa_diet_1", ev: "Morris 2015" },
    { key: "pa_diet_2", ev: "Morris 2015" }
  ],
  connect: [{ key: "pa_connect_1", ev: "Livingston 2024" }],
  mind: [
    { key: "pa_mind_1", ev: "FINGER 2015" },
    { key: "pa_mind_2", ev: "FINGER 2015" }
  ],
  smoke: [{ key: "pa_smoke_1", ev: "WHO 2019" }],
  alcohol: [{ key: "pa_alcohol_1", ev: "WHO 2019" }],
  hear: [{ key: "pa_hear_1", ev: "Livingston 2024" }],
  vision: [{ key: "pa_vision_1", ev: "Lancet 2024" }],
  mood: [{ key: "pa_mood_1", ev: "Lancet 2024" }],
  base: [
    { key: "pa_base_1", ev: "FINGER 2015" },
    { key: "pa_base_2", ev: "FINGER 2015" }
  ]
};

const MAX_ITEMS = 4;
const MIN_ITEMS = 3;

export function buildPlan(context, existing) {
  const today = context.today || dayKey(Date.now());
  const logs = context.logs || [];
  const averages = factorAverages(logs, 7, today);

  const ranked = FACTORS.map((f) => ({ id: f.id, value: averages[f.id].value }))
    .filter((f) => f.value !== null)
    .sort((a, b) => a.value - b.value);

  const flags = insights({ logs, sessions: context.sessions || [], today });
  const focus = [];
  for (const flag of flags) {
    for (const driver of flag.drivers || []) {
      const id = driver.key;
      if (PLAN_LIBRARY[id] && !focus.includes(id)) focus.push(id);
    }
  }

  const ordered = focus
    .map((id) => ({ id }))
    .concat(ranked.filter((f) => !focus.includes(f.id)));

  const chosen = ordered.slice(0, MAX_ITEMS);
  if (!chosen.length) chosen.push({ id: "base" });

  const week = Number(weekStartKey(today).replace(/-/g, ""));
  const items = [];

  for (const choice of chosen) {
    const library = PLAN_LIBRARY[choice.id] || [];
    if (!library.length) continue;
    // Deterministic weekly rotation: an even week number takes the second entry
    // where one exists, so the plan changes week to week without randomness.
    const pick = library.length > 1 && week % 2 === 0 ? library[1] : library[0];
    items.push({
      id: `i${items.length}`,
      factor: choice.id,
      key: pick.key,
      ev: pick.ev,
      done: false
    });
  }

  if (items.length < MIN_ITEMS) {
    for (const fallback of PLAN_LIBRARY.base) {
      if (items.length >= MIN_ITEMS) break;
      if (items.some((it) => it.key === fallback.key)) continue;
      items.push({
        id: `i${items.length}`,
        factor: "base",
        key: fallback.key,
        ev: fallback.ev,
        done: false
      });
    }
  }

  if (existing && existing.weekStart === weekStartKey(today) && Array.isArray(existing.items)) {
    for (const item of items) {
      const previous = existing.items.find((p) => p.key === item.key);
      if (previous) item.done = Boolean(previous.done);
    }
  }

  return { weekStart: weekStartKey(today), items, builtAt: Date.now() };
}

export function toggleItem(plan, id) {
  if (!plan || !Array.isArray(plan.items)) return plan;
  return Object.assign({}, plan, {
    items: plan.items.map((item) => (item.id === id ? Object.assign({}, item, { done: !item.done }) : item))
  });
}

export function planProgress(plan) {
  if (!plan || !plan.items || !plan.items.length) return { done: 0, total: 0, ratio: 0 };
  const done = plan.items.filter((i) => i.done).length;
  return { done, total: plan.items.length, ratio: done / plan.items.length };
}
