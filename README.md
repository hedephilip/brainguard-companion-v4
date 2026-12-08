# BrainGuard Companion

An offline-first brain-health companion for people managing vascular and cognitive risk, with a clinician-facing summary and a four-condition escalation check.

**It is not a diagnosis and not a medical device.** It summarises modifiable risk factors, compares measured check-ins against a person's own baseline, and produces a one-page PDF a clinician can read. Nothing more, and the interface says so on every screen.

Built as a static progressive web app: no backend, no account, no analytics, and **no network requests at runtime**. All data stays in the browser's local storage on the device, optionally encrypted with a passphrase.

---

## Why this exists

Consumer brain-training apps compete on engagement and mostly fail on evidence. Clinical tools that do carry evidence are locked inside hospital systems and never reach the person between appointments. This sits in the gap: the twelve minutes a week between visits, in a form that still works on a phone with no signal.

Three design commitments follow from that:

1. **No invented precision.** A missing answer stays missing; it is never scored as zero. An index computed from half the model is labelled *partial*. A trend needs a baseline of at least three sessions.
2. **The reasoning is visible.** Every insight card opens to show the threshold it crossed, the evidence shorthand behind it, and whether that citation has been verified. It currently says *not verified*, because it has not been.
3. **The data does not move.** No sync, no upload, no third-party script. A backup is a file the user controls.

---

## What it does

| Screen | Purpose |
|---|---|
| **Today** | Index with coverage, domain radar, flagged insights, what changed since the last visit, streak |
| **Daily log** | Twelve optional factors: sleep, stress, mood, movement, blood pressure, smoking, alcohol, diet, social contact, hearing, vision, new learning |
| **Check** | Escalation for stroke, chest pain, newborn jaundice and very high glucose — level, reasons, action |
| **First aid** | Five emergency procedures plus a tap-to-speak communication board |
| **Trends** | Factor sparklines over 28 or 90 days, domain radar, measured check-ins against baseline |
| **This week** | Three to four actions drawn from the weakest factors, each with its evidence line |
| **Clinician report** | One-page PDF: index and coverage, domain scores, factor averages, flagged items with thresholds, recent checks, fingerprint |
| **Clinic desk** | Local case queue sorted by urgency, review state, clinical note, portable handover card |
| **Privacy** | Consent per sensor, passphrase encryption, export, import, storage accounting, trimming |
| **Emergency** | Country emergency number with override, BE-FAST, symptom clock |

### Measured check-ins

Four browser-native measurements, no model download:

- **Finger tapping** — rate, variability, fatigue drift over 20 seconds
- **Voice** — syllable rate, pitch variability, pause ratio from a ten-second count
- **Balance** — sway RMS and path from device motion, phone held to the chest
- **Reaction time** — median and variability across twelve trials

Each has a quality gate. A measurement that fails its gate (too few taps, too much movement, not enough voiced frames) is refused rather than saved with a caveat. The face/eye test from the previous build is gone: it fetched a model from a CDN, so it could not work offline, and it was the weakest measurement in the battery.

---

## Quick start

```bash
npm test        # 104 tests, no dependencies
npm run serve   # http://127.0.0.1:8765
npm run verify  # asset existence, no remote references, no placeholders
```

Requires Node 20 or newer. There is no install step: `package.json` declares no dependencies, and there is no build.

To try the interface with data in it, open `http://127.0.0.1:8765/` and run `__BG.seedDemo()` in the console — 28 days of synthetic logs, four check-ins and two cases. Clear it from the link that appears on Today.

### Deploying

Any static host. Upload the repository root; `index.html` is the entry point. On GitHub Pages, enable Pages from the branch root and the app is live at `https://<user>.github.io/<repo>/`. The service worker registers only over HTTPS, so offline behaviour needs a real host or `localhost`.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Architecture in one paragraph

One HTML shell, ES modules, no framework and no dependencies. `src/core` owns persistence and cryptography; `src/domain` holds pure functions over plain data (scoring, insight rules, plan generation, triage); `src/report` writes PDF bytes by hand; `src/sensors` wraps four browser APIs; `src/ui` renders. Views are functions that return `{ html, mount }`, so nothing touches the DOM before it is rendered, and every domain module is importable in Node without a browser — which is what makes the test suite possible. Full detail in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Data model

A single JSON document under the `brainguard.v4` key:

