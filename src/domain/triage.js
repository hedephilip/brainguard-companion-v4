/* BrainGuard Companion — escalation checks.
 *
 * This is deliberately NOT a diagnostic engine. It answers one question:
 * "does this presentation need emergency care now, today, or routine follow-up?"
 * Every output is a level plus the reasons that produced it, so a clinician can
 * audit the reasoning and disagree with it.
 *
 * Rules are intentionally conservative: when a red flag is present the check
 * escalates, because a false alarm costs an unnecessary trip and a missed
 * emergency costs far more. Nothing here estimates the probability of disease.
 */

export const LEVELS = ["routine", "urgent", "emergency"];

export const LEVEL_RANK = { routine: 0, urgent: 1, emergency: 2 };

export const CONDITIONS = [
  {
    id: "stroke",
    icon: "alert",
    titleKey: "cond_stroke_t",
    blurbKey: "cond_stroke_b",
    windowKey: "cond_stroke_w"
  },
  {
    id: "cardiac",
    icon: "heart",
    titleKey: "cond_cardiac_t",
    blurbKey: "cond_cardiac_b",
    windowKey: "cond_cardiac_w"
  },
  {
    id: "neonatal",
    icon: "people",
    titleKey: "cond_neonatal_t",
    blurbKey: "cond_neonatal_b",
    windowKey: "cond_neonatal_w"
  },
  {
    id: "diabetes",
    icon: "bp",
    titleKey: "cond_diabetes_t",
    blurbKey: "cond_diabetes_b",
    windowKey: "cond_diabetes_w"
  }
];

const yes = (v) => v === true || v === "yes" || v === "1";

function reason(key, vars) {
  return { key, vars: vars || {} };
}

/* ------------------------------------------------------------------ stroke */

export function evaluateStroke(answers = {}) {
  const reasons = [];
  const face = yes(answers.face);
  const arm = yes(answers.arm);
  const speech = yes(answers.speech);
  const fastCount = [face, arm, speech].filter(Boolean).length;
  const bp = Number(answers.bpSys);

  if (face) reasons.push(reason("r_face"));
  if (arm) reasons.push(reason("r_arm"));
  if (speech) reasons.push(reason("r_speech"));

  let level = "routine";
  if (fastCount >= 1) level = "emergency";
  if (!Number.isNaN(bp) && bp >= 180) {
    reasons.push(reason("r_bp_high", { v: bp }));
    // AHA: >180/120 with any neurological symptom needs an ambulance. Checking
    // facial droop alone missed arm and speech presentations.
    if (fastCount >= 1 || face) level = "emergency";
    else if (level === "routine") level = "urgent";
  }

  if (level === "emergency" && answers.timeKnown === "unknown") {
    reasons.push(reason("r_time_unknown"));
  }

  return {
    level,
    reasons,
    actionKey: level === "emergency" ? "act_call_now" : level === "urgent" ? "act_same_day" : "act_routine",
    condition: "stroke"
  };
}

/* ----------------------------------------------------------------- cardiac */

export function evaluateCardiac(answers = {}) {
  const reasons = [];
  const chest = yes(answers.chest);
  const radiate = yes(answers.radiate);
  const sweat = yes(answers.sweat);
  const breathless = yes(answers.breathless);
  const nausea = yes(answers.nausea);

  if (chest) reasons.push(reason("r_chest"));
  if (radiate) reasons.push(reason("r_radiate"));
  if (sweat) reasons.push(reason("r_sweat"));
  if (breathless) reasons.push(reason("r_breathless"));
  if (nausea) reasons.push(reason("r_nausea"));

  const features = [chest, radiate, sweat, breathless, nausea].filter(Boolean).length;
  let level = "routine";
  // AHA: call emergency services for chest discomfort lasting more than a few
  // minutes, or that goes away and returns. Chest pain alone is therefore an
  // emergency — waiting for a second feature under-triages the commonest
  // presentation of a heart attack.
  if (chest) level = "emergency";
  else if (features >= 2) level = "urgent";

  return {
    level,
    reasons,
    actionKey: level === "emergency" ? "act_call_now" : level === "urgent" ? "act_same_day" : "act_routine",
    condition: "cardiac"
  };
}

/* ---------------------------------------------------------------- neonatal */

