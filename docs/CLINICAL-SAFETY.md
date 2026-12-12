# Clinical safety

This document states what the software claims, what it does not, and where the risk sits. It is written to be read by a clinician or a reviewer who is deciding whether to trust it.

## Position

**Not a medical device. Not a diagnostic. No sensitivity or specificity claim is made anywhere in this product.**

The app does three things:

1. Records modifiable risk factors the person reports.
2. Compares repeated motor and speech measurements against that person's own baseline.
3. Produces a summary a clinician can read in under a minute.

It does not detect disease, estimate probability, rule anything out, or recommend treatment.

## The index

0–100, weighted across five domains: heart and vascular 0.28, sleep and stress 0.22, mood and mind 0.20, measured motion 0.20, hearing and vision 0.10.

- A missing answer is **never** scored as zero. Domains without data are excluded from the numerator and the denominator.
- Coverage is reported alongside the index. Below 80% the interface stamps the score `PARTIAL`, and the PDF repeats it.
- No population percentile is shown. There is no "you are in the 40th percentile for your age", because the app has no normative sample and inventing one would be the single most misleading thing it could do.

Interpretation the product supports: *"these factors are being managed well or badly, and here is which one moved."* Interpretation it does not support: *"your risk of stroke is X."*

## Thresholds

| Rule | Threshold | Basis |
|---|---|---|
| Crisis blood pressure | SBP ≥ 180 or DBP ≥ 120 | INTERSTROKE 2016 |
| High blood pressure | SBP ≥ 140 or DBP ≥ 90 | INTERSTROKE 2016; AHA LE8 2022 |
| Short sleep | 7-day mean < 6.5 h | Sabia 2021; AHA LE8 2022 |
| Low movement | 7-day total < 150 min | WHO 2020; AHA LE8 2022 |
| Co-occurring sleep and movement | ≥ 2 weeks, ≥ 5 logged days each | Sabia 2021; WHO 2020 |
| High stress | 7-day mean ≥ 7/10 | AHA LE8 2022 |
| Low mood | ≥ 5 of 7 days at ≤ 2/5 | Lancet 2024 |
| Isolation | ≥ 4 of 7 days rare or never | Livingston 2024 |
| Smoking | latest = daily | WHO 2019 |
| Alcohol | latest = high | WHO 2019 |
| Hearing difficulty | latest = yes | Livingston 2024 |
| Vision difficulty | latest = yes | Lancet 2024 |
| Measured change | \|z\| ≥ 2.0 now and ≥ 1.5 prior, same sign, ≥ 4 sessions | FINGER 2015 |

**These citations are shorthands, not verified references.** Every provenance object ships `verified: false` with `guideline: null` and `guidelineVersion: null`. Nobody has checked the shorthand against a primary source and extracted the exact recommendation, population and effect size. Until that happens, the labels are orientation for a clinician, not authority. `provenanceVerified()` exists so that anything making a stronger claim must gate on real verification.

This is a debt, disclosed in the interface itself (`Why this appears` → "Citation not yet verified against a primary source").

## The measured check-ins carry the least certainty

Tap rate, sway and voice are **proxies with no established clinical interpretation**:

- Touchscreen tap rate is a motor-speed proxy. It has reasonable test–retest reliability and unknown sensitivity.
- Phone-against-chest sway is not force-plate posturography. Grip, stance and device mass all move the number.
- Pitch variability while counting to ten depends on microphone, room and language. A Malay speaker and an English speaker will not produce comparable absolute values — which is precisely why only within-person comparison is used.

Controls that limit the damage:

1. **Quality gates refuse bad data.** < 15 taps, CV > 0.85, > 150 samples with RMS ≥ 4 m/s², < 5 valid reaction trials — all rejected rather than saved.
2. **Two consecutive shifts required.** A single session never triggers a card.
3. **Strictly within-person.** No cross-person comparison exists in the code, so no accidental normative claim can be rendered.
4. **The card says re-test.** The copy asks for a repeat measurement before reading anything into it.

## Escalation checks

Four presentations, one question: emergency now, today, or routine. Conservative by construction.

| Presentation | Hard rule |
|---|---|
| Stroke | Any one of face droop, arm drift, speech change → emergency |
| Chest pain | Pain with radiation, sweating or breathlessness → emergency |
| Newborn jaundice | Jaundice in the first 24 hours, drowsiness with jaundice, or fever → emergency |
| High glucose | Vomiting, drowsiness, or glucose ≥ 16 mmol/L → emergency |

Known limitations, stated rather than hidden:

- **Not validated.** No sensitivity or specificity figures exist for these rules.
- **Not exhaustive.** A negative result is not an exclusion; the result copy says so.
- **No paediatric or obstetric variants** beyond newborn jaundice.
- **The blank-form case is rejected**, not defaulted to routine — silence is not a negative finding.

## Failure modes and mitigations

| Failure | Effect | Mitigation |
|---|---|---|
| User forgets passphrase | Data unrecoverable | Warned before setting and again next to the field; no recovery code by design |
| Storage quota reached | Writes fail silently at the OS level | Write failure is detected, surfaced as a banner, and export is offered |
| Wrong clock or timezone | Logs keyed to the wrong day | Day keys derive from device time; a clock jump is a known gap |
| Sensor unavailable | Balance or voice cannot run | Explicit error, never a zero |
| Service worker stale | Old shell served | Versioned cache name, network-first update when online |

## What would need to happen before clinical deployment

1. Verify every citation against its primary source and complete the provenance records.
2. A prospective study with a partner clinic: test–retest reliability of the four measurements, and the false-negative rate of the escalation rules against clinician assessment.
3. A device-classification opinion from the regulator in the jurisdiction of use — symptom-based triage that produces "call an ambulance" may fall inside software-as-a-medical-device rules depending on the market.
4. Clinical safety officer, incident reporting route and a review cycle for the rule set.
5. Data protection review: consent wording, retention, and a processing agreement if any clinic touches the data.

None of these exist today. The product is honest about that, which is the only defensible position for a build at this stage.
