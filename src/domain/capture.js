/* BrainGuard Companion — camera capture, quality gating and sign routing.
 *
 * The camera is the primary input in this build, but a camera cannot diagnose.
 * What this module does is narrower and defensible:
 *
 *   1. Decide whether an image is good enough to look at. A failed frame yields
 *      a retake instruction and no clinical statement whatsoever.
 *   2. Decide when the flash should be offered, and when it must not be, because
 *      a close flash blows out exactly the specular detail these signs live in.
 *   3. Route a *sign* the user reports seeing to an action, while never letting a
 *      visual result reduce the urgency produced by symptoms.
 *
 * No trained classifier ships here. A model plugs into `analyseFrame()` when one
 * has been validated; until then the app records what the person photographed
 * and sends it to a clinician. That boundary is deliberate and is stated in the
 * interface.
 */

export const LEVEL_RANK = { routine: 0, urgent: 1, emergency: 2 };

/* Capture presets. `flash` encodes what the flash does to this target, not
 * whether the phone has one. */
export const PRESETS = [
  {
    id: "mouth",
    labelKey: "cap_t_mouth",
    hintKey: "cap_g_mouth",
    distanceCm: [15, 20],
    frames: 3,
    videoSeconds: 0,
    flash: "allowed",
    steps: ["cap_s_mouth_1", "cap_s_mouth_2", "cap_s_mouth_3"]
  },
  {
    id: "eyes",
    labelKey: "cap_t_eyes",
    hintKey: "cap_g_eyes",
    distanceCm: [10, 15],
    frames: 3,
    videoSeconds: 5,
    /* A flash reflects off the cornea and washes out conjunctival colour. */
    flash: "never",
    steps: ["cap_s_eyes_1", "cap_s_eyes_2", "cap_s_eyes_3"]
  },
  {
    id: "ears",
    labelKey: "cap_t_ears",
    hintKey: "cap_g_ears",
    distanceCm: [15, 20],
    frames: 2,
    videoSeconds: 0,
    flash: "allowed",
    steps: ["cap_s_ears_1", "cap_s_ears_2"]
  },
  {
    id: "skin",
    labelKey: "cap_t_skin",
    hintKey: "cap_g_skin",
    distanceCm: [20, 30],
    frames: 3,
    videoSeconds: 0,
    /* Flash shifts skin colour — the one thing a skin photo is for. */
    flash: "discouraged",
    steps: ["cap_s_skin_1", "cap_s_skin_2", "cap_s_skin_3"]
  },
  {
    id: "face",
    labelKey: "cap_t_face",
    hintKey: "cap_g_face",
    distanceCm: [40, 60],
    frames: 1,
    videoSeconds: 5,
    flash: "discouraged",
    steps: ["cap_s_face_1"]
  },
  {
    id: "gait",
    labelKey: "cap_t_gait",
    hintKey: "cap_g_gait",
    distanceCm: [200, 300],
    frames: 0,
    videoSeconds: 10,
    flash: "never",
    steps: ["cap_s_gait_1"]
  }
];

export function presetFor(id) {
  return PRESETS.find((p) => p.id === id) || null;
}

/* ------------------------------------------------------------ quality gate */

/* Thresholds are expressed on normalised 0..1 metrics so the same numbers work
 * on any camera. They are calibrated for "is this worth looking at", not for
 * clinical precision. */
export const QUALITY = {
  blurMin: 90,
  darkMax: 0.22,
  brightMax: 0.88,
  crushedMax: 0.35,
  blownMax: 0.12,
  castMax: 0.14
};

export function assessFrame(metrics = {}) {
  const codes = [];
  const { blur, mean, clippedDark, clippedBright, cast } = metrics;

  if (typeof blur === "number" && blur < QUALITY.blurMin) codes.push("blur");
  if (typeof mean === "number" && mean < QUALITY.darkMax) codes.push("dark");
  if (typeof mean === "number" && mean > QUALITY.brightMax) codes.push("bright");
  if (typeof clippedDark === "number" && clippedDark > QUALITY.crushedMax) codes.push("crushed");
  if (typeof clippedBright === "number" && clippedBright > QUALITY.blownMax) codes.push("blown");
  if (typeof cast === "number" && cast > QUALITY.castMax) codes.push("cast");

  return { ok: codes.length === 0, codes, hintKey: codes.length ? `cap_hint_${codes[0]}` : null };
}

/* --------------------------------------------------------------- the flash */

