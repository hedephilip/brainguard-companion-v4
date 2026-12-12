# Visual screening spec — camera + Raman (Option A)

**Status:** design specification. Nothing in this document is validated performance of this
product. Evidence tiers below describe what *published work* supports, not what this app does.

**Two inputs, two jobs:**

| Input | Job | Why |
|---|---|---|
| **Raman (Option A)** | Quantitative measurement — a number with a unit | Where the eye is unreliable, a spectrometer is not |
| **Camera** | Morphology and pattern — what a thing looks like, tracked over time | Catches visible change the user cannot describe |

They must never be conflated in the interface. A photo does not produce a biomarker, and a
Raman reading does not describe a lesion. Each output carries its own source label.

---

## 1. The one rule that governs everything

> **A camera finding may raise urgency. It may never lower it.**

Implemented as an invariant in `src/domain/triage.js`: the visual module returns
`{level, findings, confidence}` and the engine takes `max(clinicalLevel, visualLevel)`. There is
no code path in which a visual result reduces the level produced by symptoms, vitals or Raman.

Corollary rules:

1. **No finding ≠ normal.** The absence of a detected sign renders as *"not assessed"*. The word
   "clear" and the word "normal" are banned from visual output strings.
2. **Failed quality gate = retake**, never "no finding". A blurry photo is not evidence of health.
3. **Every visual output is a navigation statement** ("show this to a clinician today"), never a
   condition ("this is X").

---

## 2. What can actually be screened

### 2.1 Evidence tiers

| Tier | Meaning | Interface treatment |
|---|---|---|
| **A — Validated elsewhere, regulated** | Published performance plus a cleared device exists for this task | May name the sign and its action |
| **B — Research-stage** | Published performance, no clearance for phone-camera use | May name the sign, must label "screening aid, not a test" |
| **C — Capture only** | Plausible visually, no reliable performance data | Capture and route to a clinician; no automated interpretation |
| **D — Do not automate** | Harm from error is high and performance is inadequate | Capture only, or refuse; explicit cancer/emergency language |

### 2.2 Eyes

| Sign | What the camera can say | Tier | Action |
|---|---|---|---|
| Conjunctival pallor (anaemia) | Coarse pallor present / absent | **B** | Suggest confirmatory full blood count; never "you are anaemic" |
| Scleral icterus | Yellowing visible | **C** | Route to clinician, same week |
| Facial droop / asymmetry | Asymmetry present | **B** | **Immediate emergency pathway** |
| Ptosis (new) | Eyelid asymmetry | **C** | Same-day, emergency if with headache or diplopia |
| Red eye / discharge | Redness, discharge present | **C** | Triage aid; cannot separate bacterial from viral |
| Pupil response | Constriction captured on video | **C** | Not validated by phone; drops to emergency signs only |
| Cataract / red reflex | — | **D** | Requires controlled illumination; refuse to automate |
| Diabetic retinopathy | — | **D** for phone camera | Needs a fundus camera. Do not imply otherwise |

