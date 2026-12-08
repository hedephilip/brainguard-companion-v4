# HeroX entry — Phase I form answers

Paste-ready text for `https://www.herox.com/xTechIdeaCompetition/phase/3471/entry/create`.
The one-page PDF is at `submission/BrainGuard-Companion-pitch.pdf` (1 page, A4, 8.9 KB).

---

## Project title

BrainGuard Companion — know where you stand, and hand your doctor one page

## Call to action (one sentence)

An offline brain-health companion that turns twelve modifiable risk factors and four measured check-ins into a one-page clinical summary a doctor will actually read.

## Team name

BrainGuard AI

## Primary contact

Heidi Philip

## Email

heidiphilip88@gmail.com

## Affiliation

Independent (solo founder)

## City / Country

Kota Kinabalu, Sabah, Malaysia

## Repository

https://github.com/hedephilip/brainguard-companion-v4

## Video link

**NOT YET AVAILABLE — needs a YouTube or TikTok upload.** The recording exists locally as `BrainGuard_AI_30s_voiced.mp4`; Hostinger/HeroX requires a hosted URL, and uploading to a personal account is something only the account owner can do.

---

## 1. Problem statement

Most strokes and dementias are preceded by years of modifiable risk that nobody measures between appointments. Patients are told to "watch their blood pressure" and sent home with nothing to watch it with. Consumer brain-training apps answer this with games that do not transfer to daily function; hospital portals answer it with a login that does not work offline. In rural Sabah, where I live, the network is often absent and the nearest specialist is hours away, so neither answer arrives at all.

The gap is twelve minutes a week: enough to track the factors that actually move risk, to notice a change early, and to give a clinician something they will read in under a minute.

## 2. Proposed solution

A static web app — no account, no server, no network calls — that does four things:

1. **Logs twelve modifiable factors** (sleep, stress, mood, movement, blood pressure, smoking, alcohol, diet, social contact, hearing, vision, new learning) into a 0–100 index that reports its own coverage.
2. **Runs four browser-native check-ins** — finger tapping, voice, standing balance, reaction time — measured against the person's own baseline, never a population norm.
3. **Escalates four presentations** — stroke (FAST), chest pain, newborn jaundice, very high glucose — to emergency, same-day or routine, with the reasons listed so a clinician can audit the logic.
4. **Exports a one-page clinical PDF** carrying thresholds, coverage and a SHA-256 fingerprint.

It runs in aeroplane mode, on a low-end Android phone, and the data does not leave the handset unless the patient chooses to export it.

## 3. Uniqueness and innovation

Three claims no consumer competitor makes:

- **No invented precision.** A missing answer is never scored as zero. An index built from three of five domains is stamped PARTIAL. A trend does not exist until three sessions give it a baseline.
- **Provenance on every insight.** Each card opens to the threshold it crossed, the evidence shorthand behind it, and an explicit "not verified" flag. The software audits its own claims rather than borrowing authority.
- **Zero data egress by construction.** Not a policy — there is no `fetch()` in the runtime, and the test suite fails the build if one appears.

Technically: roughly 4,000 lines of dependency-free ES modules, 104 tests across nine suites, a hand-written PDF writer (PDF 1.4, base-14 fonts), optional AES-256-GCM encryption at rest, and a service worker that caches the entire shell including the four measurement modules.

## 4. Impact and scalability

Primary users are people in the twelve months after a transient ischaemic attack or a first stroke, and the caregivers who watch them. Secondary users are rural and outreach clinics with intermittent connectivity.

The same build scales from one phone to a district without a server, because there is nothing to scale: distribution is a URL and an install prompt. A clinic pilot needs only the exported PDF; no integration, no procurement of infrastructure.

## 5. Feasibility and technical approach

Already built and running: ten screens, four escalation evaluators, PDF export, encryption at rest, an offline shell, 104 passing tests, and a two-pass browser audit that found and fixed six defects before submission.

Remaining work is validation and distribution, not invention:

- Verify each clinical citation against its primary source and complete the provenance records (currently shipped as `verified: false`).
- Recruit five users who have had a stroke or TIA, then a partner clinic for a 100-person reliability study.
- Decide the face of the product for clinics: the local case queue is deliberately single-device, and multi-clinician access needs a server and an audit trail.

Data strategy: nothing is collected centrally. With consent, a clinic exports de-identified summaries from the PDF or the backup file, which is how a validation dataset can be assembled without a server.

## 6. Team strength and readiness

Solo founder with ten years in trading operations and four years building offline-first clinical tools: WHO SMART Guidelines work, a community decision kit, and this application. I am also the patient population — a stroke survivor — which is why the offline constraint and the honesty constraint are not marketing positions.

Clinical input for the escalation rules came from published guidelines, not from a clinician on the team. That is the first gap to close with a partner, and it is stated rather than papered over.

## 7. Success metrics

- **Data (30% of the later phases):** 28-day retention above 40%, and at least three measured sessions per user so a baseline exists.
- **UI:** daily entry completed in under 90 seconds; zero critical accessibility violations.
- **Impact:** the proportion of escalation checks that lead to a documented clinical contact within 24 hours.

## 8. Commercialisation pathway to $1M annual revenue

Not a consumer subscription — that market is crowded and willingness to pay for prevention is low. The route is B2B2C:

- **Clinic seat licence.** 40 patients × 20 clinics × USD 25/year ≈ USD 20,000. The PDF is the artefact the clinic buys.
- **Insurer or employer programme.** 2,000 covered lives × USD 8/year ≈ USD 16,000, with aggregate-only reporting.
- **White-label** for a telehealth or device partner — lumpy, highest ceiling.

Reaching USD 1M needs roughly 400 clinic seats or a single national payer pilot. Both are procurement conversations rather than app-store ones, which is why a funded validation study is the first milestone: it is the sales collateral that unlocks them.

---

## Notes for the person submitting

1. The video field is the one blocker — the guidance says a submission without video is not considered.
2. Attach `BrainGuard-Companion-pitch.pdf` if the form offers a file upload; if it only accepts text, the eight sections above are the pitch.
3. The repository link is optional but strengthens the technical claim.
