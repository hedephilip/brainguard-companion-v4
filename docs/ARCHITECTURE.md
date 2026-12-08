# Architecture

## Shape

A static single-page application with no build step. The browser loads `index.html`, which loads one ES module (`src/ui/app.js`); that module imports everything else. There are no dependencies, no bundler, no transpiler and no polyfills.

```text
index.html
  └── src/ui/app.js            boot, router, nav, first run, lock gate, reminders
        ├── src/ui/i18n.js     one English dictionary + t()
        ├── src/ui/components.js   esc, card, modal, toast, ring, radar, spark
        ├── src/core/storage.js    document, migration, quota, checks, lock/unlock
        │     └── src/core/crypto.js   PBKDF2 + AES-GCM, fingerprints
        ├── src/ui/views-core.js   today, log, trends, plan
        │     ├── src/domain/scoring.js   factors, domains, index, baselines
        │     ├── src/domain/insights.js  14 rules, provenance, diff
        │     └── src/domain/plan.js      weekly action selection
        ├── src/ui/views-check.js  check, first aid, emergency
        │     ├── src/domain/triage.js    four evaluators, handover cards
        │     └── src/domain/firstaid.js  procedures, communication board, numbers
        ├── src/ui/views-clinic.js case queue, review, notes, import/export
        └── src/ui/views-more.js   report, privacy, lock screen
              └── src/report/pdf.js  hand-written PDF 1.4 writer
```

## Layering rules

**`core` and `domain` never touch the DOM.** They are importable in Node, which is why 104 tests run without a browser or a headless harness. `tests/static.test.mjs` asserts that no module-scope `document.` assignment exists in those folders.

**Views are pure functions of state.** Each returns `{ html, mount(root) }`. The router assigns `innerHTML` and then calls `mount`, so all event wiring happens after the nodes exist and no view holds a reference to a detached element.

**The store is the only mutable state.** Views read it, mutate through methods (`upsertLog`, `addCheck`, `setPlan`), and re-render. There is no observable layer and no reactive graph; a render is a full re-render of one route, which is cheap at this size and impossible to leave stale.

## Scoring pipeline

```text
logs (30-day window)
  └── per-factor scorers (0-100, or null when unanswered)
        └── domain aggregation (weighted mean over *answered* factors only)
              ├── coverage = sum of domain weights that produced a value
              └── index = weighted mean over covered domains, divided by covered weight

sessions (all)
  └── robust z per metric against pre-existing values (median / MAD, spread floored at 4%)
        └── motion domain score = 100 - 15|z|, averaged across measurable metrics
```

Two deliberate choices:

- **Dividing by covered weight** means an index built from two domains is not depressed by the three that are missing. The UI compensates by showing coverage and stamping the ring `PARTIAL` below 80%.
- **Flooring the MAD at 4% of the median** prevents three near-identical baseline values from manufacturing a ten-sigma event out of a small wobble. Without it, the change detector is a random number generator.

## Insight rules

Fourteen rules in `src/domain/insights.js`, each a documented threshold over the user's own data:

| Rule | Fires when | Severity |
|---|---|---|
| `bp_crisis` | SBP ≥ 180 or DBP ≥ 120 | urgent |
| `bp_high` | SBP ≥ 140 or DBP ≥ 90 | act |
| `sleep_short` | 7-day mean < 6.5 h | act / watch |
| `move_low` | 7-day total < 150 min, ≥ 3 days logged | act / watch |
| `pattern_sleep_move` | ≥ 2 weeks with both short sleep and low movement, ≥ 5 days each | watch |
| `stress_high` | 7-day mean ≥ 7/10 | watch |
| `mood_low` | ≥ 5 of 7 days at 2/5 or below | act |
| `connect_low` | ≥ 4 of 7 days rare or never | watch |
| `smoke_daily` | latest = daily | act |
| `alcohol_high` | latest = high | watch |
| `hear_trouble` | latest = yes | watch |
| `vision_trouble` | latest = yes | watch |
| `sensor_change` | \|z\| ≥ 2 now **and** ≥ 1.5 prior, same sign, ≥ 4 sessions | act / watch |
| `steady` | nothing fired and ≥ 3 days logged | good |

Every card carries a provenance object with the ruleset id, version, threshold and basis. `verified` is `false` and `guideline` is `null` — the shorthands have not been checked against primary sources, and an empty slot is honest where an invented citation is not.

The sensor rule collapses all changing metrics into **one** card. Five cards would read as five separate diseases; the finding is "something moved, re-test".

## Escalation checks

`src/domain/triage.js` holds four evaluators that answer one question: emergency now, today, or routine. They are conservative by construction — a single FAST sign is an emergency, jaundice in the first 24 hours of life is an emergency, vomiting with high glucose is an emergency.

Evaluators are pure and take a plain answer object, so they are tested exhaustively. A blank form is rejected in the view rather than evaluated: silence is not a negative finding, and "routine" from an unanswered form would be a dangerous default.

## PDF generation

`src/report/pdf.js` writes PDF 1.4 by hand: a `Doc` class tracks a cursor, wraps text against an approximate Helvetica width, paginates, and draws rules and tables; `assemble()` builds the object table, computes byte offsets, writes the xref and trailer. Fonts are base-14 (`Helvetica`, `Helvetica-Bold`), which keeps the file self-contained at roughly 8 KB and requires Latin-1 sanitisation of all strings.

The report footer carries a SHA-256 fingerprint of the exported JSON, so two copies can be compared without opening either.

## Offline behaviour

`sw.js` precaches 25 same-origin files under a versioned cache name, installs with `skipWaiting`, claims clients on activate, and serves cache-first with a network update. Because the app makes no cross-origin requests, the offline experience is the whole product rather than a degraded version of it. `tests/sw-manifest.test.mjs` fails the build if a cached path disappears from disk or a shell import is not cached.

## Deliberate omissions

- **No face/eye test.** It was the only component requiring a CDN, so it could never work offline, and it was the weakest signal in the battery. Cutting it removed the product's only network dependency.
- **No backend, no sync.** Multi-clinician access needs authentication, an audit trail and a data-processing agreement. Half of that is worse than none.
- **No push notifications.** The reminder fires while the app is open. A background reminder requires a server, and a server changes the threat model completely.
- **No charting library.** The ring, radar and sparklines are ~90 lines of SVG. A dependency would be larger than the feature.