export function evaluateNeonatal(answers = {}) {
  const reasons = [];
  const ageDays = Number(answers.ageDays);
  const jaundice = yes(answers.jaundice);
  const poorFeeding = answers.feeding === "poor";
  const drowsy = yes(answers.drowsy);
  const fever = yes(answers.fever);

  const knownAge = Number.isFinite(ageDays) && ageDays >= 0;

  if (jaundice) reasons.push(reason("r_jaundice"));
  if (poorFeeding) reasons.push(reason("r_feeding"));
  if (drowsy) reasons.push(reason("r_drowsy"));
  if (fever) reasons.push(reason("r_fever"));

  let level = "routine";

  if (jaundice && knownAge && ageDays <= 1) {
    level = "emergency";
    reasons.push(reason("r_first_day"));
  } else if (drowsy && jaundice) {
    level = "emergency";
  } else if (fever && knownAge && ageDays <= 28) {
    // NICE NG143: fever >= 38 C under 3 months needs urgent assessment.
    level = "emergency";
  } else if (fever && !knownAge) {
    // Without an age the baby may not be a newborn at all; ask for assessment
    // rather than manufacturing a newborn emergency from a blank field.
    level = "urgent";
    reasons.push(reason("r_fever_unknown_age"));
  } else if (jaundice && poorFeeding) {
    level = "urgent";
  } else if (jaundice) {
    level = "urgent";
  } else if (poorFeeding && knownAge && ageDays <= 28) {
    level = "urgent";
  }

  return {
    level,
    reasons,
    actionKey: level === "emergency" ? "act_call_now" : level === "urgent" ? "act_same_day" : "act_routine",
    condition: "neonatal"
  };
}

/* ---------------------------------------------------------------- diabetes */

export function evaluateDiabetes(answers = {}) {
  const reasons = [];
  const sugar = Number(answers.sugar);
  const thirst = yes(answers.thirst);
  const urination = yes(answers.urination);
  const weightLoss = yes(answers.weightLoss);
  const drowsy = yes(answers.drowsy);
  const vomiting = yes(answers.vomiting);

  if (thirst) reasons.push(reason("r_thirst"));
  if (urination) reasons.push(reason("r_urination"));
  if (weightLoss) reasons.push(reason("r_weight_loss"));
  if (drowsy) reasons.push(reason("r_drowsy"));
  if (vomiting) reasons.push(reason("r_vomiting"));

  const knownSugar = Number.isFinite(sugar) && sugar > 0;
  if (knownSugar && sugar >= 11.1) reasons.push(reason("r_sugar_high", { v: sugar }));

  const symptoms = [thirst, urination, weightLoss].filter(Boolean).length;
  let level = "routine";

  // ADA/EASD 2024: the DKA screening threshold is 250 mg/dL = 13.9 mmol/L.
  if (drowsy || vomiting || (knownSugar && sugar >= 13.9)) level = "emergency";
  else if (knownSugar && sugar >= 11.1) level = "urgent";
  else if (symptoms >= 2) level = "urgent";

  return {
    level,
    reasons,
    actionKey: level === "emergency" ? "act_call_now" : level === "urgent" ? "act_same_day" : "act_routine",
    condition: "diabetes"
  };
}

const EVALUATORS = {
  stroke: evaluateStroke,
  cardiac: evaluateCardiac,
  neonatal: evaluateNeonatal,
  diabetes: evaluateDiabetes
};

export function evaluate(conditionId, answers) {
  const evaluator = EVALUATORS[conditionId];
  if (!evaluator) throw new Error(`Unknown condition: ${conditionId}`);
  const result = evaluator(answers || {});
  return Object.assign({}, result, { condition: conditionId });
}

export function worstLevel(results) {
  return (results || []).reduce(
    (worst, r) => (LEVEL_RANK[r.level] > LEVEL_RANK[worst] ? r.level : worst),
    "routine"
  );
}

/* ---------------------------------------------------------- handover cards */

export function buildHandoverCard(doc) {
  const checks = (doc.checks || []).slice(-8).reverse();
  return {
    app: "BrainGuard Companion",
    kind: "handover",
    generatedAt: new Date().toISOString(),
    summary: {
      ageBand: doc.profile.ageBand || "",
      sex: doc.profile.sex || "",
      conditions: doc.profile.conditions || {}
    },
    checks: checks.map((c) => ({
      ts: c.ts,
      condition: c.condition,
      level: c.level,
      reasons: c.reasons,
      reviewed: c.reviewed
    }))
  };
}

export function parseHandoverCard(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("NOT_A_CARD");
  }
  if (!parsed || parsed.kind !== "handover" || !Array.isArray(parsed.checks)) {
    throw new Error("NOT_A_CARD");
  }
  return parsed;
}
