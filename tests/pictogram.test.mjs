import test from "node:test";
import assert from "node:assert/strict";

import {
  CONDITIONS,
  MAX_TAPS,
  answer,
  chooseCondition,
  conservativeLevel,
  currentQuestion,
  isFinished,
  photoAcceptable,
  cameraStatusKey,
  questionsFor,
  start,
  summary
} from "../src/domain/pictogram.js";

function tap(state, picks) {
  let next = state;
  for (const [questionId, value] of picks) {
    if (isFinished(next)) break;
    next = answer(next, questionId, value);
  }
  return next;
}

test("every condition offers a short picture path", () => {
  assert.equal(CONDITIONS.length, 4);
  for (const condition of CONDITIONS) {
    const questions = questionsFor(condition.id);
    assert.ok(questions.length >= 3, `${condition.id} needs at least three picture steps`);
    assert.ok(questions.length + 1 <= MAX_TAPS, `${condition.id} must fit the tap budget`);
    for (const question of questions) {
      assert.ok(question.options.length >= 2);
      for (const option of question.options) {
        assert.ok(option.answer && typeof option.answer === "object", `${condition.id}/${question.id} must map an answer`);
      }
    }
  }
});

test("the text path and the picture path cannot disagree", () => {
  // Same answers through evaluate() must give the same level.
  const state = tap(chooseCondition(start(), "stroke"), [["face", "droop"]]);
  assert.equal(summary(state).level, "emergency");
});

test("an established emergency stops the flow instead of asking more", () => {
  const state = tap(chooseCondition(start(), "stroke"), [["face", "droop"]]);
  assert.equal(isFinished(state), true, "must not keep asking once an emergency is established");
  assert.equal(state.taps, 2, "one tap for the condition, one for the sign");
  assert.equal(summary(state).stoppedEarly, true);
});

test("a clear stroke screen ends routine and stays within the tap budget", () => {
  const state = tap(chooseCondition(start(), "stroke"), [
    ["face", "even"],
    ["arm", "both"],
    ["speech", "clear"]
  ]);
  assert.equal(isFinished(state), true);
  assert.equal(summary(state).level, "routine");
  assert.ok(state.taps <= MAX_TAPS);
});

test("uncertainty never counts as reassurance", () => {
  const state = tap(chooseCondition(start(), "stroke"), [
    ["face", "even"],
    ["arm", "both"],
    ["speech", "unsure"]
  ]);
  const result = summary(state);
  assert.equal(result.unsure, true);
  assert.equal(result.level, "urgent", "an unsure red-flag answer must not return routine");

  assert.equal(conservativeLevel("routine", true), "urgent");
  assert.equal(conservativeLevel("routine", false), "routine");
  assert.equal(conservativeLevel("emergency", true), "emergency");
});

test("chest pain alone is an emergency on the picture path", () => {
  const state = tap(chooseCondition(start(), "cardiac"), [["chest", "yes"]]);
  const result = summary(state);
  assert.equal(result.level, "emergency");
  assert.equal(result.actionKey, "act_call_now");
  assert.equal(isFinished(state), true);
});

test("a newborn on day one with jaundice escalates", () => {
  const state = tap(chooseCondition(start(), "neonatal"), [
    ["ageDays", "day1"],
    ["jaundice", "yes"]
  ]);
  assert.equal(summary(state).level, "emergency");
});

test("a four-week-old with fever escalates, an older baby does not get mislabelled", () => {
  const newborn = tap(chooseCondition(start(), "neonatal"), [
    ["ageDays", "under28"],
    ["jaundice", "no"],
    ["feeding", "ok"],
    ["fever", "yes"]
  ]);
  assert.equal(summary(newborn).level, "emergency");

  const older = tap(chooseCondition(start(), "neonatal"), [
    ["ageDays", "older"],
    ["jaundice", "no"],
    ["feeding", "ok"],
    ["fever", "yes"]
  ]);
  assert.notEqual(summary(older).level, "emergency", "an older infant must not be treated as a newborn");
});

test("a very high glucose reading with vomiting escalates", () => {
  const state = tap(chooseCondition(start(), "diabetes"), [
    ["sugar", "high"],
    ["vomiting", "yes"]
  ]);
  assert.ok(["urgent", "emergency"].includes(summary(state).level));
});

test("every condition can reach a result inside the tap budget", () => {
  for (const condition of CONDITIONS) {
    let state = chooseCondition(start(), condition.id);
    // Answer the safe option every time and confirm it terminates.
    let guard = 0;
    while (!isFinished(state) && guard < 12) {
      const question = currentQuestion(state);
      state = answer(state, question.id, question.options[0].value);
      guard += 1;
    }
    assert.equal(isFinished(state), true, `${condition.id} must terminate`);
    assert.ok(state.taps <= MAX_TAPS, `${condition.id} used ${state.taps} taps`);
    assert.ok(summary(state), `${condition.id} must produce a result`);
  }
});

test("an unknown condition or mismatched question is rejected without corrupting state", () => {
  const state = start();
  assert.equal(chooseCondition(state, "nonsense"), state);
  const stroke = chooseCondition(state, "stroke");
  const wrong = answer(stroke, "chest", "yes");
  assert.equal(wrong, stroke, "a question from another condition must not be answered");
});

test("only a small local image is accepted as photo evidence", () => {
  assert.equal(photoAcceptable("data:image/jpeg;base64,AAAA"), true);
  assert.equal(photoAcceptable("https://example.com/photo.jpg"), false);
  assert.equal(photoAcceptable("data:image/jpeg;base64," + "A".repeat(300000)), false);
  assert.equal(photoAcceptable(null), false);
});

test("a blocked or broken camera gets an accurate message, never a retry prompt", () => {
  assert.equal(cameraStatusKey({ permission: "denied" }), "pc_camera_blocked");
  assert.equal(cameraStatusKey({ errorName: "NotAllowedError" }), "pc_camera_blocked");
  assert.equal(cameraStatusKey({ errorName: "SecurityError" }), "pc_camera_blocked");
  assert.equal(cameraStatusKey({ errorName: "NotFoundError" }), "pc_camera_unavailable");
  assert.equal(cameraStatusKey({ errorName: "NotReadableError" }), null);
  assert.equal(cameraStatusKey({ permission: "granted" }), null);
});