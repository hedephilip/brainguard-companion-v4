/* BrainGuard Companion — insight rules.
 *
 * Each rule is a documented threshold over the user's own data. Every card
 * carries: why it fired, how many days stand behind it, a confidence level, and
 * a provenance object naming the rule version and the guideline shorthand.
 *
 * The provenance deliberately ships `verified: false` with null guideline fields.
 * The shorthand citations have not been checked against primary sources by
 * anyone, and an empty slot is honest where an invented citation is not.
 * Anything that makes a clinical claim must gate on provenanceVerified().
 */

import { mean, median } from "./scoring.js";
import { shiftDays } from "../core/storage.js";

export const RULESET = {
  id: "brainguard-rules",
  version: "2026.12.07",
  effective: "2026-12-07"
};

export const PROVENANCE = {
  bp_crisis: { basis: "INTERSTROKE 2016", threshold: "SBP >= 180 or DBP >= 120" },
  bp_high: { basis: "INTERSTROKE 2016; AHA LE8 2022", threshold: "SBP >= 140 or DBP >= 90" },
  sleep_short: { basis: "Sabia 2021; AHA LE8 2022", threshold: "7-day mean sleep < 6.5 h" },
  move_low: { basis: "WHO 2020; AHA LE8 2022", threshold: "7-day active minutes < 150" },
  pattern_sleep_move: {
    basis: "Sabia 2021; WHO 2020",
    threshold: ">= 2 weeks with mean sleep < 6.5 h and move < 150 min"
  },
  stress_high: { basis: "AHA LE8 2022", threshold: "7-day mean stress >= 7/10" },
  mood_low: { basis: "Lancet 2024", threshold: ">= 5 of last 7 days with mood <= 2/5" },
  connect_low: { basis: "Livingston 2024", threshold: ">= 4 of last 7 days rare/never" },
  smoke_daily: { basis: "WHO 2019", threshold: "latest smoke = daily" },
  alcohol_high: { basis: "WHO 2019", threshold: "latest alcohol = high" },
  hear_trouble: { basis: "Livingston 2024", threshold: "latest hear = yes" },
  vision_trouble: { basis: "Lancet 2024", threshold: "latest vision = yes" },
  sensor_change: {
    basis: "FINGER 2015",
    threshold: "|z| >= 2.0 now and >= 1.5 prior, same sign, >= 4 sessions"
  },
  steady: { basis: "AHA LE8 2022", threshold: "no card fired and >= 3 days logged" }
};

export const SEV_ORDER = { good: 0, info: 1, watch: 2, act: 3, urgent: 4 };

export function provenanceFor(id) {
  const record = PROVENANCE[id] || {};
  return {
    ruleset: RULESET.id,
    rulesetVersion: RULESET.version,
    rulesetEffective: RULESET.effective,
    basis: record.basis || null,
    guideline: record.guideline || null,
    guidelineVersion: record.guidelineVersion || null,
    grade: record.grade || null,
    threshold: record.threshold || null,
    verified: Boolean(record.guideline && record.guidelineVersion && record.grade)
  };
}

export function provenanceVerified(list) {
  const items = list || [];
  if (!items.length) return false;
  return items.every((item) => item.prov && item.prov.verified === true);
}

/* ---------------------------------------------------------------- helpers */

const present = (v) => v !== null && v !== undefined && v !== "";

function averageOf(entries, field) {
  const values = entries
    .map((e) => e[field])
    .filter(present)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  return values.length ? mean(values) : null;
}

function totalOf(entries, field) {
  const values = entries
    .map((e) => e[field])
    .filter(present)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  return values.length ? values.reduce((a, b) => a + b, 0) : null;
}

function latest(entries, field) {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (present(entries[i][field])) return { value: entries[i][field], date: entries[i].date };
  }
  return null;
}

function confidenceFor(days) {
  if (days >= 14) return "high";
  if (days >= 7) return "mid";
  return "low";
}

