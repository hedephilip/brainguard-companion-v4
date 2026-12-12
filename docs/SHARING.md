# Consent-based sharing

BrainGuard Companion can hand a selected slice of a wellness record to a clinic,
hospital or insurer. This document describes what that means in this build, what
it does **not** mean, and how the controls are enforced.

## What this build actually does

There is no server, no account system and no network call. A "share" produces:

1. a consent grant stored in the same local record as the health data;
2. a short access code;
3. a payload built only from the sections the grant names.

The **Provider seat** screen on the same device opens that code and renders the
payload. Nothing leaves the device, and the app never claims that a real clinic,
hospital or insurer received anything. The interface states this on both screens
rather than implying a connection that does not exist.

This is a demonstration of the access model — roles, scopes, expiry, view limits,
revocation and audit — not a production record exchange. A real deployment needs
a server, verified provider identity, transport encryption and a legal basis for
processing, none of which can be provided by a static offline app.

## Who can see what

Scopes are capped by role. The cap is applied when a grant is created *and* when
a payload is built, so a mistake in the interface cannot widen it.

| Role | Maximum scopes |
| --- | --- |
| Clinician | summary, domains, factors, flags, checks, sensors, plan |
| Care coordinator | summary, domains, factors, plan |
| Insurance reviewer | summary, domains |

Raw daily entries (`logs`) are never part of a share, at any role. The payload is
assembled in one function, `buildSharePayload()`, which is the only source a
provider view renders from.

## Controls

- **Explicit permission.** A grant needs a recipient, a purpose, a duration, a
  view limit and at least one scope. There is no default share.
- **Data minimisation.** Only ticked sections are included; unticked sections are
  absent from the payload rather than blanked.
- **Expiry.** 1–90 days. An expired grant is refused.
- **View limits.** 1–20 opens, counted per grant.
- **Revocation.** Takes effect immediately and is recorded. A revoked code is
  refused even if it has not expired and has views left.
- **Verification gate.** A provider must be recorded and marked verified before a
  grant can be created. Marking verified records *your own* review of the details
  entered; this app cannot check a licence or registry, and says so in the dialog.
- **Audit trail.** Every registration, verification, suspension, grant issue,
  open, refusal and revocation is appended with a sequence number, timestamp and
  hash over the previous entry. `verifyAudit()` recomputes the chain, so editing
  an older entry is detectable.

## States the interface distinguishes

| State | Meaning |
| --- | --- |
| Pending review | Recorded, not yet allowed to receive anything |
| Verified on this device | Your review recorded; grants may be created |
| Suspended | Cannot receive new grants; existing grants still respect their own state |
| Active | Within expiry and view limit, not revoked |
| Expired | Past its duration |
| View limit reached | Opens used up |
| Revoked | Withdrawn by the record owner |

Refusals are specific (`code_unknown`, `grant_expired`, `grant_revoked`,
`grant_views_used`) and each one is written to the audit trail.

## What this is not

- Not a diagnosis, not a medical device, not an insurance determination.
- Not a real identity or licence verification.
- Not a claim that a provider received, read or acted on anything.
- Wellness metrics only. The payload carries that disclaimer explicitly.

## Threat model and limits

The record is protected by whatever protects the device. Optional passphrase
encryption (AES-GCM, PBKDF2-SHA256) raises the bar if the device is shared or
lost; losing the passphrase loses the data. An access code is a local gate, not
a secret that survives an attacker who already has the device unlocked and the
record decrypted. None of this substitutes for a real record-exchange system with
server-side authorisation.