/* Offer the light when the scene is genuinely dark — but never for a target the
 * flash would ruin, and never silently: a flash-assisted frame is labelled so a
 * reviewer knows why the colour may look wrong. */
export function torchAdvice(mean, presetId) {
  const preset = presetFor(presetId) || { flash: "discouraged" };
  if (typeof mean !== "number") return { action: "off", reason: "unknown" };

  if (preset.flash === "never") return { action: "off", reason: "target_glare" };

  if (mean < 0.18) {
    return preset.flash === "allowed"
      ? { action: "on", reason: "very_dark" }
      : { action: "suggest", reason: "very_dark_risk" };
  }

  if (mean < 0.30) {
    return preset.flash === "allowed"
      ? { action: "suggest", reason: "dark" }
      : { action: "off", reason: "colour_sensitive" };
  }

  return { action: "off", reason: "adequate_light" };
}

/* ------------------------------------------------------------------- signs */

/* tier: A validated elsewhere, B research-stage, C capture only, D refused.
 * `interpretable: false` means the app will never name a finding itself. */
export const SIGNS = [
  { id: "facial_droop", region: "face", tier: "B", level: "emergency", interpretable: true },
  { id: "lip_cyanosis", region: "mouth", tier: "B", level: "emergency", interpretable: true },
  { id: "ear_swelling", region: "ears", tier: "B", level: "emergency", interpretable: true },
  { id: "conjunctival_pallor", region: "eyes", tier: "B", level: "urgent", interpretable: true },
  { id: "wound_spreading", region: "skin", tier: "B", level: "urgent", interpretable: true },
  { id: "jaundice", region: "skin", tier: "B", level: "urgent", interpretable: true },
  { id: "gait_unsteady", region: "gait", tier: "B", level: "routine", interpretable: true },
  { id: "scleral_icterus", region: "eyes", tier: "C", level: "urgent", interpretable: false },
  { id: "ear_discharge", region: "ears", tier: "C", level: "urgent", interpretable: false },
  { id: "mottling", region: "skin", tier: "C", level: "emergency", interpretable: false },
  { id: "ulcer_persistent", region: "mouth", tier: "C", level: "urgent", interpretable: false },
  { id: "pigmented_lesion", region: "skin", tier: "D", level: "urgent", interpretable: false }
];

export function signFor(id) {
  return SIGNS.find((s) => s.id === id) || null;
}

export function signsForRegion(region) {
  return SIGNS.filter((s) => s.region === region);
}

export function escalate(clinicalLevel, visualLevel) {
  const a = LEVEL_RANK[clinicalLevel] ?? 0;
  const b = LEVEL_RANK[visualLevel] ?? 0;
  return b > a ? visualLevel : clinicalLevel;
}

/* The single entry point a view may use. It cannot lower urgency: every branch
 * passes through escalate() with the clinical level as the floor. */
export function evaluateSign(id, seen, clinicalLevel = "routine") {
  const sign = signFor(id);
  if (!sign) return { ok: false, error: "sign_unknown" };

  if (sign.tier === "D") {
    return {
      ok: true,
      refused: true,
      interpretable: false,
      level: escalate(clinicalLevel, sign.level),
      messageKey: "cap_refused_d",
      actionKey: "act_same_day"
    };
  }

  if (!sign.interpretable) {
    return {
      ok: true,
      refused: false,
      interpretable: false,
      level: escalate(clinicalLevel, "routine"),
      messageKey: "cap_capture_only",
      actionKey: "act_same_day"
    };
  }

  if (seen) {
    return {
      ok: true,
      refused: false,
      interpretable: true,
      level: escalate(clinicalLevel, sign.level),
      messageKey: "cap_sign_seen",
      actionKey:
        sign.level === "emergency" ? "act_call_now" : sign.level === "urgent" ? "act_same_day" : "act_routine"
    };
  }

  /* Absence is never reassurance: the level stays exactly where the symptoms put
   * it, and the text says the sign was not assessed rather than cleared. */
  return {
    ok: true,
    refused: false,
    interpretable: true,
    level: escalate(clinicalLevel, "routine"),
    messageKey: "cap_not_assessed",
    actionKey: "act_routine"
  };
}

/* A model hook. Returns null while no validated model is bundled, and the view
 * must treat null as "record and route", never as "nothing found". */
export function analyseFrame() {
  return null;
}

export const DISCLAIMER_KEY = "cap_disclaimer";
