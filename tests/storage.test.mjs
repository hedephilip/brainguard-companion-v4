import test from "node:test";
import assert from "node:assert/strict";

import {
  createStore,
  migrate,
  validateImport,
  quotaStatus,
  trimLogs,
  blankDoc,
  dayKey,
  shiftDays,
  daysBetween,
  weekStartKey,
  SCHEMA_VERSION,
  WARN_RATIO,
  CRITICAL_RATIO
} from "../src/core/storage.js";

function memoryBackend() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map
  };
}

function makeStore(now = 1765000000000) {
  return createStore({ backend: memoryBackend(), now: () => now, quotaLimit: 200000 });
}

test("date helpers survive month and year boundaries", () => {
  assert.equal(shiftDays("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftDays("2026-03-01", -1), "2026-02-28");
  assert.equal(daysBetween("2026-12-01", "2026-12-07"), 6);
  assert.equal(dayKey(new Date(2026, 11, 7)), "2026-12-07");
  assert.equal(weekStartKey("2026-12-07"), "2026-12-07", "a Monday is its own week start");
  assert.equal(weekStartKey("2026-12-09"), "2026-12-07");
});

test("a v3 document migrates without losing entries and drops camera consent", () => {
  const v3 = {
    v: 3,
    createdAt: 1,
    profile: { lang: "en", country: "MY", onboarded: true, conditions: { bp: true } },
    consent: { camera: true, mic: true, motion: false },
    logs: { "2026-12-01": { sleepH: 7, bpSys: 130, bpDia: 85, junk: "x" } },
    sessions: [{ id: "s1", ts: 10, metrics: { tapRate: 3.2 }, quality: { ok: true } }],
    events: [{ ts: 1, type: "log" }]
  };
  const doc = migrate(v3);
  assert.equal(doc.v, SCHEMA_VERSION);
  assert.equal(doc.logs["2026-12-01"].sleepH, 7);
  assert.equal(doc.logs["2026-12-01"].junk, undefined, "unknown fields are dropped");
  assert.equal(doc.consent.camera, undefined, "camera consent is no longer collected");
  assert.equal(doc.consent.mic, true);
  assert.equal(doc.sessions.length, 1);
  assert.deepEqual(doc.checks, []);
});

test("migrate rejects rubbish instead of throwing", () => {
  assert.equal(migrate(null).v, SCHEMA_VERSION);
  assert.equal(migrate("nonsense").v, SCHEMA_VERSION);
  assert.deepEqual(migrate({ logs: { bad: { sleepH: 7 } } }).logs, {}, "non-date keys are dropped");
});

test("validateImport refuses a foreign file and a newer schema", () => {
  assert.throws(() => validateImport({ foo: 1 }), /Not a BrainGuard backup/);
  assert.throws(() => validateImport({ logs: {}, v: 99 }), /newer version/);
  const ok = validateImport({ logs: { "2026-12-01": { sleepH: 7 } } });
  assert.equal(ok.logs["2026-12-01"].sleepH, 7);
});

test("quota status uses the documented thresholds", () => {
  assert.equal(quotaStatus(10, 100).level, "ok");
  assert.equal(quotaStatus(71, 100).level, "warn");
  assert.equal(quotaStatus(93, 100).level, "critical");
  assert.ok(WARN_RATIO < CRITICAL_RATIO);
  assert.equal(quotaStatus(10, 0).limit, 5 * 1024 * 1024, "a zero limit falls back to the default");
});

test("trimLogs removes only entries before the cutoff", () => {
  const result = trimLogs({ "2026-01-01": {}, "2026-12-01": {}, "2026-12-07": {} }, "2026-06-01");
  assert.equal(result.removed, 1);
  assert.deepEqual(Object.keys(result.logs), ["2026-12-01", "2026-12-07"]);
});

test("logs save, update and read back", () => {
  const store = makeStore();
  store.upsertLog("2026-12-07", { sleepH: 7 });
  store.upsertLog("2026-12-07", { stress: 4 });
  const entry = store.getLog("2026-12-07");
  assert.equal(entry.sleepH, 7, "a second save merges rather than replaces");
  assert.equal(entry.stress, 4);
});

test("an empty log is not written", () => {
  const store = makeStore();
  assert.equal(store.upsertLog("2026-12-07", {}), null);
  assert.deepEqual(store.lastNDays(7), []);
});

test("streak counts back from today and tolerates an open day", () => {
  const store = makeStore();
  const today = dayKey(1765000000000); // the store clock, not the wall clock
  store.upsertLog(today, { sleepH: 7 });
  store.upsertLog(shiftDays(today, -1), { sleepH: 7 });
  assert.equal(store.streak(), 2, "today plus yesterday");

  const store2 = makeStore();
  store2.upsertLog(shiftDays(dayKey(1765000000000), -1), { sleepH: 7 });
  assert.equal(store2.streak(), 1, "yesterday still counts while today is open");
});

test("checks are stored, updated and deleted", () => {
  const store = makeStore();
  const added = store.addCheck({ condition: "stroke", level: "emergency", reasons: [{ key: "r_face", vars: {} }] });
  assert.ok(added.id);
  assert.equal(store.checks().length, 1);
  store.updateCheck(added.id, { reviewed: true });
  assert.equal(store.checks()[0].reviewed, true);
  store.deleteCheck(added.id);
  assert.equal(store.checks().length, 0);
});

test("export and import round-trip the document", () => {
  const store = makeStore();
  store.upsertLog("2026-12-07", { sleepH: 7.5 });
  store.addCheck({ condition: "cardiac", level: "urgent" });
  const payload = store.exportString();

  const other = makeStore();
  other.importString(payload);
  assert.equal(other.getLog("2026-12-07").sleepH, 7.5);
  assert.equal(other.checks().length, 1);
});

test("wipe clears everything, including an encryption envelope", async () => {
  const store = makeStore();
  store.upsertLog("2026-12-07", { sleepH: 7 });
  await store.lock("a-long-enough-passphrase");
  assert.equal(store.isLocked(), true);
  store.wipe();
  assert.equal(store.stats().logs, 0);
  assert.equal(store.hasEnvelope(), false);
});

test("lock encrypts and removes the plaintext, unlock restores it", async () => {
  const store = makeStore();
  store.upsertLog("2026-12-07", { sleepH: 7 });
  const ok = await store.lock("a-long-enough-passphrase");
  assert.equal(ok, true);
  assert.equal(store.isLocked(), true);

  await assert.rejects(() => store.unlock("wrong-passphrase"), /WRONG_PASSPHRASE/);
  await store.unlock("a-long-enough-passphrase");
  assert.equal(store.isLocked(), false);
  assert.equal(store.getLog("2026-12-07").sleepH, 7);
});

test("a failing backend is reported rather than thrown", () => {
  const backend = memoryBackend();
  backend.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  const store = createStore({ backend, now: () => 1765000000000 });
  store.upsertLog("2026-12-07", { sleepH: 7 });
  assert.equal(store.stats().persistFailed, true);
});

test("blank document ships a stable shape", () => {
  const doc = blankDoc(1234);
  assert.equal(doc.v, SCHEMA_VERSION);
  assert.deepEqual(doc.consent, { mic: false, motion: false, reminders: false });
  assert.equal(doc.profile.country, "MY");
  assert.equal(doc.settings.reminderTime, "19:30");
});

test("the fingerprint is stable for unchanged data and moves when data changes", () => {
  const store = makeStore();
  store.update((doc) => {
    doc.logs["2026-12-01"] = { sleepH: 7, moveMin: 30 };
  });

  const first = store.fingerprintString();
  const second = store.fingerprintString();
  assert.equal(first, second, "the same record must hash the same on every render");

  // exportString() carries a timestamp; it must not be what the fingerprint hashes.
  assert.notEqual(first, store.exportString(), "the fingerprint must not be the timestamped export payload");

  store.update((doc) => {
    doc.logs["2026-12-01"].sleepH = 6;
  });
  assert.notEqual(store.fingerprintString(), first, "a changed record must hash differently");
});