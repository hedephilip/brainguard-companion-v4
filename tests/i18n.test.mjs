import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { STRINGS, t, hasKey, keyCount } from "../src/ui/i18n.js";

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (full.endsWith(".js")) out.push(full);
  }
  return out;
}

const sourceFiles = walk("src");
const allSource = sourceFiles.map((file) => readFileSync(file, "utf8")).join("\n");

test("every literal t() key used in the app is defined", () => {
  const used = new Set();
  const pattern = /\bt\(\s*"([A-Za-z0-9_]+)"/g;
  let match;
  while ((match = pattern.exec(allSource))) used.add(match[1]);

  const missing = [...used].filter((key) => !hasKey(key));
  assert.deepEqual(missing, [], `undefined keys: ${missing.join(", ")}`);
  assert.ok(used.size > 60, "the scan should find a realistic number of keys");
});

test("dynamically composed keys resolve", () => {
  const dynamic = [
    "level_emergency",
    "level_urgent",
    "level_routine",
    "d_heart",
    "d_sleep",
    "d_mind",
    "d_senses",
    "d_motion",
    "cond_stroke_t",
    "cond_cardiac_t",
    "cond_neonatal_t",
    "cond_diabetes_t"
  ];
  const missing = dynamic.filter((key) => !hasKey(key));
  assert.deepEqual(missing, [], `missing dynamic keys: ${missing.join(", ")}`);
});

test("every factor and metric has a label", () => {
  for (const key of [
    "f_sleep", "f_stress", "f_mood", "f_move", "f_bp", "f_smoke",
    "f_alcohol", "f_diet", "f_connect", "f_hear", "f_vision", "f_mind"
  ]) {
    assert.ok(hasKey(key), `missing factor label ${key}`);
  }
  for (const key of ["m_tap_rate", "m_tap_cv", "m_speech_rate", "m_f0", "m_pause", "m_sway", "m_rt", "m_rt_cv"]) {
    assert.ok(hasKey(key), `missing metric label ${key}`);
  }
});

test("every plan action referenced by the library exists", async () => {
  const { PLAN_LIBRARY } = await import("../src/domain/plan.js");
  const keys = new Set();
  for (const entries of Object.values(PLAN_LIBRARY)) {
    for (const entry of entries) keys.add(entry.key);
  }
  const missing = [...keys].filter((key) => !hasKey(key));
  assert.deepEqual(missing, [], `missing plan strings: ${missing.join(", ")}`);
});

test("every first-aid step and BE-FAST item exists", async () => {
  const { FIRST_AID, BEFAST } = await import("../src/domain/firstaid.js");
  const missing = [];
  for (const block of FIRST_AID) {
    if (!hasKey(block.titleKey)) missing.push(block.titleKey);
    for (const step of block.steps) if (!hasKey(step)) missing.push(step);
  }
  for (const item of BEFAST) if (!hasKey(item.key)) missing.push(item.key);
  assert.deepEqual(missing, []);
});

test("no interface string leaks a placeholder or an untranslated key", () => {
  for (const [key, value] of Object.entries(STRINGS)) {
    assert.equal(typeof value, "string", `${key} must be a string`);
    assert.ok(value.trim().length > 0, `${key} must not be empty`);
    if (key !== "app_name") {
      assert.ok(!/\bTODO\b|\bFIXME\b|Lorem ipsum/.test(value), `${key} contains a placeholder`);
    }
  }
});

test("interpolation replaces every occurrence", () => {
  assert.equal(t("t_coverage", { p: 72 }), "72% of the model covered");
  assert.equal(t("t_streak", { n: 4 }), "4 day streak");
  assert.equal(t("act_call_now").includes("emergency"), true);
});

test("an unknown key returns the key rather than undefined", () => {
  assert.equal(t("no_such_key"), "no_such_key");
  assert.equal(t("no_such_key", { a: 1 }), "no_such_key");
});

test("the dictionary is English only", () => {
  const nonEnglish = /[\u4e00-\u9fff\u0e00-\u0e7f\u0600-\u06ff]/;
  for (const [key, value] of Object.entries(STRINGS)) {
    assert.ok(!nonEnglish.test(value), `${key} contains non-English characters`);
  }
  assert.ok(keyCount() > 250, "a functional app needs a substantial dictionary");
});
