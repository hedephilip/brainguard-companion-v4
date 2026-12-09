/* BrainGuard Companion — picture-first triage flow.
 *
 * A tap-through path for people who will not read sentences. Every step is a
 * picture with a short label, at most MAX_TAPS taps to a result, and the result
 * is always an ACTION, never a condition.
 *
 * Two rules make this safe rather than merely simple:
 *
 *   1. Escalation short-circuits. The moment the accumulated answers already
 *      justify an emergency, the flow stops asking and shows the action. Nobody
 *      is asked to keep tapping through questions while time is being lost.
 *
 *   2. "Not sure" is never treated as "no". A red-flag question answered with
 *      uncertainty lifts a routine result to urgent, because the cost of an
 *      unnecessary review is small and the cost of false reassurance is not.
 *
 * The clinical rules themselves are not reimplemented here. This module only
 * collects answers and hands them to evaluate() from triage.js, so the
 * picture path and the text path can never disagree.
 */

import { evaluate } from "./triage.js";

export const MAX_TAPS = 8;

/* A photo is documentation, never a diagnosis. It is kept small because it is
 * stored in the same local record as everything else. */
export const MAX_PHOTO_CHARS = 220000;

export const CONDITIONS = [
  { id: "stroke", icon: "alert", labelKey: "pc_cond_stroke" },
  { id: "cardiac", icon: "heart", labelKey: "pc_cond_cardiac" },
  { id: "neonatal", icon: "people", labelKey: "pc_cond_neonatal" },
  { id: "diabetes", icon: "bp", labelKey: "pc_cond_diabetes" }
];

/* Each option carries the exact answer key the evaluator reads, so mapping
 * mistakes are visible in one place instead of scattered through the view. */
const QUESTIONS = {
  stroke: [
    {
      id: "face",
      labelKey: "pc_face",
      icon: "face",
      options: [
        { value: "even", icon: "ok", labelKey: "pc_face_even", answer: { face: false } },
        { value: "droop", icon: "face", labelKey: "pc_face_droop", answer: { face: true } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { face: false }, unsure: true }
      ]
    },
    {
      id: "arm",
      labelKey: "pc_arm",
      icon: "arm",
      options: [
        { value: "both", icon: "ok", labelKey: "pc_arm_both", answer: { arm: false } },
        { value: "weak", icon: "arm", labelKey: "pc_arm_weak", answer: { arm: true } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { arm: false }, unsure: true }
      ]
    },
    {
      id: "speech",
      labelKey: "pc_speech",
      icon: "speech",
      options: [
        { value: "clear", icon: "ok", labelKey: "pc_speech_clear", answer: { speech: false } },
        { value: "slurred", icon: "speech", labelKey: "pc_speech_slurred", answer: { speech: true } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { speech: false }, unsure: true }
      ]
    }
  ],

  cardiac: [
    {
      id: "chest",
      labelKey: "pc_chest",
      icon: "heart",
      options: [
        { value: "no", icon: "ok", labelKey: "pc_no", answer: { chest: false } },
        { value: "yes", icon: "heart", labelKey: "pc_chest_yes", answer: { chest: true } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { chest: false }, unsure: true }
      ]
    },
    {
      id: "breathless",
      labelKey: "pc_breathless",
      icon: "breath",
      options: [
        { value: "no", icon: "ok", labelKey: "pc_no", answer: { breathless: false } },
        { value: "yes", icon: "breath", labelKey: "pc_yes", answer: { breathless: true } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { breathless: false }, unsure: true }
      ]
    },
    {
      id: "sweat",
      labelKey: "pc_sweat",
      icon: "sweat",
      options: [
        { value: "no", icon: "ok", labelKey: "pc_no", answer: { sweat: false } },
        { value: "yes", icon: "sweat", labelKey: "pc_yes", answer: { sweat: true } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { sweat: false }, unsure: true }
      ]
    }
  ],

  neonatal: [
    {
      id: "ageDays",
      labelKey: "pc_age_days",
      icon: "people",
      options: [
        { value: "day1", icon: "baby", labelKey: "pc_age_day1", answer: { ageDays: 0 } },
        { value: "under28", icon: "baby", labelKey: "pc_age_under28", answer: { ageDays: 14 } },
        { value: "older", icon: "people", labelKey: "pc_age_older", answer: { ageDays: 60 } }
      ]
    },
    {
      id: "jaundice",
      labelKey: "pc_jaundice",
      icon: "skin",
      options: [
        { value: "no", icon: "ok", labelKey: "pc_no", answer: { jaundice: false } },
        { value: "yes", icon: "skin", labelKey: "pc_yes", answer: { jaundice: true } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { jaundice: false }, unsure: true }
      ]
    },
    {
      id: "feeding",
      labelKey: "pc_feeding",
      icon: "bottle",
      options: [
        { value: "ok", icon: "ok", labelKey: "pc_feeding_ok", answer: { feeding: "ok" } },
        { value: "poor", icon: "bottle", labelKey: "pc_feeding_poor", answer: { feeding: "poor" } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { feeding: "ok" }, unsure: true }
      ]
    },
    {
      id: "fever",
      labelKey: "pc_fever",
      icon: "temp",
      options: [
        { value: "no", icon: "ok", labelKey: "pc_no", answer: { fever: false } },
        { value: "yes", icon: "temp", labelKey: "pc_yes", answer: { fever: true } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { fever: false }, unsure: true }
      ]
    }
  ],

  diabetes: [
    {
      id: "sugar",
      labelKey: "pc_sugar",
      icon: "bp",
      options: [
        { value: "low", icon: "ok", labelKey: "pc_sugar_low", answer: { sugar: 10 } },
        { value: "mid", icon: "bp", labelKey: "pc_sugar_mid", answer: { sugar: 15 } },
        { value: "high", icon: "alert", labelKey: "pc_sugar_high", answer: { sugar: 22 } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { sugar: 0 }, unsure: true }
      ]
    },
    {
      id: "vomiting",
      labelKey: "pc_vomiting",
      icon: "stomach",
      options: [
        { value: "no", icon: "ok", labelKey: "pc_no", answer: { vomiting: false } },
        { value: "yes", icon: "stomach", labelKey: "pc_yes", answer: { vomiting: true } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { vomiting: false }, unsure: true }
      ]
    },
    {
      id: "thirst",
      labelKey: "pc_thirst",
      icon: "water",
      options: [
        { value: "no", icon: "ok", labelKey: "pc_no", answer: { thirst: false } },
        { value: "yes", icon: "water", labelKey: "pc_yes", answer: { thirst: true } },
        { value: "unsure", icon: "help", labelKey: "pc_unsure", answer: { thirst: false }, unsure: true }
      ]
    }
  ]
};

