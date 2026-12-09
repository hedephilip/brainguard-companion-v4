import test from "node:test";
import assert from "node:assert/strict";

import {
  PRESETS,
  SIGNS,
  analyseFrame,
  assessFrame,
  escalate,
  evaluateSign,
  presetFor,
  signFor,
  signsForRegion,
  torchAdvice
} from "../src/domain/capture.js";

test("a clean frame passes the quality gate", () => {
  const result = assessFrame({ blur: 320, mean: 0.55, clippedDark: 0.02, clippedBright: 0.01, cast: 0.03 });
  assert.equal(result.ok, true);
  assert.deepEqual(result.codes, []);
  assert.equal(result.hintKey, null);
});

test("each defect is named so the user gets one instruction, not a score", () => {
  assert.deepEqual(assessFrame({ blur: 40 }).codes, ["blur"]);
  assert.deepEqual(assessFrame({ mean: 0.1 }).codes, ["dark"]);
  assert.deepEqual(assessFrame({ mean: 0.95 }).codes, ["bright"]);
  assert.deepEqual(assessFrame({ clippedDark: 0.5 }).codes, ["crushed"]);
  assert.deepEqual(assessFrame({ clippedBright: 0.3 }).codes, ["blown"]);
  assert.deepEqual(assessFrame({ cast: 0.4 }).codes, ["cast"]);

  const blurry = assessFrame({ blur: 10, mean: 0.1 });
  assert.equal(blurry.ok, false);
  assert.equal(blurry.hintKey, "cap_hint_blur", "the first defect drives the instruction");
});

test("missing metrics are not treated as a defect", () => {
  assert.equal(assessFrame({}).ok, true, "an unmeasured frame must not be failed silently");
  assert.equal(assessFrame().ok, true);
});

test("the flash is offered only where it helps", () => {
  // Dark mouth: the light should come on.
  assert.equal(torchAdvice(0.1, "mouth").action, "on");

  // Eyes: never — corneal reflection destroys the colour being read.
  assert.equal(torchAdvice(0.1, "eyes").action, "off");
  assert.equal(torchAdvice(0.1, "eyes").reason, "target_glare");

  // Skin: a flash shifts the colour the photo exists to record.
  assert.equal(torchAdvice(0.22, "skin").action, "off");

  // Bright scene: no need.
  assert.equal(torchAdvice(0.7, "mouth").action, "off");
  assert.equal(torchAdvice(0.7, "mouth").reason, "adequate_light");

  // Unmeasured: stay off rather than guess.
  assert.equal(torchAdvice(undefined, "mouth").action, "off");
  assert.equal(torchAdvice(undefined, "mouth").reason, "unknown");
});

test("every preset can be followed without guessing", () => {
  assert.ok(PRESETS.length >= 6);
  for (const preset of PRESETS) {
    // A video-only preset (gait) has no stills but still needs one instruction.\n    assert.equal(preset.steps.length, Math.max(1, preset.frames), `${preset.id} needs one instruction per capture`);\n    assert.ok(preset.frames > 0 || preset.videoSeconds > 0, `${preset.id} must capture something`);
    assert.ok(preset.distanceCm[0] < preset.distanceCm[1], `${preset.id} needs a distance range`);
    assert.ok(["allowed", "discouraged", "never"].includes(preset.flash));
  }
  assert.equal(presetFor("nonsense"), null);
  assert.equal(presetFor("mouth").id, "mouth");
});

test("levels only ever move up", () => {
  assert.equal(escalate("routine", "urgent"), "urgent");
  assert.equal(escalate("urgent", "emergency"), "emergency");
  assert.equal(escalate("emergency", "routine"), "emergency", "a visual result must never lower urgency");
  assert.equal(escalate("routine", "routine"), "routine");
});

test("a visible emergency sign escalates to emergency", () => {
  const result = evaluateSign("facial_droop", true, "routine");
  assert.equal(result.level, "emergency");
  assert.equal(result.actionKey, "act_call_now");
  assert.equal(result.interpretable, true);
});

test("absence is never reassurance", () => {
  const absent = evaluateSign("facial_droop", false, "urgent");
  assert.equal(absent.level, "urgent", "symptoms keep their urgency");
  assert.equal(absent.messageKey, "cap_not_assessed", "the sign is not assessed, not cleared");

  const emergencyCase = evaluateSign("jaundice", false, "emergency");
  assert.equal(emergencyCase.level, "emergency");
});

test("capture-only signs are recorded but never interpreted", () => {
  const result = evaluateSign("mottling", true, "routine");
  assert.equal(result.interpretable, false);
  assert.equal(result.messageKey, "cap_capture_only");
  assert.equal(result.level, "routine", "the app does not name a finding it cannot read");
});

test("a pigmented lesion is refused rather than graded", () => {
  const result = evaluateSign("pigmented_lesion", true, "routine");
  assert.equal(result.refused, true);
  assert.equal(result.interpretable, false);
  assert.equal(result.messageKey, "cap_refused_d");
  assert.equal(result.level, "urgent", "refusal still routes to a clinician");
});

test("an unknown sign is rejected without inventing a result", () => {
  const result = evaluateSign("not_a_sign", true, "routine");
  assert.equal(result.ok, false);
  assert.equal(result.error, "sign_unknown");
});

test("no model is bundled, and that absence is explicit", () => {
  assert.equal(analyseFrame(), null, "a null model must be treated as record-and-route, never as 'nothing found'");
});

test("the sign catalogue stays inside its safety boundaries", () => {
  for (const sign of SIGNS) {
    assert.ok(["A", "B", "C", "D"].includes(sign.tier), `${sign.id} needs a tier`);
    assert.ok(["routine", "urgent", "emergency"].includes(sign.level), `${sign.id} needs a level`);
    if (sign.tier === "C" || sign.tier === "D") {
      assert.equal(sign.interpretable, false, `${sign.id} must not be auto-interpreted`);
    }
  }
  assert.ok(signsForRegion("skin").length >= 3);
  assert.equal(signFor("nope"), null);
});