function weekKeyOf(dateString) {
  const d = new Date(dateString + "T00:00:00");
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function metricSeriesOf(sessions, id) {
  return sessions
    .map((s) => (s.metrics ? s.metrics[id] : null))
    .filter((v) => typeof v === "number" && Number.isFinite(v));
}

function zOf(baseValues, value) {
  if (!baseValues || baseValues.length < 2) return null;
  const med = median(baseValues);
  const mad = Math.max(
    median(baseValues.map((v) => Math.abs(v - med))),
    Math.abs(med) * 0.04,
    0.0001
  );
  return (0.6745 * (value - med)) / mad;
}

const METRIC_DIRECTIONS = {
  tapRate: 1,
  tapCv: -1,
  speechRate: 1,
  f0Sd: -1,
  pauseRatio: -1,
  swayRms: -1,
  rtMedian: -1,
  rtCv: -1
};

function metricFamily(id) {
  if (id === "tapRate" || id === "tapCv") return "tap";
  if (id === "speechRate" || id === "f0Sd" || id === "pauseRatio") return "speech";
  if (id === "swayRms") return "sway";
  return "reaction";
}

/* ------------------------------------------------------------------ rules */

export function insights(context) {
  const logs = (context.logs || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const sessions = context.sessions || [];
  const today = context.today || (logs.length ? logs[logs.length - 1].date : null);
  const days = logs.length;
  const recent = logs.slice(-7);
  const out = [];

  /* Blood pressure first: it is the highest-yield number in the model. */
  const bp = latest(logs, "bpSys");
  if (bp) {
    const row = logs.filter((l) => l.date === bp.date)[0] || {};
    const sys = Number(bp.value);
    const dia = Number(row.bpDia || 0);
    if (sys >= 180 || dia >= 120) {
      // AHA separates the two pathways: >180/120 with symptoms is an ambulance,
      // without symptoms it is severe hypertension needing prompt review.
      const symptomatic = row.bpSymptoms === "yes";
      out.push({
        id: "bp_crisis",
        sev: "urgent",
        bodyKey: symptomatic ? "in_bp_b" : "in_bp_b_calm",
        vars: { v: `${sys}/${dia}` },
        drivers: [{ key: "bp", dir: -1 }],
        n: recent.length,
        confidence: "high",
        evidence: ["INTERSTROKE 2016"]
      });
    } else if (sys >= 140 || dia >= 90) {
      out.push({
        id: "bp_high",
        sev: "act",
        domain: "heart",
        titleKey: "in_bp_high_t",
        bodyKey: "in_bp_high_b",
        vars: { v: `${sys}/${dia}` },
        drivers: [
          { key: "bp", dir: -1 },
          { key: "diet", dir: -1 }
        ],
        n: recent.length,
        confidence: confidenceFor(days),
        evidence: ["INTERSTROKE 2016", "AHA LE8 2022"]
      });
    }
  }

  const sleepMean = averageOf(recent, "sleepH");
  if (sleepMean !== null && sleepMean < 6.5) {
    out.push({
      id: "sleep_short",
      sev: sleepMean < 5.5 ? "act" : "watch",
      domain: "sleep",
      titleKey: "in_sleep_t",
      bodyKey: "in_sleep_b",
      vars: { h: sleepMean.toFixed(1) },
      drivers: [
        { key: "sleep", dir: -1 },
        { key: "stress", dir: -1 }
      ],
      n: recent.length,
      confidence: confidenceFor(days),
      evidence: ["Sabia 2021", "AHA LE8 2022"]
    });
  }

  const moveTotal = totalOf(recent, "moveMin");
  const moveDays = recent.filter((l) => present(l.moveMin)).length;
  if (moveTotal !== null && moveDays >= 3 && moveTotal < 150) {
    out.push({
      id: "move_low",
      sev: moveTotal < 60 ? "act" : "watch",
      domain: "heart",
      titleKey: "in_move_t",
      bodyKey: "in_move_b",
      vars: { m: Math.round(moveTotal) },
      drivers: [{ key: "move", dir: -1 }],
      n: moveDays,
      confidence: confidenceFor(days),
      evidence: ["WHO 2020", "AHA LE8 2022"]
    });
  }

  /* Cross-factor synthesis: only when two risks travel together across weeks,
   * not on a single bad day. */
  if (days >= 14) {
    const weeks = {};
    for (const log of logs) {
      const key = weekKeyOf(log.date);
      weeks[key] = weeks[key] || { sleep: [], move: 0, n: 0 };
      if (present(log.sleepH)) weeks[key].sleep.push(Number(log.sleepH));
      if (present(log.moveMin)) weeks[key].move += Number(log.moveMin) || 0;
      weeks[key].n += 1;
    }
    let together = 0;
    for (const week of Object.values(weeks)) {
      if (week.n < 5) continue;
      const weekSleep = mean(week.sleep);
      if (weekSleep !== null && weekSleep < 6.5 && week.move < 150) together += 1;
    }
    if (together >= 2 && sleepMean !== null) {
      out.push({
        id: "pattern_sleep_move",
        sev: "watch",
        domain: "sleep",
        titleKey: "in_pattern_t",
        bodyKey: "in_pattern_b",
        vars: { n: together },
        drivers: [
          { key: "sleep", dir: -1 },
          { key: "move", dir: -1 }
        ],
        n: days,
        confidence: confidenceFor(days),
        evidence: ["Sabia 2021", "WHO 2020"]
      });
    }
  }

  const stressMean = averageOf(recent, "stress");
  if (stressMean !== null && stressMean >= 7) {
    out.push({
      id: "stress_high",
      sev: "watch",
      domain: "sleep",
      titleKey: "in_stress_t",
      bodyKey: "in_stress_b",
      vars: { v: stressMean.toFixed(1) },
      drivers: [
        { key: "stress", dir: -1 },
        { key: "sleep", dir: -1 }
      ],
      n: recent.length,
      confidence: confidenceFor(days),
      evidence: ["AHA LE8 2022"]
    });
  }

  const lowMoodDays = recent.filter((l) => present(l.mood) && Number(l.mood) <= 2).length;
  if (lowMoodDays >= 5) {
    out.push({
      id: "mood_low",
      sev: "act",
      domain: "mind",
      titleKey: "in_mood_t",
      bodyKey: "in_mood_b",
      vars: {},
      drivers: [{ key: "mood", dir: -1 }],
      n: recent.length,
      confidence: confidenceFor(days),
      evidence: ["Lancet 2024"]
    });
  }

  const rareDays = recent.filter((l) => l.connect === "rare" || l.connect === "never").length;
  if (rareDays >= 4) {
    out.push({
      id: "connect_low",
      sev: "watch",
      domain: "mind",
      titleKey: "in_connect_t",
      bodyKey: "in_connect_b",
      vars: {},
      drivers: [{ key: "connect", dir: -1 }],
      n: recent.length,
      confidence: confidenceFor(days),
      evidence: ["Livingston 2024"]
    });
  }

  const smoke = latest(logs, "smoke");
  if (smoke && smoke.value === "daily") {
    out.push({
      id: "smoke_daily",
      sev: "act",
      domain: "heart",
      titleKey: "in_smoke_t",
      bodyKey: "in_smoke_b",
      vars: {},
      drivers: [{ key: "smoke", dir: -1 }],
      n: days,
      confidence: "high",
      evidence: ["WHO 2019"]
    });
  }

  const alcohol = latest(logs, "alcohol");
  if (alcohol && alcohol.value === "high") {
    out.push({
      id: "alcohol_high",
      sev: "watch",
      domain: "heart",
      titleKey: "in_alcohol_t",
      bodyKey: "in_alcohol_b",
      vars: {},
      drivers: [{ key: "alcohol", dir: -1 }],
      n: days,
      confidence: "mid",
      evidence: ["WHO 2019"]
    });
  }

  const hearing = latest(logs, "hear");
  if (hearing && hearing.value === "yes") {
    out.push({
      id: "hear_trouble",
      sev: "watch",
      domain: "senses",
      titleKey: "in_hear_t",
      bodyKey: "in_hear_b",
      vars: {},
      drivers: [{ key: "hear", dir: -1 }],
      n: days,
      confidence: "mid",
      evidence: ["Livingston 2024"]
    });
  }

  const vision = latest(logs, "vision");
  if (vision && vision.value === "yes") {
    out.push({
      id: "vision_trouble",
      sev: "watch",
      domain: "senses",
      titleKey: "in_vision_t",
      bodyKey: "in_vision_b",
      vars: {},
      drivers: [{ key: "vision", dir: -1 }],
      n: days,
      confidence: "mid",
      evidence: ["Lancet 2024"]
    });
  }

  /* Measured change: two consecutive sessions moving the same way.
   * One card for the whole battery — five cards would read as five diseases. */
  if (sessions.length >= 4) {
    const changed = [];
    const families = new Map();
    for (const [id, direction] of Object.entries(METRIC_DIRECTIONS)) {
      const series = metricSeriesOf(sessions, id);
      if (series.length < 4) continue;
      const last = series[series.length - 1];
      const prev = series[series.length - 2];
      const zLast = zOf(series.slice(0, -1), last);
      const zPrev = zOf(series.slice(0, -2), prev);
      if (zLast === null || zPrev === null) continue;
      if (Math.abs(zLast) >= 2 && Math.abs(zPrev) >= 1.5 && Math.sign(zLast) === Math.sign(zPrev)) {
        const family = metricFamily(id);
        // Keep the largest |z| per measurement family.
        const existing = families.get(family);
        if (!existing || Math.abs(zLast) > Math.abs(existing.z)) {
          families.set(family, { id, z: zLast, dir: zLast > 0 ? direction : -direction });
        }
      }
    }
    for (const entry of families.values()) changed.push(entry);
    if (changed.length) {
      changed.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
      out.push({
        id: "sensor_change",
        sev: changed.length >= 3 ? "act" : "watch",
        domain: "motion",
        titleKey: "in_sensor_t",
        bodyKey: "in_sensor_b",
        vars: { d: Math.min(4, Math.abs(changed[0].z)).toFixed(1) },
        drivers: changed.slice(0, 4).map((c) => ({ key: metricFamily(c.id), dir: c.dir })),
        n: sessions.length,
        confidence: "low",
        evidence: ["FINGER 2015"]
      });
    }
  }

  if (!out.length && days >= 3) {
    out.push({
      id: "steady",
      sev: "good",
      domain: "mind",
      titleKey: "in_good_t",
      bodyKey: "in_good_b",
      vars: {},
      drivers: [],
      n: days,
      confidence: confidenceFor(days),
      evidence: ["AHA LE8 2022"]
    });
  }

  out.sort((a, b) => SEV_ORDER[b.sev] - SEV_ORDER[a.sev]);
  for (const item of out) item.prov = provenanceFor(item.id);
  return out;
}

export function referral(list) {
  const top = (list || [])[0];
  if (!top) return { level: "none", insight: null };
  if (top.sev === "urgent") return { level: "now", insight: top };
  if (top.sev === "act") return { level: "soon", insight: top };
  if (top.sev === "watch") return { level: "watch", insight: top };
  return { level: "routine", insight: top };
}

/* "Since your last visit" — the returning-user view. Compares the snapshot
 * stored on the previous visit with the current one; never invents a baseline. */
export function diffSummary(previous, current) {
  if (!previous || !current) return null;
  const indexDelta =
    previous.index != null && current.index != null ? current.index - previous.index : null;

  const changed = [];
  for (const [id, value] of Object.entries(current.factors || {})) {
    const before = previous.factors ? previous.factors[id] : null;
    if (before == null || value == null) continue;
    const delta = value - before;
    if (Math.abs(delta) >= 5) changed.push({ id, from: before, to: value, delta });
  }
  changed.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const daysAgo = previous.ts ? Math.max(0, Math.round((Date.now() - previous.ts) / 86400000)) : null;
  return { indexDelta, changed, daysAgo };
}
