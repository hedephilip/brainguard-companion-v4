# Changelog

## 4.0.1 — 2026-12-08

Threshold corrections after reviewing all 15 triage, first-aid and blood-pressure rules
against AHA, AAP 2022, ADA/EASD 2024 and Red Cross guidance. See
`docs/CLINICAL-REVIEW.md`.

- **Chest pain alone is now an emergency.** The previous rule waited for radiation,
  sweating or breathlessness and sent uncomplicated chest pain to "same day", which
  under-triaged the commonest presentation of a heart attack. Nausea now reaches the
  same level.
- **DKA screening threshold corrected** from 16 to 13.9 mmol/L, matching ADA/EASD 2024.
- **Stroke blood pressure** escalates with any FAST sign, not facial droop alone.
- **Blood-pressure crisis branches on symptoms.** The log gained one optional question;
  with symptoms the card says call emergency services, without them it says contact a
  clinician promptly. Previously both read the same.
- **Infant choking added** — five back blows then five chest thrusts, explicitly not
  abdominal thrusts.
- **Newborn fever** requires a stated age of 28 days or less; an unknown age returns
  urgent with its own reason instead of manufacturing a newborn emergency.
- **Copy corrections**: "first day of life" instead of "first 24 hours" (the input is in
  days), and fainting no longer claims a 60-second recovery window that no guidance
  supports.
## 4.0.0 — 2026-12-08

A ground-up rewrite of the 3.x prototype. The scoring model was carried over and
extended; everything around it was rebuilt.

### Added

- **Escalation checks** for four presentations — stroke (FAST), chest pain, newborn
  jaundice, very high glucose — with hard rules, a reasons list and an explicit action.
- **Clinic desk**: local case queue sorted by urgency, review state, clinical note,
  and a portable handover card that can be exported and imported between devices.
- **PDF clinician report** written by hand (PDF 1.4, base-14 Helvetica, ~8 KB), with
  domain and factor tables, flagged items including their thresholds, recent checks,
  and a SHA-256 fingerprint in the footer.
- **Encryption at rest**: optional passphrase, PBKDF2-SHA256 310,000 iterations,
  AES-256-GCM, plaintext removed on lock, no recovery by design.
- **First aid and communication**: five procedures, BE-FAST, a sixteen-phrase
  tap-to-speak board for someone who cannot speak clearly.
- **Emergency page**: country number with a manual override, symptom clock in mm:ss,
  "while you wait" checklist.
- **Coverage-aware index**: domains without data are excluded, not zeroed, and the
  score is stamped `PARTIAL` below 80% coverage.
- **"Since your last visit"** card comparing the stored snapshot with the current state.
- **Storage accounting**: quota thresholds at 70% and 92%, write-failure detection
  surfaced as a banner, export-then-trim for entries older than 12 months.
- **Accessibility work**: skip link, single `h1`, labelled icon controls, `role="switch"`
  and `radiogroup` semantics, modal focus trap with Escape and focus restore,
  `prefers-reduced-motion`, `forced-colors`, 40–56 px targets.
- **Test suite**: 104 tests across nine suites, including static checks that fail the
  build on a network primitive, a placeholder, or an uncached module.
- **Documentation**: architecture, security and threat model, clinical safety and
  thresholds, accessibility conformance, deployment, benchmark against comparable
  products.

### Changed

- Rewritten as ES modules with no globals; views are functions returning `{ html, mount }`.
- Store rewritten with an injectable backend and clock, so persistence is testable in Node.
- Robust baseline spread is floored at 4% of the median; without it three near-identical
  values produced absurd z-scores.
- Sensor changes collapse into one card instead of one per metric.
- Emergency numbers are localised with an override field and a visible caveat.
- Documentation now matches reality: the test count, the suite list and the network
  behaviour are asserted rather than described.

### Removed

- **Face and eye check-in.** It was the only component loading a third-party model from
  a CDN, so it could never work offline, and it was the weakest measurement in the
  battery. Removing it made the "no network calls" claim true.
- **External clinical link** to an ephemeral sandbox host; BE-FAST is now a first-class
  screen inside the app.
- **Three unshipped side-products** (`ccc`, `game`, `readcheck`) that were never wired
  into the shell.
- **Multi-language packs.** This build is English only; the dictionary remains a single
  object so a locale can be added without touching a component.

### Fixed

- Index no longer appears complete when half the model is missing.
- Modal claimed `aria-modal` without trapping focus; it now traps, closes on Escape and
  restores focus.
- Hidden form errors were visible because a class rule overrode `[hidden]`.
- The daily reminder, notification permission and consent state are now consistent and
  documented as "while the app is open" rather than implied background push.
- The blank escalation form is rejected instead of returning "routine".
