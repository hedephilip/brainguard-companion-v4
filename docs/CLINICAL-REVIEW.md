# Clinical threshold review — December 2026

Scope: the four evaluators in `src/domain/triage.js`, the five procedures in
`src/domain/firstaid.js`, and the two blood-pressure rules in
`src/domain/insights.js`, checked against published guidance.

**Evidence status is stated per row.** AHA pages were fetched in full. AAP, ADA/EASD,
Red Cross and stroke.org statements were read as search-result excerpts, not full
text — marked `snippet`. Nothing here is a clinical validation: aligning a threshold
with a published number is not the same as validating a rule against an outcome, and
sign-off still needs a clinician.

## Findings

| # | Code | Current behaviour | Published guidance | Verdict |
|---|---|---|---|---|
| 1 | `triage.js:69` stroke | Any FAST sign → emergency | AHA/ASA: call emergency services for any stroke sign | **Match** |
| 2 | `triage.js:70` stroke BP | SBP ≥ 180 escalates only when facial droop is present | AHA: BP > 180/120 **with** any neuro symptom (weakness, speech, vision) → call 911 | **Divergent** — only one of four symptoms is wired in |
| 3 | `triage.js:100-108` cardiac | Chest pain alone → *urgent* (same day) | AHA: call 911 for chest discomfort lasting more than a few minutes, or that goes away and returns | **Divergent, under-triage** — the most serious finding |
| 4 | `triage.js:107` cardiac | Nausea alone with chest pain does not reach emergency | AHA lists nausea and cold sweat among warning signs | **Divergent** |
| 5 | `insights.js:163` BP crisis | ≥ 180/120 → severity `urgent`, no symptom branch | AHA: > 180/120 **with symptoms** = call 911; without symptoms = severe hypertension, contact a clinician promptly | **Divergent** — two different pathways collapsed into one |
| 6 | `triage.js:137` neonatal | Jaundice with `ageDays <= 1` → emergency | AAP 2022: jaundice in the first 24 h after birth is always pathologic and needs prompt measurement | **Match in direction, imprecise in unit** — whole days cannot express 24 h |
| 7 | `triage.js:120` neonatal | Any fever in the newborn path → emergency | NICE NG143: fever ≥ 38 °C under 3 months needs urgent assessment | **Stricter than guidance**, and fires even when age is blank |
| 8 | `triage.js:183` diabetes | Glucose ≥ 16 mmol/L → emergency | ADA/EASD 2024: DKA threshold is > 250 mg/dL = **13.9 mmol/L** | **Divergent** — 16 is above the screening threshold |
| 9 | `triage.js:184` diabetes | Glucose ≥ 11.1 → urgent | WHO/ADA diagnostic threshold for diabetes is ≥ 11.1 mmol/L with symptoms | **Match** |
| 10 | `firstaid.js` choking | 5 back blows + 5 abdominal thrusts | Red Cross: adult and child — 5 back blows, 5 abdominal thrusts. **Infant — 5 back blows, then 5 chest thrusts** | **Missing infant variant** — and the app already has a newborn module |
| 11 | `firstaid.js` seizure | > 5 min → call; nothing in the mouth; do not restrain | Status epilepticus is defined at ≥ 5 min | **Match** |
| 12 | `firstaid.js` stroke | Do not give aspirin | AHA / stroke.org: aspirin is not advised during stroke because not all strokes are clots | **Match** |
| 13 | `firstaid.js` cardiac | Aspirin only as advised by the dispatcher | AHA supports chewed aspirin when advised; the dispatcher hedge covers dissection and bleeding | **Match** |
| 14 | `firstaid.js` fainting | Call if not awake within 1 minute | No numeric recovery window published in the sources checked; Red Cross anchors on unresponsiveness and abnormal breathing | **Unsupported** — number is invented |
| 15 | `firstaid.js` BEFAST | Balance, Eyes, Face, Arm, Speech, Time | BE-FAST is the published extension of FAST | **Match** |

## What has to change, in order

**P1 — chest pain under-triage (finding 3).** A person with 6 minutes of central chest
pressure and no radiation is currently told "contact a clinician today". The AHA tells
that person to call an ambulance. This is the one finding where the code could
plausibly cost someone time that matters.

**P2 — hyperglycaemia threshold (finding 8).** 16 → 13.9 mmol/L, matching the ADA/EASD
DKA screening value. Keep vomiting and drowsiness as independent escalators.

