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
    lens: "user",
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
    lens: "user",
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
    lens: "environment",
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
    lens: "environment",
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
    lens: "user",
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
    lens: "environment",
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
export function torchAdvice(mean, presetId, lens = "environment") {
  const preset = presetFor(presetId) || { flash: "discouraged" };

  /* Front cameras have no torch, and where a screen-flash exists it cannot light
   * a 10 cm target without destroying the colour the frame exists to record. */
  if (lens === "user") return { action: "off", reason: "front_no_torch" };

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


/* ----------------------------------------------------------------- lenses */

export const LENSES = ["user", "environment"];

export function lensFor(presetId) {
  const preset = presetFor(presetId);
  return preset && preset.lens === "user" ? "user" : "environment";
}

export function otherLens(lens) {
  return lens === "user" ? "environment" : "user";
}

/* facingMode is a soft hint. Requesting it as `exact` throws
 * OverconstrainedError on tablets that expose a single camera, so the caller
 * retries without it — see mapCameraError().retryPlain. */
export function videoConstraints(lens) {
  return {
    facingMode: lens === "user" ? "user" : "environment",
    width: { ideal: 1280 },
    height: { ideal: 960 }
  };
}

/* A mirrored preview matches how a person expects to see their own face when
 * checking their eyes. The stored frame is never mirrored, so text and the
 * side of a lesion stay truthful in the record a clinician reads. */
export function mirrorPreview(lens) {
  return lens === "user";
}

/* Every getUserMedia failure maps to a named state, so the screen can say what
 * to do instead of "something went wrong". */
export const CAMERA_ERRORS = {
  NotAllowedError: { code: "denied", messageKey: "cam_denied", canFallback: true, retryPlain: false },
  PermissionDeniedError: { code: "denied", messageKey: "cam_denied", canFallback: true, retryPlain: false },
  SecurityError: { code: "insecure", messageKey: "cam_insecure", canFallback: true, retryPlain: false },
  NotFoundError: { code: "missing", messageKey: "cam_missing", canFallback: true, retryPlain: false },
  DevicesNotFoundError: { code: "missing", messageKey: "cam_missing", canFallback: true, retryPlain: false },
  NotReadableError: { code: "busy", messageKey: "cam_busy", canFallback: true, retryPlain: false },
  TrackStartError: { code: "busy", messageKey: "cam_busy", canFallback: true, retryPlain: false },
  OverconstrainedError: { code: "unsupported", messageKey: "cam_unsupported", canFallback: true, retryPlain: true },
  ConstraintNotSatisfiedError: { code: "unsupported", messageKey: "cam_unsupported", canFallback: true, retryPlain: true },
  AbortError: { code: "failed", messageKey: "cam_failed", canFallback: true, retryPlain: false },
  NotSupportedError: { code: "unsupported", messageKey: "cam_unsupported", canFallback: true, retryPlain: false }
};

export function mapCameraError(error) {
  const name = (error && error.name) || "";
  const known = CAMERA_ERRORS[name];
  if (known) return { name: name, code: known.code, messageKey: known.messageKey, canFallback: known.canFallback, retryPlain: known.retryPlain };
  return { name: name, code: "failed", messageKey: "cam_failed", canFallback: true, retryPlain: false };
}

export const DISCLAIMER_KEY = "cap_disclaimer";
