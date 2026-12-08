# Benchmark against comparable products

The comparison is qualitative on purpose. Published user numbers and pricing for consumer brain-health apps change constantly and none of it is independently audited, so quoting a figure here would date within a month and prove nothing. What follows is the structural comparison, which is stable.

## The three categories this could be mistaken for

| Category | Examples | What they optimise | Where BrainGuard differs |
|---|---|---|---|
| **Brain training** | Lumosity, Peak, Elevate, BrainHQ, CogniFit | Engagement with cognitive games; subscription conversion | No games. No far-transfer claim — the evidence for transfer from trained tasks to daily function is weak and getting weaker |
| **Condition trackers** | Blood-pressure and diabetes loggers, sleep trackers | Daily logging with charts and reminders | Same logging core, plus an explicit coverage figure and a personal-baseline rule engine; no cloud account |
| **Clinical portals** | Patient portals inside hospital systems | Clinician workflow, integration, billing | No integration, no account, no clinician seat. Deliberately smaller: a one-page artefact the patient carries |

## Feature comparison

| Capability | Brain training apps | Consumer trackers | **BrainGuard v4** |
|---|---|---|---|
| Modifiable risk-factor model with stated weights | No | Partial | Yes, 12 factors / 5 domains, weights published |
| Coverage reported with the score | No | No | Yes, plus a `PARTIAL` stamp below 80% |
| Missing data excluded rather than zeroed | n/a | Often zeroed | Yes, asserted in tests |
| Trend gated on a baseline | n/a | Sometimes | Yes, three sessions before any trend |
| Insight shows its threshold and citation | No | No | Yes, every card, with `verified: false` where unchecked |
| Measured motor check-ins | Games measure game skill | No | Tap, voice, sway, reaction — unvalidated, within-person only |
| Clinician artefact | PDF export of charts | Share sheet | Purpose-built one-page PDF with fingerprint |
| Escalation guidance | No | No | Four conditions with conservative hard rules |
| Emergency layer | No | No | BE-FAST, country number with override, symptom clock |
| Offline | No (streaming) | Partial | Complete — no network code exists |
| Account required | Yes | Yes | No |
| Third-party scripts | Many | Many | Zero, enforced by test |
| Encryption at rest | Rarely | Rarely | Optional passphrase, AES-256-GCM |
| Consumer subscription | Yes | Yes | None — no billing code at all |

## Where this product is genuinely weaker

1. **No evidence base of its own.** Every competitor above can point at *something*. This has 104 tests and zero validation studies.
2. **No engagement loop.** A streak and a weekly plan. No notifications when closed, no social layer, no content. Retention will be worse than a product built around novelty.
3. **No clinician workflow.** No patient list across devices, no scheduling, no billing, no integration with a practice system.
4. **No regulatory position.** Not registered anywhere, not classified anywhere.
5. **Small.** One maintainer, no funding, no support desk.

## Where it is genuinely stronger

1. **Honesty as a feature.** Coverage, partial scores, unverified citations and refused measurements are all visible. None of the consumer apps in the first row do this, because it costs conversion.
2. **Zero data egress, by construction.** Not a policy — there is no network code, and a test fails the build if one appears.
3. **The artefact.** A doctor gets one page with thresholds and a fingerprint, not a screenshot of a dashboard.
4. **Works where the network does not.** Rural clinics, Sabah, humanitarian settings. The competitors stream.
5. **Nine test suites for a static app.** Unusual at this scale, and the reason the statistical decisions can be changed without fear.

## What the comparison implies

Do not compete in the first row. The defensible positions are:

- **Post-stroke and TIA follow-up**, sold to clinics and insurers per patient seat, because the artefact is the differentiator.
- **Caregiver-mediated monitoring** where the caregiver, not the patient, is the buyer.
- **Offline deployment** where "the data leaves the phone" is a refusal criterion.
- **A research instrument** — the app as the measurement device in a funded study, which also produces the validation the product needs.

The consumer subscription is the one position where every structural advantage this build has becomes irrelevant.