```text
profile    age band, sex, country, conditions, theme, emergency number
consent    microphone, motion, reminders
settings   reminder time and enable flag
logs       { "YYYY-MM-DD": { sleepH, stress, mood, moveMin, bpSys, ... } }
sessions   measured check-ins: timestamp, kind, metrics, quality
checks     escalation results: condition, level, answers, reasons, review state, note
plan       current week's actions with completion
events     consent and write audit trail, capped at 400
lastVisit  index, coverage, factor snapshot for the "since last visit" card
```

Documents from the previous schema (`bg.companion.v3`) migrate on read; camera consent is dropped because the test it referred to no longer exists.

---

## Privacy

- No account, no server, no telemetry, no remote assets.
- Optional passphrase → PBKDF2-SHA256 (310,000 iterations) → AES-256-GCM over the whole document. The passphrase is never stored; there is no recovery.
- Microphone audio is analysed in memory frame by frame and never written. Motion samples are reduced to scalars and discarded.
- The test suite fails the build if a `fetch`, `XMLHttpRequest`, `WebSocket` or remote URL appears in runtime code.

Threat model, limits and what encryption does **not** protect against: [docs/SECURITY.md](docs/SECURITY.md).

---

## Clinical position

Every threshold is stated in the interface and in [docs/CLINICAL-SAFETY.md](docs/CLINICAL-SAFETY.md). The important part:

- The index is a summary of documented risk-factor management, not a probability of disease.
- Tap rate, sway and voice measures are **unvalidated proxies**. They are compared only with the same person's baseline, and the app requires two consecutive same-direction shifts before it says anything.
- The escalation check is deliberately conservative: a red flag escalates, because a false alarm costs a journey and a missed emergency costs more. It has no sensitivity or specificity claim.
- Citations ship as `verified: false`. Nothing in the product gates on them being real. That is a debt, stated openly rather than papered over.

---

## Repository layout

```text
index.html                 shell: sprite, landmarks, skip link
sw.js                      offline shell, versioned cache, same-origin only
manifest.webmanifest       install metadata
src/core/                  crypto.js, storage.js
src/domain/                scoring.js, insights.js, plan.js, triage.js, firstaid.js
src/report/pdf.js          hand-written PDF writer and report layout
src/sensors/index.js       tapping, voice, sway, reaction + pure statistics
src/ui/                    i18n.js, components.js, views-core.js, views-check.js,
                           views-clinic.js, views-more.js, app.js
src/styles/                tokens.css, app.css, print.css
tests/                     104 tests across nine suites
tools/                     serve.mjs, verify.mjs
docs/                      architecture, security, clinical safety, accessibility,
                           deployment, benchmark
```

---

## Testing

`npm test` runs nine suites with `node:test`:

| Suite | Covers |
|---|---|
| `model` | Scorer bands, movement windows, coverage arithmetic, robust baseline floor |
| `insights` | Every rule's firing threshold, cross-factor synthesis, sensor-change logic, provenance |
| `triage` | Four evaluators, hard rules, handover card round-trip and rejection |
| `crypto` | Encrypt/decrypt, wrong passphrase, salt and IV uniqueness, fingerprints |
| `storage` | v3 migration, import validation, quota thresholds, streak, lock/unlock, failing backend |
| `pdf` | Header, xref offsets, pagination, disclaimer presence, Latin-1 safety |
| `i18n` | Every referenced key exists, dynamic key families, plan and first-aid coverage, English only |
| `sensors` | Tap statistics, pitch detection, sway gates, reaction outliers |
| `static` | No network primitives, no placeholders, one h1, labelled controls, focus and reduced-motion support |
| `sw-manifest` | Every cached asset exists, every shell import is cached, no cross-origin |

---

## Limitations, stated plainly

- **Single device.** No sync and no multi-clinician access. A clinic pilot needs a server, an audit trail and an access model that this build deliberately does not have.
- **Proxies, not measures.** Nothing here is validated against a clinical outcome. That is the next piece of work, not a footnote.
- **No reminders when closed.** The daily reminder fires while the app is open. Background push needs a server and a reason to trust one.
- **Safari and Firefox.** Balance requires `DeviceMotionEvent`, which iOS gates behind a permission prompt and some desktop browsers do not provide at all; the test degrades to a clear error rather than a silent zero.
- **PDF is base-14 Helvetica**, so the report is Latin-1 only. Non-Latin scripts are transliterated.

---

## Licence

MIT. See [LICENSE](LICENSE). The clinical disclaimer is not waived by the licence: this software is not a medical device and must not be presented as one.
