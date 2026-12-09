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

## Live demo

**https://hedephilip.github.io/brainguard-companion-v4/**

Published by `.github/workflows/pages.yml` on every push to `main`. The workflow runs the
full test suite, assembles the static site, and force-pushes it to the `gh-pages` branch.

It deliberately does **not** use `actions/configure-pages` / `actions/deploy-pages`. Those
actions create the Pages site through the workflow token, which requires repository admin
rights; the token never has them, so every run failed at *Configure Pages* with
`Resource not accessible by integration`. Publishing to `gh-pages` needs only
`contents: write`, which the token legitimately holds, so the pipeline has no privileged
step to fail.

If you ever re-create this repository, the first push that creates the `gh-pages` branch
enables Pages automatically. No settings change is required.

---

## Setup

Requires Node 20 or newer. There is nothing to install: `package.json` declares no
dependencies, and there is no build step, bundler or transpiler.

```bash
git clone https://github.com/hedephilip/brainguard-companion-v4.git
cd brainguard-companion-v4
npm run serve          # http://127.0.0.1:8765
```

Opening `index.html` from the filesystem will not work: ES modules and the service worker
both need an origin.

## Build

There is no build. The repository root is the deployable artefact:

```text
index.html  manifest.webmanifest  sw.js  src/  docs/
```

`npm run verify` checks that every asset referenced by the shell exists, that no remote
reference has crept in, and that no placeholder text survived. `npm test` runs the suite.

## Test

```bash
npm test              # 110 tests across ten suites
npm run test:watch
npm run verify
```

## Deploy

Any static host. Upload the paths listed under *Build* and point it at `index.html`.

- **GitHub Pages** — push to `main`. The workflow runs the tests, assembles `_site/`, and
  force-pushes it to `gh-pages`; Pages serves that branch at
  `https://<user>.github.io/<repo>/`. No repository-admin step is needed.
- **Netlify / Cloudflare Pages / Vercel** — build command: none; publish directory: the
  repository root.
- **Self-hosted** — any web server that serves `.webmanifest` as
  `application/manifest+json` and `.js` as `text/javascript`, over HTTPS.

`docs/DEPLOYMENT.md` has the recommended response headers, including a
`connect-src 'none'` CSP that matches the app's actual behaviour.

## Usage

1. **First run** — pick a country (sets the emergency number), an age band, and any known
   conditions. Nothing is sent anywhere; there is no account.
2. **Daily log** — twelve factors, all optional. A saved entry updates the index, the
   domain radar and the insight cards. Partial entries are fine and are labelled as such.
3. **Check** — pick one of four presentations, answer, and get a level with its reasons.
4. **Clinician report** — choose which sections the one-pager carries, generate, and the
   PDF downloads. The footer carries a fingerprint you can compare between copies.
5. **Clinic desk** — review cases, add a note, export a handover card.
6. **Privacy** — consent per sensor, optional passphrase, export, import, trim, wipe.

Keyboard: `Tab` moves through the interface, `Escape` closes any dialog or drawer, and the
skip link jumps to the main content.

### Trying it with data

Open `/`, then run `__BG.seedDemo()` in the console for 28 days of synthetic logs, four
check-ins and two cases. Clear it from the link on Today.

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
tests/                     105 tests across nine suites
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

---

## Sharing with a clinic, hospital or insurer

Selective, consent-based sharing lives behind its own screen. Nothing is granted
until an organisation is recorded and verified, every grant names its purpose,
duration, view limit and exact sections, and revocation takes effect immediately.
Each action is appended to a hash-chained audit trail, so editing history is
detectable. Roles cap what can be shared: an insurance reviewer can never be
handed factor averages, sensor traces or escalation history.

**This build has no server.** A share creates a local pack and an access code
that a provider seat on the same device can open. Nothing is transmitted, and the
app says so on both screens instead of implying a hospital connection. Read
[docs/SHARING.md](docs/SHARING.md) for the access model, the states, and the
limits — including why this is a demonstration of the model rather than a
production record exchange.

## Readability

Text size (100–150%), high contrast, line spacing and reduced motion are set on
the **Display** screen and applied at the root, so every screen, table, dialog
and printed page scales together. Controls keep a 44–48 px minimum target and
focus is a 3 px outline at every size.