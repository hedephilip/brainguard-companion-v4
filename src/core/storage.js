/* BrainGuard Companion — local store.
 *
 * One JSON document. No network, no identifiers, no server. The document is the
 * only durable state; everything else in the app is derived from it.
 *
 * Two storage modes:
 *   plain     — the document sits under STORE_KEY as JSON
 *   encrypted — an envelope under ENVELOPE_KEY; the plaintext key is removed
 *
 * The store is created through a factory with an injectable backend and clock so
 * the whole persistence contract is testable in Node without a browser.
 */

import { encryptJSON, decryptJSON } from "./crypto.js";

export const SCHEMA_VERSION = 4;
export const STORE_KEY = "brainguard.v4";
export const ENVELOPE_KEY = "brainguard.v4.enc";
export const LEGACY_KEY = "bg.companion.v3";
export const DEFAULT_QUOTA = 5 * 1024 * 1024;

export const WARN_RATIO = 0.7;
export const CRITICAL_RATIO = 0.92;

/* ------------------------------------------------------------------ dates */

export function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

export function dayKey(date) {
  const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseDayKey(key) {
  const [y, m, d] = String(key).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function shiftDays(key, delta) {
  const d = parseDayKey(key);
  d.setDate(d.getDate() + delta);
  return dayKey(d);
}

export function daysBetween(a, b) {
  return Math.round((parseDayKey(b) - parseDayKey(a)) / 86400000);
}

export function weekStartKey(key) {
  const d = parseDayKey(key);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return dayKey(d);
}

/* ----------------------------------------------------------------- schema */

export function blankDoc(now = Date.now()) {
  return {
    v: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    profile: {
      lang: null,
      country: "MY",
      ageBand: "",
      sex: "",
      conditions: { bp: false, diabetes: false, af: false, priorStroke: false },
      onboarded: false,
      theme: "light",
      emergencyNumber: ""
    },
    consent: { mic: false, motion: false, reminders: false },
    settings: { reminderEnabled: false, reminderTime: "19:30" },
    logs: {},
    sessions: [],
    checks: [],
    plan: null,
    captures: [],
    sharing: { providers: [], grants: [], audit: [] },
    events: [],
    lastVisit: null
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function coerceLog(entry) {
  if (!isPlainObject(entry)) return null;
  const numeric = ["sleepH", "sleepQ", "stress", "mood", "moveMin", "bpSys", "bpDia", "mindDays"];
  const enumerated = {
    smoke: ["none", "occ", "daily"],
    alcohol: ["none", "low", "mid", "high"],
    connect: ["daily", "weekly", "rare", "never"],
    hear: ["no", "some", "yes"],
    vision: ["no", "some", "yes"],
    dietVeg: ["never", "once", "twice"],
    dietFried: ["never", "once", "twice"],
    dietSalt: ["never", "once", "twice"],
    bpSymptoms: ["no", "yes"]
  };
  const out = {};
  for (const key of numeric) {
    const raw = entry[key];
    if (raw === "" || raw === null || raw === undefined) continue;
    const n = Number(raw);
    if (Number.isFinite(n)) out[key] = n;
  }
  for (const [key, allowed] of Object.entries(enumerated)) {
    const raw = entry[key];
    if (typeof raw === "string" && allowed.includes(raw)) out[key] = raw;
  }
  if (typeof entry.moveType === "string") out.moveType = entry.moveType.slice(0, 40);
  return Object.keys(out).length ? out : null;
}

export function migrate(raw, now = Date.now()) {
  const base = blankDoc(now);
  if (!isPlainObject(raw)) return base;

  const legacy = raw.v === 3 || (!raw.v && raw.profile && raw.logs);
  if (legacy && raw.consent && "camera" in raw.consent) {
    // v3 collected camera consent for a face test that no longer exists.
    delete raw.consent.camera;
  }

  base.createdAt = Number(raw.createdAt) || now;

  /* Consent records, grants and the audit chain are health-adjacent data: they
   * are migrated explicitly so a schema default can never erase them. */
  /* Camera captures carry a JPEG, so they are migrated explicitly. */
  base.captures = Array.isArray(raw.captures)
    ? raw.captures
        .filter((entry) => entry && typeof entry === "object")
        .slice(-40)
        .map((entry) => ({
          ts: Number(entry.ts) || 0,
          region: typeof entry.region === "string" ? entry.region : "",
          signs: Array.isArray(entry.signs) ? entry.signs.slice() : [],
          level: ["routine", "urgent", "emergency"].includes(entry.level) ? entry.level : "routine",
          flash: Boolean(entry.flash),
          quality: Array.isArray(entry.quality) ? entry.quality.slice() : [],
          photo: typeof entry.photo === "string" ? entry.photo : null
        }))
    : [];

  if (isPlainObject(raw.sharing)) {
    base.sharing = {
      providers: Array.isArray(raw.sharing.providers) ? raw.sharing.providers : [],
      grants: Array.isArray(raw.sharing.grants) ? raw.sharing.grants : [],
      audit: Array.isArray(raw.sharing.audit) ? raw.sharing.audit : []
    };
  }
  base.updatedAt = Number(raw.updatedAt) || now;

  if (isPlainObject(raw.profile)) {
    const { lang, country, ageBand, sex, theme, emergencyNumber, onboarded } = raw.profile;
    if (typeof lang === "string") base.profile.lang = lang;
    if (typeof country === "string") base.profile.country = country;
    if (typeof ageBand === "string") base.profile.ageBand = ageBand;
    if (typeof sex === "string") base.profile.sex = sex;
    /* "system" was retired when light became the default; migrate it rather than
    leaving a value the settings screen cannot display as selected. */
    if (theme === "light" || theme === "dark") base.profile.theme = theme;
    else if (theme === "system") base.profile.theme = "light";
    if (typeof emergencyNumber === "string") base.profile.emergencyNumber = emergencyNumber;
    base.profile.onboarded = Boolean(onboarded);
    if (isPlainObject(raw.profile.conditions)) {
      base.profile.conditions = Object.assign({}, base.profile.conditions, raw.profile.conditions);
    }
  }

  if (isPlainObject(raw.consent)) {
    base.consent.mic = Boolean(raw.consent.mic);
    base.consent.motion = Boolean(raw.consent.motion);
    base.consent.reminders = Boolean(raw.consent.reminders);
  }

  if (isPlainObject(raw.settings)) {
    base.settings.reminderEnabled = Boolean(raw.settings.reminderEnabled);
    base.settings.reminderTime = /^\d{2}:\d{2}$/.test(raw.settings.reminderTime || "")
      ? raw.settings.reminderTime
      : base.settings.reminderTime;
    if (isPlainObject(raw.settings.a11y)) {
      const a11y = raw.settings.a11y;
      base.settings.a11y = {
        scale: [100, 115, 130, 150].includes(Number(a11y.scale)) ? Number(a11y.scale) : 100,
        contrast: a11y.contrast === "high" ? "high" : "standard",
        motion: a11y.motion === "reduced" ? "reduced" : "full",
        spacing: a11y.spacing === "spacious" ? "spacious" : "comfortable"
      };
    }
  }

  if (isPlainObject(raw.logs)) {
    for (const [key, entry] of Object.entries(raw.logs)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
      const clean = coerceLog(entry);
      if (clean) base.logs[key] = clean;
    }
  }

  if (Array.isArray(raw.sessions)) {
    base.sessions = raw.sessions
      .filter((s) => isPlainObject(s) && isPlainObject(s.metrics))
      .map((s, i) => ({
        id: typeof s.id === "string" ? s.id : `m${i}`,
        ts: Number(s.ts) || now,
        kind: s.kind === "single" ? "single" : "battery",
        metrics: Object.fromEntries(
          Object.entries(s.metrics).filter(([, v]) => Number.isFinite(Number(v)))
        ),
        quality: isPlainObject(s.quality) ? s.quality : { ok: true, level: "fair", notes: [] }
      }))
      .filter((s) => Object.keys(s.metrics).length > 0)
      .sort((a, b) => a.ts - b.ts);
  }

  if (Array.isArray(raw.checks)) {
    base.checks = raw.checks
      .filter((c) => isPlainObject(c) && typeof c.condition === "string")
      .map((c, i) => ({
        id: typeof c.id === "string" ? c.id : `c${i}`,
        ts: Number(c.ts) || now,
        condition: c.condition,
        level: ["emergency", "urgent", "routine"].includes(c.level) ? c.level : "routine",
        answers: isPlainObject(c.answers) ? c.answers : {},
        reasons: Array.isArray(c.reasons) ? c.reasons.filter((r) => typeof r === "string").slice(0, 12) : [],
        reviewed: Boolean(c.reviewed),
        note: typeof c.note === "string" ? c.note.slice(0, 500) : ""
      }))
      .sort((a, b) => a.ts - b.ts);
  }

  if (isPlainObject(raw.plan) && Array.isArray(raw.plan.items)) {
    base.plan = {
      weekStart: typeof raw.plan.weekStart === "string" ? raw.plan.weekStart : weekStartKey(dayKey(now)),
      items: raw.plan.items.filter(isPlainObject).map((it, i) => ({
        id: typeof it.id === "string" ? it.id : `i${i}`,
        factor: String(it.factor || "base"),
        key: String(it.key || ""),
        ev: String(it.ev || ""),
        done: Boolean(it.done)
      }))
    };
  }

  if (Array.isArray(raw.events)) {
    base.events = raw.events.filter(isPlainObject).slice(-400);
  }

  if (isPlainObject(raw.lastVisit) && Number.isFinite(Number(raw.lastVisit.ts))) {
    base.lastVisit = {
      ts: Number(raw.lastVisit.ts),
      index: Number.isFinite(Number(raw.lastVisit.index)) ? Number(raw.lastVisit.index) : null,
      coverage: Number.isFinite(Number(raw.lastVisit.coverage)) ? Number(raw.lastVisit.coverage) : null,
      factors: isPlainObject(raw.lastVisit.factors) ? raw.lastVisit.factors : {}
    };
  }

  base.v = SCHEMA_VERSION;
  return base;
}

export function validateImport(parsed) {
  const payload = parsed && parsed.data ? parsed.data : parsed;
  if (!isPlainObject(payload)) throw new Error("Not a BrainGuard backup");
  if (!isPlainObject(payload.logs) && !Array.isArray(payload.sessions)) {
    throw new Error("Not a BrainGuard backup");
  }
  if (payload.v && Number(payload.v) > SCHEMA_VERSION) {
    throw new Error("This backup comes from a newer version of the app");
  }
  return migrate(payload);
}

/* --------------------------------------------------------------- capacity */

export function estimateBytes(doc) {
  try {
    return new TextEncoder().encode(JSON.stringify(doc)).length;
  } catch {
    return 0;
  }
}

export function quotaStatus(bytes, limit = DEFAULT_QUOTA) {
  const safeLimit = limit > 0 ? limit : DEFAULT_QUOTA;
  const ratio = bytes / safeLimit;
  let level = "ok";
  if (ratio >= CRITICAL_RATIO) level = "critical";
  else if (ratio >= WARN_RATIO) level = "warn";
  return { bytes, limit: safeLimit, ratio: Math.min(1, ratio), level };
}

export function trimLogs(logs, beforeKey) {
  const kept = {};
  let removed = 0;
  for (const [key, entry] of Object.entries(logs || {})) {
    if (key < beforeKey) removed += 1;
    else kept[key] = entry;
  }
  return { logs: kept, removed };
}

/* ------------------------------------------------------------------ store */

export function createStore(options = {}) {
  const backend = options.backend || (typeof localStorage !== "undefined" ? localStorage : null);
  const now = options.now || (() => Date.now());
  const quotaLimit = options.quotaLimit || DEFAULT_QUOTA;

  if (!backend) throw new Error("No storage backend available");

  let cache = null;
  const state = { persistFailed: false };

  function readRaw(key) {
    try {
      return backend.getItem(key);
    } catch {
      return null;
    }
  }

  function writeRaw(key, value) {
    try {
      backend.setItem(key, value);
      state.persistFailed = false;
      return true;
    } catch {
      state.persistFailed = true;
      return false;
    }
  }

  function removeRaw(key) {
    try {
      backend.removeItem(key);
    } catch {
      /* nothing to do: the key is not there or the backend refuses writes */
    }
  }

  function get() {
    if (cache) return cache;
    const raw = readRaw(STORE_KEY);
    if (!raw) {
      cache = blankDoc(now());
      return cache;
    }
    try {
      cache = migrate(JSON.parse(raw), now());
    } catch {
      cache = blankDoc(now());
    }
    return cache;
  }

  function save() {
    if (!cache) return false;
    cache.updatedAt = now();
    return writeRaw(STORE_KEY, JSON.stringify(cache));
  }

  function update(mutator) {
    const doc = get();
    mutator(doc);
    save();
    return doc;
  }

  function logEvent(type, meta) {
    const doc = get();
    doc.events.push({ ts: now(), type, meta: meta || null });
    if (doc.events.length > 400) doc.events = doc.events.slice(-400);
  }

  function getLog(key) {
    return get().logs[key] || null;
  }

  function upsertLog(key, entry) {
    const doc = get();
    const clean = coerceLog(entry);
    if (!clean) return null;
    doc.logs[key] = Object.assign({}, doc.logs[key] || {}, clean);
    logEvent("log", { date: key });
    save();
    return doc.logs[key];
  }

  function deleteLog(key) {
    const doc = get();
    delete doc.logs[key];
    save();
  }

  function logsInRange(fromKey, toKey) {
    const doc = get();
    return Object.keys(doc.logs)
      .filter((key) => key >= fromKey && key <= toKey)
      .sort()
      .map((key) => Object.assign({ date: key }, doc.logs[key]));
  }

  function lastNDays(n, endKey) {
    const end = endKey || dayKey(now());
    return logsInRange(shiftDays(end, -(n - 1)), end);
  }

  function streak(endKey) {
    const doc = get();
    let key = endKey || dayKey(now());
    if (!doc.logs[key]) key = shiftDays(key, -1);
    let count = 0;
    while (doc.logs[key]) {
      count += 1;
      key = shiftDays(key, -1);
    }
    return count;
  }

  function addSession(session) {
    const doc = get();
    const record = Object.assign({}, session, {
      id: session.id || `s${now().toString(36)}${Math.floor(Math.random() * 1000)}`,
      ts: session.ts || now()
    });
    doc.sessions.push(record);
    doc.sessions.sort((a, b) => a.ts - b.ts);
    logEvent("session", { kind: record.kind });
    save();
    return record;
  }

  function sessions() {
    return get().sessions.slice().sort((a, b) => a.ts - b.ts);
  }

  function setProfile(patch) {
    const doc = get();
    doc.profile = Object.assign({}, doc.profile, patch || {});
    save();
    return doc.profile;
  }

  function setConsent(key, value) {
    const doc = get();
    doc.consent[key] = Boolean(value);
    logEvent("consent", { key, value: Boolean(value) });
    save();
  }

  function settings(patch) {
    const doc = get();
    doc.settings = Object.assign({}, doc.settings, patch || {});
    save();
    return doc.settings;
  }

  function plan() {
    return get().plan;
  }

  function setPlan(next) {
    get().plan = next;
    save();
    return next;
  }

  function rememberVisit(summary) {
    get().lastVisit = {
      ts: now(),
      index: summary.index == null ? null : Math.round(summary.index),
      coverage: summary.coverage == null ? null : Number(summary.coverage),
      factors: summary.factors || {}
    };
    save();
  }

  function exportString() {
    return JSON.stringify(
      {
        app: "BrainGuard Companion",
        version: SCHEMA_VERSION,
        exportedAt: new Date(now()).toISOString(),
        data: get()
      },
      null,
      2
    );
  }

  /* A fingerprint has to identify a stored record, so it may depend only on
   * stored content. exportString() stamps the current time, which made the same
   * record hash differently on every render and broke the tie between a printed
   * page and the record it came from. Keys are sorted so two equal records
   * cannot hash apart because of insertion order. */
  function fingerprintString() {
    const canonical = (value) => {
      if (Array.isArray(value)) return value.map(canonical);
      if (value && typeof value === "object") {
        return Object.keys(value)
          .sort()
          .reduce((acc, key) => {
            acc[key] = canonical(value[key]);
            return acc;
          }, {});
      }
      return value;
    };
    return JSON.stringify({ app: "BrainGuard Companion", version: SCHEMA_VERSION, data: canonical(get()) });
  }

  function importString(text) {
    const parsed = JSON.parse(text);
    cache = validateImport(parsed);
    save();
    return cache;
  }

  function wipe() {
    cache = blankDoc(now());
    removeRaw(STORE_KEY);
    removeRaw(ENVELOPE_KEY);
    return cache;
  }

  function stats() {
    const doc = get();
    const bytes = estimateBytes(doc);
    return Object.assign(quotaStatus(bytes, quotaLimit), {
      logs: Object.keys(doc.logs).length,
      sessions: doc.sessions.length,
      persistFailed: state.persistFailed
    });
  }

  function hasEnvelope() {
    return Boolean(readRaw(ENVELOPE_KEY));
  }

  function isLocked() {
    return !readRaw(STORE_KEY) && hasEnvelope();
  }

  async function lock(passphrase) {
    const doc = get();
    const envelope = await encryptJSON(doc, passphrase);
    if (!writeRaw(ENVELOPE_KEY, JSON.stringify(envelope))) return false;
    removeRaw(STORE_KEY);
    cache = null;
    return true;
  }

  async function unlock(passphrase) {
    const raw = readRaw(ENVELOPE_KEY);
    if (!raw) throw new Error("NOT_LOCKED");
    const envelope = JSON.parse(raw);
    const doc = await decryptJSON(envelope, passphrase);
    cache = migrate(doc, now());
    if (!writeRaw(STORE_KEY, JSON.stringify(cache))) return false;
    removeRaw(ENVELOPE_KEY);
    return true;
  }

  function trim(beforeKey) {
    const doc = get();
    const result = trimLogs(doc.logs, beforeKey);
    doc.logs = result.logs;
    save();
    return result.removed;
  }

  function addCheck(check) {
    const doc = get();
    const record = Object.assign(
      {
        id: `c${now().toString(36)}${Math.floor(Math.random() * 1000)}`,
        ts: now(),
        condition: "stroke",
        level: "routine",
        answers: {},
        reasons: [],
        reviewed: false,
        note: ""
      },
      check
    );
    doc.checks.push(record);
    doc.checks.sort((a, b) => a.ts - b.ts);
    logEvent("check", { condition: record.condition, level: record.level });
    save();
    return record;
  }

  function checks() {
    return get().checks.slice().sort((a, b) => a.ts - b.ts);
  }

  function updateCheck(id, patch) {
    const doc = get();
    doc.checks = doc.checks.map((c) => (c.id === id ? Object.assign({}, c, patch) : c));
    save();
    return doc.checks.find((c) => c.id === id) || null;
  }

  function deleteCheck(id) {
    const doc = get();
    doc.checks = doc.checks.filter((c) => c.id !== id);
    save();
  }

  return {
    get,
    save,
    update,
    logEvent,
    getLog,
    upsertLog,
    deleteLog,
    logsInRange,
    lastNDays,
    streak,
    addSession,
    sessions,
    setProfile,
    setConsent,
    settings,
    plan,
    setPlan,
    rememberVisit,
    exportString,
    fingerprintString,
    importString,
    wipe,
    stats,
    isLocked,
    hasEnvelope,
    lock,
    unlock,
    trim,
    addCheck,
    checks,
    updateCheck,
    deleteCheck
  };
}
