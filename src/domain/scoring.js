/* BrainGuard Companion — scoring model.
 *
 * Everything here is deterministic arithmetic over the user's own entries.
 * There is no disease probability anywhere in this file, and no population norm:
 * each 0-100 number summarises how well one documented risk factor is being
 * managed, and every derived number reports how much data stands behind it.
 *
 * Design rules:
 *  - a missing answer stays missing; it is never scored as zero
 *  - an index divides by the weight actually covered, and reports that coverage
 *  - a trend needs a baseline; without one the UI is told null, not a guess
 */

import { shiftDays, dayKey } from "../core/storage.js";

export const FACTORS = [
  { id: "sleep", domain: "sleep", icon: "moon", labelKey: "f_sleep", evidence: ["Sabia 2021", "AHA LE8 2022"] },
  { id: "stress", domain: "sleep", icon: "pulse", labelKey: "f_stress", evidence: ["AHA LE8 2022"] },
  { id: "mood", domain: "mind", icon: "heart", labelKey: "f_mood", evidence: ["Lancet 2024"] },
  { id: "move", domain: "heart", icon: "bolt", labelKey: "f_move", evidence: ["WHO 2020", "AHA LE8 2022"] },
  { id: "bp", domain: "heart", icon: "bp", labelKey: "f_bp", evidence: ["INTERSTROKE 2016"] },
  { id: "smoke", domain: "heart", icon: "smoke", labelKey: "f_smoke", evidence: ["WHO 2019"] },
  { id: "alcohol", domain: "heart", icon: "cup", labelKey: "f_alcohol", evidence: ["WHO 2019"] },
  { id: "diet", domain: "heart", icon: "food", labelKey: "f_diet", evidence: ["Morris 2015"] },
  { id: "connect", domain: "mind", icon: "people", labelKey: "f_connect", evidence: ["Livingston 2024"] },
  { id: "hear", domain: "senses", icon: "ear", labelKey: "f_hear", evidence: ["Livingston 2024"] },
  { id: "vision", domain: "senses", icon: "eye", labelKey: "f_vision", evidence: ["Lancet 2024"] },
  { id: "mind", domain: "mind", icon: "brain", labelKey: "f_mind", evidence: ["FINGER 2015"] }
];

export const DOMAINS = [
  { id: "heart", weight: 0.28, labelKey: "d_heart", factors: { bp: 0.34, smoke: 0.2, move: 0.22, diet: 0.14, alcohol: 0.1 } },
  { id: "sleep", weight: 0.22, labelKey: "d_sleep", factors: { sleep: 0.7, stress: 0.3 } },
  { id: "mind", weight: 0.2, labelKey: "d_mind", factors: { mind: 0.4, connect: 0.35, mood: 0.25 } },
  { id: "senses", weight: 0.1, labelKey: "d_senses", factors: { hear: 0.5, vision: 0.5 } },
  { id: "motion", weight: 0.2, labelKey: "d_motion", factors: null }
];

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round = (v) => Math.round(v);
const present = (v) => v !== null && v !== undefined && v !== "";

/* ------------------------------------------------------------- per-factor */

export function scoreSleep(value) {
  if (!present(value.sleepH)) return null;
  const hours = Number(value.sleepH);
  if (!Number.isFinite(hours)) return null;
  let score;
  if (hours >= 7 && hours <= 9) score = 100;
  else if (hours >= 6.5) score = 80;
  else if (hours >= 6) score = 62;
  else if (hours >= 5) score = 42;
  else if (hours >= 4) score = 26;
  else score = 12;
  if (hours > 9) score = hours <= 10 ? 72 : 52;
  if (present(value.sleepQ)) score += (Number(value.sleepQ) - 3) * 6;
  return clamp(round(score), 0, 100);
}

export function scoreStress(value) {
  if (!present(value.stress)) return null;
  return clamp(round(100 - Number(value.stress) * 9), 0, 100);
}

export function scoreMood(value) {
  if (!present(value.mood)) return null;
  return clamp(round((Number(value.mood) - 1) * 25), 0, 100);
}

export function scoreBp(value) {
  const sys = Number(value.bpSys);
  const dia = Number(value.bpDia);
  if (!sys || !dia) return null;
  if (sys < 120 && dia < 80) return 100;
  if (sys < 130 && dia < 80) return 88;
  if (sys < 140 && dia < 90) return 66;
  if (sys < 160 && dia < 100) return 38;
  if (sys < 180 && dia < 120) return 14;
  return 4;
}