**Anaemia, honestly:** published phone-conjunctiva work reports sensitivity ranging from roughly
57% to 93% depending on the haemoglobin threshold, with specificity around 78–83% in one PLOS ONE
study, and one dataset reporting 68.4% accuracy — i.e. it works far better for **severe** anaemia
than for mild. That is why tier B, and why the output is "get a blood test", not a verdict.
[PLOS ONE](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0153286) ·
[PMC11090304](https://pmc.ncbi.nlm.nih.gov/articles/PMC11090304/)

### 2.3 Mouth

| Sign | Camera | Tier | Action |
|---|---|---|---|
| Lip cyanosis | Blue-grey hue present | **B** | **Emergency** |
| Angular cheilitis / glossitis | Visible cracking, smooth tongue | **C** | Nutrition review |
| Oral candidiasis (thrush) | White plaques | **C** | Clinician review; cannot distinguish from other white lesions |
| Ulcer not healing > 2–3 weeks | Persistence tracked across photos | **C** | **Urgent referral** — the tracking is the value, not the image |
| Oral potentially malignant lesion | Leukoplakia / erythroplakia pattern | **D** | Capture and refer. Never label "cancer" or "pre-cancer" |
| Dental caries | — | **D** | Phone photos are inadequate; do not attempt |
| Tonsillar exudate | Visible exudate | **C** | Capture for clinician; Centor needs examination |

### 2.4 Ears

| Sign | Camera | Tier | Action |
|---|---|---|---|
| Discharge from ear | Visible | **C** | Same-week review |
| Swelling / redness behind ear | Visible | **B** | **Emergency if a child with fever** (mastoiditis) |
| Otitis media / externa | Requires otoscope attachment | **D** without attachment | Refuse automated reading with a bare phone |
| Hearing loss | Not visual | — | Route to the audio test, not the camera |

### 2.5 Skin

| Sign | Camera | Tier | Action |
|---|---|---|---|
| Jaundice (newborn) | Yellowness across skin zones | **B** | Confirm with bilirubin; see caveat below |
| Jaundice (adult) | Yellowness | **C** | Clinician review |
| Wound infection / healing | Redness spread, size trend | **B** for tracking | Escalate on spreading redness, pus, or size increase |
| Pressure injury | Stage appearance | **C** | Photo record aids a nurse; staging by photo is unreliable |
| Rash pattern | Distribution and evolution | **C** | Triage aid only |
| Peripheral cyanosis / mottling | Colour change | **C** | Emergency if with breathlessness or confusion |
| Oedema | Visible swelling | **C** | Clinician review |
| Pigmented lesion / melanoma | — | **D** | **Explicitly refused.** See §5 |

**Newborn jaundice, honestly:** reported performance for phone-based screening sits around
**77% sensitivity / 71% specificity** (Biliscan) up to high sensitivity with moderate specificity
in other work, and one chromaticity model reported sensitivity 1.0 with specificity 0.61 at a high
bilirubin threshold. A tool that misses one in four cases must not be sold as reassurance.
[PubMed 36440650](https://pubmed.ncbi.nlm.nih.gov/36440650/) ·
[PMC11635536](https://pmc.ncbi.nlm.nih.gov/articles/PMC11635536/)

### 2.6 Whole-person, video

| Sign | Medium | Tier | Action |
|---|---|---|---|
| Gait / balance | 10 s video, 3 m distance | **B** | Fall-risk flag, physiotherapy referral |
| Tremor | 10 s video, hands at rest and extended | **B** | Clinician review |
| Respiratory distress | 10 s video of chest | **C** | **Emergency if accessory muscle use, tripod posture** |
| Facial droop (FAST) | Single still or 5 s video | **B** | **Emergency** |
| Pulse / breathing rate (rPPG) | 30 s face video | **C** | Research-grade only; never displayed as a vital without validation |

---

## 3. Camera inputs and guided actions

### 3.1 Per-target capture presets

| Target | Distance | Light | Frames | Video |
|---|---|---|---|---|
| Mouth | 15–20 cm | Daylight, no direct sun | 3: open, tongue out, close | — |
| Eye (pallor) | 10–15 cm | Daylight, face the window | 3: straight, slight up, slight down | 5 s |
| Ear (outer) | 15–20 cm | Daylight | 2: front, behind | — |
| Skin patch | 20–30 cm | Daylight, no flash | 3: wide, close, angled | — |
| Whole face | 40–60 cm | Even, no backlight | 1 | 5 s |
| Gait | 2–3 m | Any even light | — | 10 s, whole body in frame |

### 3.2 On-screen guidance sequence

1. **One instruction at a time.** Never two steps on one screen.
2. **Persistent frame guide** — a ring or bracket sized to the target, with the distance hint.
3. **Live quality indicator** — blur, exposure, colour cast. Shows *"Hold still"*, *"Too dark"*,
   *"Too close"*, never a percentage the user cannot act on.
4. **Countdown then auto-capture** at quality pass, so shaky hands do not cause a failed shutter.
5. **Retake offered before interpretation.** The user may discard and reshoot freely.
6. **Consent card first**, per body region, each time: what is captured, where it stays, how to
   delete it, and that a clinician may see it if the user chooses to share.
7. **Never ask the user to pull an eyelid or hold a body part open** in a way that could cause
   injury. Where a view needs retraction, mark the target as "clinician capture only".

### 3.3 Quality gate (must run before any interpretation)

| Check | Reject when | Output |
|---|---|---|
| Blur | Laplacian variance below threshold | "Retake — hold still" |
| Exposure | >5% pixels clipped at either end | "Retake — move out of the light" |
| Colour cast | Grey-world estimate deviates beyond tolerance | "Retake — different light" |
| Framing | Target not detected in guide | "Move closer" |
| Occlusion | Hair, hand, clothing over target | "Uncover the area" |

A rejected image produces **no clinical statement at all** — only a retake prompt.

---

## 4. Limitations

- **Single view, no depth.** A photo cannot be palpated, transilluminated or examined in three
  dimensions.
- **No history.** Performance depends on longitudinal comparison; the first photo is the weakest.
- **Melanin bias.** Pigmented skin measurably degrades pallor and jaundice chroma estimates.
  Fitzpatrick type is recorded once and used to widen the "uncertain" band rather than to adjust a
  score silently.
- **Lighting and white balance** dominate colour-based signs. Two phones in two rooms can disagree.
- **Makeup, moisturiser, filtered cameras** shift colour. The app must warn when it detects a
  beauty filter or heavy smoothing.
- **Compression** destroys texture detail needed for lesions.
- **Prevalence.** In a low-prevalence population, even good sensitivity produces mostly false
  positives. Illustratively: at 2% prevalence, 90% sensitivity and 80% specificity gives a positive
  predictive value of only **8.4%** — 92 of 100 "positives" are not cases. That arithmetic, not the
  model, is why the interface never says "positive".
- **No auscultation, no temperature, no blood pressure** from a bare camera.

---

## 5. False positives and false negatives

| Failure | Consequence | Mitigation |
|---|---|---|
| **False negative** (sign missed) | False reassurance — the dangerous direction | Never emit "normal"; visual can only escalate; hard-coded red-flag rules independent of the model; repeat capture encouraged; "if you feel worse, seek care now" on every result |
| **False positive** | Anxiety, unnecessary travel and cost | Language is "worth checking", never "you may have"; derm tier D refused entirely; two-step confirm (retake + second angle) before any flag |
| **Melanoma misclassification** | Missed cancer or needless excision | Tier D: no automated melanoma output, ever. Capture, store, hand to a clinician |
| **Colour-cast artefact** read as jaundice | Needlessly alarming a parent | Quality gate + Raman/bilirubin confirmation path |
| **Tracking error** (different angle, different light) | False "getting worse" | Capture presets fixed per target; angle and distance recorded with each image; trend shown only when presets match |
| **Automation bias** | User defers to the app over their own judgment | Every result names the limit of what was measured; "not sure → talk to a person" always visible |

---

## 6. When the system must advise professional evaluation

These are **hard-coded and independent of any model output**:

**Emergency — call services now**
- Facial droop, arm weakness or speech change (FAST)
- Lip or facial cyanosis; severe breathlessness; accessory muscle use
- Swelling and redness behind the ear with fever in a child
- Non-blanching rash with fever
- New confusion with any visual sign

**Same day — clinic or emergency department**
- New ptosis with headache or double vision
- Eye redness with vision change or pain
- Wound with spreading redness, pus, or fever
- Jaundice in an adult, or in a newborn at any age
- Any ulcer or lesion that has not healed in 2–3 weeks

**Within a week**
- Conjunctival pallor with fatigue or breathlessness
- Persistent ear discharge
- Any pigmented lesion that is new, changing, bleeding or itching — **always referred, never graded**

**Always, on every screen**
> "This cannot examine you, cannot feel for anything, and cannot rule anything out. If you feel
> worse, get help now."

---

## 7. Privacy protections

| Control | Implementation |
|---|---|
| Consent | Separate, per body region, per session, revocable; images are never a condition of using triage |
| Processing | On-device only. No upload, no cloud inference, no analytics on image content |
| Traffic | The app makes no network calls; the APK serves assets over loopback only |
| Metadata | EXIF stripped on capture; no geolocation stored with an image |
| Storage | Inside the encrypted record (AES-GCM, PBKDF2-SHA256) when a passphrase is set |
| Retention | Images default to 30 days, then deleted; user may pin or delete immediately |
| Sharing | Images are excluded from every insurer scope by construction; clinician shares are per-image and per-grant |
| Audit | Every capture, view, share and deletion appended to the hash-chained log |
| Minors | Guardian consent recorded; newborn images flagged as sensitive |
| Deletion | One control deletes image + derived features + log entries referencing them |

**Insurers never receive images.** Role caps in `src/domain/consent.js` make it structurally
impossible: image scopes are not in any insurer role's allowed set.

---

## 8. Regulatory position

Interpretation of an image to indicate disease is **software as a medical device** under
Malaysia's Medical Device Act 2012 (Act 737). The design therefore ships in two layers:

- **Layer 1 (ships without device claims):** capture, quality gate, tracking, and routing to a
  clinician. No condition named, no probability shown. This is the layer to build first.
- **Layer 2 (only after clearance):** named-sign detection with a stated performance claim, for the
  tier A/B signs, with the validation package and a clinical governance board.

Never ship layer 2 by relabelling layer 1.

---

## 9. Phased build

| Phase | Scope | Exit criterion |
|---|---|---|
| 1 | Capture presets, quality gate, encrypted storage, per-region consent, image→PDF | Retake logic works; no interpretation shown |
| 2 | Tier C routing — capture and refer, with hard-coded red flags | Red-flag rules fire independently of any model |
| 3 | Tier B signs with published thresholds, behind an explicit "screening aid" label | Local validation against a reference standard on ≥200 images per sign |
| 4 | Layer 2 device claims | Regulatory clearance; not before |

---

## 10. Disclaimer text (paste verbatim)

> BrainGuard Companion records what you photograph and tells you what to do next. It does not
> diagnose disease. A photograph cannot feel a lump, listen to a chest, or rule anything out. Some
> signs are missed and some are over-called. Every result here is a prompt to seek care, not a
> substitute for it. If you feel worse, get help now.
