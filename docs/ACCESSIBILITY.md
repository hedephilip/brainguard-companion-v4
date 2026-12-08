# Accessibility

Target: **WCAG 2.2 AA** for the interface, with the two constraints that matter for this audience — one-handed use after a stroke, and reduced fine motor control.

## Implemented

| Requirement | Implementation |
|---|---|
| 1.3.1 Info and relationships | Landmarks (`aside`, `nav`, `main`, `header`, `footer`), one `h1` per route, `fieldset`/`legend` for grouped inputs, `dl` for label/value pairs |
| 1.4.1 Use of colour | Severity is always text plus icon plus colour; the radar carries an `aria-label` listing every value |
| 1.4.3 Contrast | Tokens are built on a 4.5:1 minimum for body text in both themes |
| 1.4.4 Resize | No fixed heights on text containers; layout is grid-based and reflows to 320 px |
| 1.4.10 Reflow | No horizontal scrolling at 320 px on any route (verified at 390 px in the browser pass) |
| 1.4.11 Non-text contrast | Controls, borders and focus rings meet 3:1 against their background |
| 2.1.1 Keyboard | Every action is a `button`, `a`, `input` or `select`; nothing is click-only |
| 2.1.2 No keyboard trap | The modal traps Tab by design and releases it on Escape or close — with focus restored |
| 2.4.1 Bypass blocks | Skip link is the first focusable element |
| 2.4.3 Focus order | DOM order matches visual order; the router moves focus to `main` after navigation |
| 2.4.7 Focus visible | `:focus-visible` ring on every interactive element, 3 px, high contrast |
| 2.5.5 Target size | Primary controls are ≥ 40 px; the tap pad is 140 px; the emergency call button is 56 px |
| 2.5.8 Target spacing | 8 px minimum between adjacent controls |
| 3.2.2 On input | No control changes context on change; forms submit explicitly |
| 3.3.1 Error identification | Field errors are text, tied by `aria-describedby`; the check form refuses blank submission with a visible message |
| 3.3.2 Labels | Every input has a `<label for>` or `aria-label`; icon-only buttons all carry `aria-label` |
| 4.1.2 Name, role, value | `role="switch"` + `aria-checked` on toggles, `role="radiogroup"` + `aria-checked` on segmented controls |
| 4.1.3 Status messages | Toasts are `role="status"` with `aria-live="polite"` and `aria-atomic` |

## Motion and theme

- `prefers-reduced-motion` collapses all transitions and animations to 0.001 ms.
- `prefers-color-scheme` sets the default theme; an explicit choice overrides it in both directions and persists.
- `forced-colors: active` gives borders to cards and buttons and exempts severity dots from colour forcing.

## The stroke-specific decisions

These are not WCAG requirements; they come from the population the app is for.

1. **One action per screen region.** Nothing important sits behind a hover or a long press.
2. **No time-limited input.** The only clock is a stopwatch the user starts.
3. **Big targets, generous spacing.** Tap pad 140 px, segmented controls 34–42 px, primary buttons 40–56 px.
4. **The emergency number is one tap away from every screen** — a persistent button in the desktop sidebar and a top-bar button on mobile.
5. **The communication board** gives sixteen large phrases, each tappable to display in 26 px type and speakable on tap.
6. **Text-first errors.** Nothing depends on a red border alone.

## Known gaps

- **No screen-reader regression suite.** Landmarks, names and live regions are asserted statically in `tests/static.test.mjs`, but no NVDA/VoiceOver script runs.
- **The radar chart is one image with a long label.** A screen reader hears the values as a sentence rather than exploring the shape. That is a reasonable compromise, not a solved problem.
- **No high-contrast explicit theme.** Forced-colors mode is honoured, but there is no in-app "maximum contrast" toggle.
- **No text-size control.** Browser zoom works; there is no in-app scale.
- **Focus after re-render** moves to `main`, which is predictable but not ideal for a single-card update — a live region announcement would be better.