export function scoreSmoke(value) {
  if (!present(value.smoke)) return null;
  return { none: 100, occ: 45, daily: 12 }[value.smoke] ?? null;
}

export function scoreAlcohol(value) {
  if (!present(value.alcohol)) return null;
  return { none: 100, low: 78, mid: 45, high: 15 }[value.alcohol] ?? null;
}

export function scoreDiet(value) {
  const map = { never: 0, once: 1, twice: 2 };
  let points = 0;
  let weight = 0;
  if (present(value.dietVeg)) {
    points += [6, 18, 30][map[value.dietVeg]] ?? 0;
    weight += 30;
  }
  if (present(value.dietFried)) {
    points += [30, 18, 6][map[value.dietFried]] ?? 0;
    weight += 30;
  }
  if (present(value.dietSalt)) {
    points += [40, 24, 8][map[value.dietSalt]] ?? 0;
    weight += 40;
  }
  if (!weight) return null;
  return clamp(round((points / weight) * 100), 0, 100);
}

export function scoreConnect(value) {
  if (!present(value.connect)) return null;
  return { daily: 100, weekly: 78, rare: 42, never: 15 }[value.connect] ?? null;
}

export function scoreHear(value) {
  if (!present(value.hear)) return null;
  return { no: 100, some: 60, yes: 25 }[value.hear] ?? null;
}

export function scoreVision(value) {
  if (!present(value.vision)) return null;
  return { no: 100, some: 60, yes: 25 }[value.vision] ?? null;
}

export function scoreMind(value) {
  if (!present(value.mindDays)) return null;
  const days = Number(value.mindDays);
  if (!Number.isFinite(days)) return null;
  return clamp(round((days / 3) * 100), 0, 100);
}

export const SCORERS = {
  sleep: scoreSleep,
  stress: scoreStress,
  mood: scoreMood,
  bp: scoreBp,
  smoke: scoreSmoke,
  alcohol: scoreAlcohol,
  diet: scoreDiet,
  connect: scoreConnect,
  hear: scoreHear,
  vision: scoreVision,
  mind: scoreMind
};

/* Movement is a weekly quantity, so it is scored over a rolling window rather
 * than per day. 150 minutes of moderate activity per week scores 100. */
export function moveScoreFor(logs, endKey, windowDays = 7) {
  let total = 0;
  let seen = 0;
  for (let i = 0; i < windowDays; i += 1) {
    const key = shiftDays(endKey, -i);
    const entry = logs.find((l) => l.date === key);
    if (entry && present(entry.moveMin)) {
      total += Number(entry.moveMin) || 0;
      seen += 1;
    }
  }
  if (!seen) return null;
  return clamp(round((total / 150) * 100), 0, 100);
}

export function scoreFactor(id, log, logs, endKey) {
  if (id === "move") return moveScoreFor(logs, endKey || log.date);
  const scorer = SCORERS[id];
  return scorer ? scorer(log) : null;
}

/* --------------------------------------------------------------- aggregate */

export function factorSeries(logs, endKey) {
  const out = {};
  for (const factor of FACTORS) out[factor.id] = [];
  const sorted = logs.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const log of sorted) {
    for (const factor of FACTORS) {
      const value = scoreFactor(factor.id, log, sorted, endKey || log.date);
      if (value !== null && value !== undefined) out[factor.id].push({ date: log.date, v: value });
    }
  }
  return out;
}