export function questionsFor(conditionId) {
  return (QUESTIONS[conditionId] || []).slice();
}

export function start() {
  return { step: 0, condition: null, answers: {}, unsure: false, taps: 0, asked: [] };
}

export function chooseCondition(state, conditionId) {
  if (!QUESTIONS[conditionId]) return state;
  return Object.assign({}, state, {
    condition: conditionId,
    step: 0,
    answers: {},
    unsure: false,
    taps: state.taps + 1,
    asked: []
  });
}

export function currentQuestion(state) {
  if (!state.condition) return null;
  const list = questionsFor(state.condition);
  return list[state.step] || null;
}

/* An emergency already established means stop asking. This is the single most
 * important behaviour in the flow. */
export function isEmergency(state) {
  if (!state.condition) return false;
  return evaluate(state.condition, state.answers).level === "emergency";
}

export function answer(state, questionId, value) {
  const question = currentQuestion(state);
  if (!question || question.id !== questionId) return state;

  const option = question.options.find((o) => o.value === value);
  if (!option) return state;

  const answers = Object.assign({}, state.answers, option.answer);
  const next = Object.assign({}, state, {
    answers,
    unsure: state.unsure || Boolean(option.unsure),
    taps: state.taps + 1,
    asked: state.asked.concat(questionId),
    step: state.step + 1
  });

  /* Stop the moment an emergency is established. */
  if (evaluate(next.condition, answers).level === "emergency") next.stopped = true;
  return next;
}

export function isFinished(state) {
  if (!state.condition) return false;
  return Boolean(state.stopped) || !currentQuestion(state);
}

/* "Not sure" never counts as reassurance: a routine outcome with any
 * uncertainty becomes urgent. Escalation is one-way here. */
export function conservativeLevel(level, unsure) {
  if (level === "emergency") return "emergency";
  if (unsure && level === "routine") return "urgent";
  return level;
}

export function summary(state) {
  if (!state.condition) return null;
  const raw = evaluate(state.condition, state.answers);
  const level = conservativeLevel(raw.level, state.unsure);
  return {
    condition: raw.condition,
    level,
    reasons: raw.reasons || [],
    actionKey:
      level === "emergency" ? "act_call_now" : level === "urgent" ? "act_same_day" : "act_routine",
    unsure: state.unsure,
    taps: state.taps,
    stoppedEarly: Boolean(state.stopped),
    answers: state.answers
  };
}

export function photoAcceptable(dataUrl) {
  return typeof dataUrl === "string" && dataUrl.startsWith("data:image/") && dataUrl.length <= MAX_PHOTO_CHARS;
}

/* Which camera message belongs on screen. Kept pure so the branch that a
 * browser with camera access can never exercise is still tested: the
 * unmapped cases are the ones that used to show a misleading "try again". */
export function cameraStatusKey({ permission, errorName } = {}) {
  if (permission === "denied") return "pc_camera_blocked";
  if (errorName === "NotAllowedError" || errorName === "SecurityError") return "pc_camera_blocked";
  if (errorName === "NotFoundError" || errorName === "NotSupportedError" || errorName === "OverconstrainedError") {
    return "pc_camera_unavailable";
  }
  return null;
}