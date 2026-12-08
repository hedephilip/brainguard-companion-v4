import test from "node:test";
import assert from "node:assert/strict";

import {
  evaluate,
  evaluateStroke,
  evaluateCardiac,
  evaluateNeonatal,
  evaluateDiabetes,
  worstLevel,
  buildHandoverCard,
  parseHandoverCard,
  LEVEL_RANK
} from "../src/domain/triage.js";

test("any FAST sign is an emergency", () => {
  for (const field of ["face", "arm", "speech"]) {
    const result = evaluateStroke({ [field]: "yes" });
    assert.equal(result.level, "emergency", `${field} must escalate`);
    assert.equal(result.actionKey, "act_call_now");
  }
});

test("no FAST signs and no pressure reading is routine", () => {
  const result = evaluateStroke({});
  assert.equal(result.level, "routine");
  assert.equal(result.actionKey, "act_routine");
  assert.equal(result.reasons.length, 0);
});

test("a high systolic reading without FAST signs is urgent, not routine", () => {
  const result = evaluateStroke({ bpSys: 190, face: "no" });
  assert.equal(result.level, "urgent");
});

test("an unknown onset time is recorded as a reason", () => {
  const result = evaluateStroke({ face: "yes", timeKnown: "unknown" });
  assert.ok(result.reasons.some((r) => r.key === "r_time_unknown"));
});

test("chest pain with radiation or sweating is an emergency", () => {
  assert.equal(evaluateCardiac({ chest: "yes", radiate: "yes" }).level, "emergency");
  assert.equal(evaluateCardiac({ chest: "yes", sweat: "yes" }).level, "emergency");
});

test("chest pain alone is an emergency, per AHA warning-sign guidance", () => {
  assert.equal(evaluateCardiac({ chest: "yes" }).level, "emergency");
  assert.equal(evaluateCardiac({ chest: "yes", nausea: "yes" }).level, "emergency");
  assert.equal(evaluateCardiac({ breathless: "yes", nausea: "yes" }).level, "urgent");
  assert.equal(evaluateCardiac({}).level, "routine");
});

test("jaundice in the first day of life is always an emergency", () => {
  const result = evaluateNeonatal({ jaundice: "yes", ageDays: 0 });
  assert.equal(result.level, "emergency");
  assert.ok(result.reasons.some((r) => r.key === "r_first_day"));
});

test("jaundice with poor feeding is urgent; with drowsiness is emergency", () => {
  assert.equal(evaluateNeonatal({ jaundice: "yes", feeding: "poor", ageDays: 4 }).level, "urgent");
  assert.equal(evaluateNeonatal({ jaundice: "yes", drowsy: "yes", ageDays: 4 }).level, "emergency");
});

test("a newborn fever escalates regardless of jaundice", () => {
  assert.equal(evaluateNeonatal({ fever: "yes", ageDays: 10 }).level, "emergency");
});

test("fever without a stated age asks for assessment instead of assuming a newborn", () => {
  const result = evaluateNeonatal({ fever: "yes" });
  assert.equal(result.level, "urgent");
  assert.ok(result.reasons.some((r) => r.key === "r_fever_unknown_age"));
});

test("glucose thresholds drive the diabetes result", () => {
  assert.equal(evaluateDiabetes({ sugar: 12.5 }).level, "urgent");
  assert.equal(evaluateDiabetes({ sugar: 14 }).level, "emergency", "ADA/EASD DKA screen is 13.9");
  assert.equal(evaluateDiabetes({ sugar: 18 }).level, "emergency");
  assert.equal(evaluateDiabetes({ sugar: 6, thirst: "yes", urination: "yes" }).level, "urgent");
  assert.equal(evaluateDiabetes({}).level, "routine");
});

test("vomiting alone is an emergency because it can mean ketosis", () => {
  assert.equal(evaluateDiabetes({ vomiting: "yes" }).level, "emergency");
});

test("evaluate dispatches by condition and stamps the id", () => {
  assert.equal(evaluate("stroke", { face: "yes" }).condition, "stroke");
  assert.equal(evaluate("cardiac", {}).condition, "cardiac");
  assert.throws(() => evaluate("mystery", {}), /Unknown condition/);
});

test("worstLevel takes the most severe result", () => {
  assert.equal(worstLevel([{ level: "routine" }, { level: "emergency" }, { level: "urgent" }]), "emergency");
  assert.equal(worstLevel([]), "routine");
  assert.ok(LEVEL_RANK.emergency > LEVEL_RANK.urgent);
});

test("handover cards round-trip and reject anything else", () => {
  const doc = {
    profile: { ageBand: "55-64", sex: "female", conditions: { bp: true } },
    checks: [
      { ts: 1, condition: "stroke", level: "emergency", reasons: [{ key: "r_face", vars: {} }], reviewed: false },
      { ts: 2, condition: "diabetes", level: "urgent", reasons: [], reviewed: true }
    ]
  };
  const card = buildHandoverCard(doc);
  assert.equal(card.kind, "handover");
  assert.equal(card.checks.length, 2);
  assert.equal(card.checks[0].ts, 2, "most recent first");

  const parsed = parseHandoverCard(JSON.stringify(card));
  assert.equal(parsed.checks.length, 2);

  assert.throws(() => parseHandoverCard("not json"), /NOT_A_CARD/);
  assert.throws(() => parseHandoverCard(JSON.stringify({ kind: "other" })), /NOT_A_CARD/);
});