**P3 — blood-pressure crisis needs a symptom branch (findings 2 and 5).** Add one
question — chest pain, breathlessness, weakness, speech or vision change — and route
≥ 180/120 with any of them to emergency, without them to "contact your clinician
promptly". This applies to both the log-facing rule and the stroke path.

**P4 — infant choking (finding 10).** Add a second procedure: 5 back blows then 5 chest
thrusts, no abdominal thrusts. The app already ships newborn content, so an infant
choking is a realistic path.

**P5 — newborn age in hours (finding 6).** Either accept age in hours, or change the
copy from "first 24 hours" to "first day of life". The current wording claims a
precision the input cannot support.

**P6 — fever requires a known age (finding 7).** Fire only when age is present and
≤ 28 days, so a blank age cannot manufacture a newborn emergency.

**P7 — fainting copy (finding 14).** Replace the invented 60-second window with
"if they do not wake, or are not breathing normally, call emergency services".

## Sources

| Source | Used for | Read |
|---|---|---|
| [AHA — Warning Signs of a Heart Attack](https://www.heart.org/en/health-topics/heart-attack/warning-signs-of-a-heart-attack) | Findings 3, 4, 13 | Full page, reviewed 12 Dec 2024 |
| [AHA — When to call 911 for high blood pressure](https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings/when-to-call-911-for-high-blood-pressure) | Findings 2, 5 | Full page, reviewed 14 Aug 2025 |
| [AAP 2022 hyperbilirubinaemia guideline](https://publications.aap.org/pediatrics/article/150/3/e2022058859/188726/) | Finding 6 | Snippet |
| [ADA/EASD — Hyperglycaemic Crises in Adults, 2024](https://diabetesjournals.org/care/article/47/8/1257/156808/) | Finding 8 | Snippet |
| [Red Cross — Adult and child choking](https://www.redcross.org/take-a-class/resources/learn-first-aid/adult-child-choking) · [Infant choking](https://www.redcross.org/take-a-class/resources/learn-first-aid/infant-choking) | Finding 10 | Snippets |
| [stroke.org — Aspirin and stroke](https://www.stroke.org/en/life-after-stroke/preventing-another-stroke/aspirin-and-stroke) | Finding 12 | Snippet |

## Not checked in this review

- The twelve-factor scoring bands (sleep, diet, movement, senses) — these are
  heuristics with published anchors, not guideline thresholds, and were out of scope.
- The escalation rules' sensitivity or specificity. No such figures exist for this
  code, and no source could supply them.
- Emergency numbers by country; unchanged from the previous build.
- Neonatal bilirubin thresholds by age in hours (the AAP phototherapy curves). The app
  does not collect bilirubin, so it cannot implement them; it only triages.

---

## Applied in 4.0.1

All seven fixes below were implemented and covered by the test suite (105 tests, green).

| Finding | Change | Covered by |
|---|---|---|
| 3, 4 | Chest pain alone is now an emergency; nausea with chest pain reaches the same level | `triage.test.mjs` — "chest pain alone is an emergency" |
| 8 | DKA screen moved from 16 to **13.9 mmol/L** | `triage.test.mjs` — sugar 14 asserts emergency |
| 2 | Stroke path escalates at SBP >= 180 with **any** FAST sign, not facial droop alone | `triage.test.mjs` |
| 5 | Blood-pressure crisis branches on a new "symptoms with that reading" answer: symptoms -> call emergency services; none -> contact clinician promptly | `insights.test.mjs`, log coercion in `storage.test.mjs` |
| 10 | Infant choking procedure added: five back blows, then five **chest** thrusts, no abdominal thrusts | `i18n.test.mjs` iterates every first-aid block |
| 6 | Copy corrected from "first 24 hours" to "first day of life" — the input records days, not hours | `i18n.test.mjs` |
| 7 | Newborn fever escalates only when age is stated and <= 28 days; an unknown age returns *urgent* with its own reason | `triage.test.mjs` — "fever without a stated age" |
| 14 | Fainting copy no longer invents a 60-second window | `i18n.test.mjs` |

Still open, and deliberately so: the rules remain **unvalidated**. Aligning a threshold
with a published number is not a sensitivity or specificity claim, and the APP citation
provenance still ships `verified: false`. Clinician sign-off remains the gate.