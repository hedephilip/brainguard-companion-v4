# Security and privacy

## Threat model

The asset is a single person's daily health entries on their own device. The realistic adversaries, in order of likelihood:

1. **Someone else holding the unlocked device** — a family member, a repair technician, a lost phone.
2. **Another script on the same origin** — a compromised dependency or an injected page sharing `localStorage`.
3. **A shared or synced browser profile** — a managed device, or cloud-synced browser storage.
4. **A backup file leaving in the clear** — sent over WhatsApp, emailed, dropped in a shared folder.

Not in scope: a server breach (there is no server), a nation-state attacker, or a compromised operating system. If the OS is compromised, client-side encryption of a document the app itself decrypts provides no protection.

## Controls

| Control | Implementation | Verified by |
|---|---|---|
| No network egress | No `fetch`, `XMLHttpRequest`, `WebSocket` or `sendBeacon`; no remote URLs in runtime files | `tests/static.test.mjs` |
| No third-party code | Zero dependencies, no CDN, no analytics, no fonts | `tests/sw-manifest.test.mjs`, `tools/verify.mjs` |
| Encryption at rest | PBKDF2-SHA256, 310,000 iterations → AES-256-GCM over the whole document | `tests/crypto.test.mjs`, `tests/storage.test.mjs` |
| Fresh randomness | 16-byte salt, 12-byte IV per encryption; identical plaintext produces different ciphertext | `tests/crypto.test.mjs` |
| Wrong passphrase fails closed | GCM authentication rejects tampering and wrong keys; no partial decrypt | `tests/crypto.test.mjs` |
| Plaintext removed on lock | `lock()` writes the envelope then deletes the plaintext key | `tests/storage.test.mjs` |
| Integrity of the export | SHA-256 fingerprint printed in the report footer | `tests/pdf.test.mjs` |
| Input confinement | Log entries are coerced to known fields; unknown keys are dropped on import | `tests/storage.test.mjs` |
| Markup safety | All interpolated text passes through `esc()`; no `innerHTML` receives raw user input | reviewed in `src/ui/components.js` |

## What encryption does not do

- **It does not protect a device that is asleep and unlocked** while the app is open. Lock is manual or on next load; there is no idle auto-lock.
- **It does not hide the existence of data.** A local-storage key with an encrypted blob is still visible.
- **It does not survive a forgotten passphrase.** There is no recovery code, no hint, no reset. The UI says this before the passphrase is set, and again next to the field.
- **It does not cover the PDF or the backup file.** Once exported, those are plaintext by design — a clinician cannot read ciphertext. The report is written for a person who is meant to read it.

## Data at rest, precisely

| Storage | Contents | Lifetime |
|---|---|---|
| `localStorage["brainguard.v4"]` | Whole document, JSON, plaintext when no passphrase is set | Until cleared, trimmed, or wiped |
| `localStorage["brainguard.v4.enc"]` | AES-GCM envelope only; plaintext key removed | Until unlocked |
| Browser cache | Static application files, no user data | Until cache is cleared |
| Microphone stream | Analysed frame by frame in memory, never written | Duration of the voice test |
| Motion stream | Reduced to RMS, path and jerk scalars | Duration of the balance test |

`logs`, `sessions`, `checks` and `plan` are the only places personal data lives.

## Consent

Consent is per sensor, default off, and recorded as an event so the change history survives:

- **Microphone** — required for the voice check-in only.
- **Motion** — required for the balance check-in only.
- **Notifications** — required for the daily reminder only.

The browser prompts on first use of each; the in-app toggle gates the feature before that prompt appears.

## Backup and export

The backup is a plain JSON file containing everything. That is a deliberate trade: a backup a clinician cannot open is not a backup. Users are told, in the Privacy screen and in this document, that the file is unencrypted once exported.

The clinician PDF contains only what the report prints: age band, sex, country, index and coverage, domain and factor scores, flagged items, recent checks and recent measured values. No name, no address, no free-text notes.

## Residual risks

1. **No auto-lock on idle.** A phone left open on a table is readable. Mitigation: the manual lock button and a passphrase; auto-lock is the next obvious addition.
2. **Cinician notes are stored unencrypted when no passphrase is set.** They are free text and may contain identifiers a clinician typed.
3. **`localStorage` is origin-scoped, not app-scoped.** Hosting this app on a domain that also serves other JavaScript exposes the data to that JavaScript. Host it alone.
4. **The service worker cache persists after "delete everything".** Wiping data clears the document, not the static shell — which contains no personal data, but is worth stating rather than implying a total wipe.
5. **Fingerprints are truncated to 12 hex characters** for readability. They detect accidental divergence, not deliberate forgery.

## Reporting

This is a personal project with no security contact process. If it is deployed for real patients, that gap — a disclosure channel, a response commitment, and a data-protection review — is a prerequisite, not a nice-to-have.