export function mean(values) {
  if (!values.length) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

export function median(values) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function factorAverages(logs, days, endKey) {
  const series = factorSeries(logs, endKey);
  const out = {};
  for (const factor of FACTORS) {
    const points = series[factor.id].slice(-days);
    const values = points.map((p) => p.v);
    out[factor.id] = {
      value: values.length ? round(mean(values)) : null,
      n: values.length,
      series: series[factor.id]
    };
  }
  return out;
}

/* ------------------------------------------------------------ sensor stats */

export const METRICS = [
  { id: "tapRate", dir: 1, unit: "/s", labelKey: "m_tap_rate" },
  { id: "tapCv", dir: -1, unit: "%", labelKey: "m_tap_cv" },
  { id: "speechRate", dir: 1, unit: "/s", labelKey: "m_speech_rate" },
  { id: "f0Sd", dir: -1, unit: "st", labelKey: "m_f0" },
  { id: "pauseRatio", dir: -1, unit: "%", labelKey: "m_pause" },
  { id: "swayRms", dir: -1, unit: "mg", labelKey: "m_sway" },
  { id: "rtMedian", dir: -1, unit: "ms", labelKey: "m_rt" },
  { id: "rtCv", dir: -1, unit: "%", labelKey: "m_rt_cv" }
];

export function metricSeries(sessions, id) {
  return sessions
    .map((s) => (s.metrics ? s.metrics[id] : null))
    .filter((v) => typeof v === "number" && Number.isFinite(v));
}

export function robustBaseline(values) {
  if (!values || values.length < 2) return null;
  const med = median(values);
  const deviations = values.map((v) => Math.abs(v - med));
  // Floor the spread at 4% of the median: with three baseline points a tiny MAD
  // would otherwise turn a 5% wobble into a ten-sigma "change".
  const mad = Math.max(median(deviations), Math.abs(med) * 0.04, 0.0001);
  return { med, mad, n: values.length };
}

export function zAgainst(baseValues, value) {
  const base = robustBaseline(baseValues);
  if (!base || typeof value !== "number" || !Number.isFinite(value)) return null;
  return (0.6745 * (value - base.med)) / base.mad;
}

export function motionDomain(sessions) {
  if (!sessions || sessions.length < 3) {
    return { value: null, n: sessions ? sessions.length : 0, deltas: [], coverage: 0 };
  }
  const scores = [];
  const deltas = [];
  let used = 0;
  for (const metric of METRICS) {
    const series = metricSeries(sessions, metric.id);
    if (series.length < 3) continue;
    const last = series[series.length - 1];
    const z = zAgainst(series.slice(0, -1), last);
    if (z === null) continue;
    used += 1;
    scores.push(clamp(100 - Math.abs(z) * 15, 0, 100));
    if (Math.abs(z) >= 1.4) {
      deltas.push({ id: metric.id, z, dir: z > 0 ? metric.dir : -metric.dir, value: last });
    }
  }
  return {
    value: scores.length ? round(mean(scores)) : null,
    n: sessions.length,
    deltas,
    coverage: used / METRICS.length
  };
}

/* ------------------------------------------------------------- index & co */

export function computeDomains(logs, sessions, endKey, windowDays = 7) {
  const averages = factorAverages(logs, windowDays, endKey);
  const out = {};
  let covered = 0;

  for (const domain of DOMAINS) {
    if (!domain.factors) {
      const motion = motionDomain(sessions);
      out[domain.id] = motion;
      if (motion.value !== null) covered += domain.weight;
      continue;
    }
    let numerator = 0;
    let denominator = 0;
    let totalWeight = 0;
    let missing = 0;
    for (const [factorId, weight] of Object.entries(domain.factors)) {
      totalWeight += weight;
      const value = averages[factorId] ? averages[factorId].value : null;
      if (value === null) {
        missing += 1;
        continue;
      }
      numerator += value * weight;
      denominator += weight;
    }
    const value = denominator > 0 ? round(numerator / denominator) : null;
    if (value !== null) covered += domain.weight;
    out[domain.id] = {
      value,
      coverage: totalWeight > 0 ? denominator / totalWeight : 0,
      missing,
      factors: averages
    };
  }

  let weighted = 0;
  let weightSum = 0;
  for (const domain of DOMAINS) {
    const value = out[domain.id].value;
    if (value === null) continue;
    weighted += value * domain.weight;
    weightSum += domain.weight;
  }

  return {
    domains: out,
    factors: averages,
    index: weightSum > 0 ? round(weighted / weightSum) : null,
    coverage: covered,
    weightCovered: weightSum,
    partial: covered < 0.8
  };
}

export function emptySummary() {
  return { index: null, coverage: 0, weightCovered: 0, partial: true, domains: {}, factors: {} };
}

export function summarize(doc, endKey) {
  if (!doc) return emptySummary();
  const today = endKey || dayKey(Date.now());
  const logs = Object.keys(doc.logs || {})
    .filter((k) => k >= shiftDays(today, -30) && k <= today)
    .sort()
    .map((k) => Object.assign({ date: k }, doc.logs[k]));
  return computeDomains(logs, doc.sessions || [], today, 7);
}
