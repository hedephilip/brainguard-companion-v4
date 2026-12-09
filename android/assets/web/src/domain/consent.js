/* BrainGuard Companion — consent, sharing and audit.
 *
 * This build has no server. Everything here runs on the device, so nothing is
 * transmitted anywhere: a "share" produces a local pack plus an access code that
 * a provider seat on this same device can open. That limitation is stated in the
 * interface rather than hidden, because implying a real hospital or insurer
 * connection would be a false claim about where health data went.
 *
 * Rules this module enforces:
 *   - No grant without an explicit scope list and a purpose.
 *   - Scopes are capped by the provider's role, so an insurer reviewer cannot be
 *     handed factors, sensor traces or escalation history.
 *   - Grants expire, can be revoked, and can be limited to a number of views.
 *   - Every issue, open, refusal and revocation is appended to a hash-chained
 *     audit log, so a later edit to history is detectable.
 */

import { summarize } from "./scoring.js";
import { dayKey } from "../core/storage.js";

export const PROVIDER_TYPES = ["clinic", "hospital", "insurer"];

export const ROLES = ["clinician", "care_coordinator", "insurer_reviewer"];

export const SCOPES = [
  "summary",
  "domains",
  "factors",
  "flags",
  "checks",
  "sensors",
  "plan"
];

/* Data minimisation starts here: a role can only ever receive these scopes. */
const ROLE_SCOPES = {
  clinician: ["summary", "domains", "factors", "flags", "checks", "sensors", "plan"],
  care_coordinator: ["summary", "domains", "factors", "plan"],
  insurer_reviewer: ["summary", "domains"]
};

export function scopesForRole(role) {
  return (ROLE_SCOPES[role] || []).slice();
}

export function scopeAllowedForRole(role, scope) {
  return (ROLE_SCOPES[role] || []).includes(scope);
}

export function defaultSharing() {
  return { providers: [], grants: [], audit: [] };
}

/* Kept lazy so an older stored document needs no migration step. */
export function ensureSharing(doc) {
  if (!doc.sharing || typeof doc.sharing !== "object") doc.sharing = defaultSharing();
  const sharing = doc.sharing;
  if (!Array.isArray(sharing.providers)) sharing.providers = [];
  if (!Array.isArray(sharing.grants)) sharing.grants = [];
  if (!Array.isArray(sharing.audit)) sharing.audit = [];
  return sharing;
}

/* ------------------------------------------------------------------ hashing */

function hash32(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/* A short, human-readable identifier. Not a security token: it gates a local
 * view, not a network resource. */
export function makeId(prefix, seed) {
  const base = hash32(`${prefix}:${seed}:${Math.random()}`);
  return `${prefix}-${base.slice(0, 4)}${base.slice(4, 8)}`;
}

export function makeAccessCode(seed) {
  const raw = hash32(`code:${seed}:${Math.random()}`) + hash32(`code2:${seed}:${Math.random()}`);
  return raw.slice(0, 4).toUpperCase() + "-" + raw.slice(4, 8).toUpperCase();
}

/* -------------------------------------------------------------- providers */

export function registerProvider(doc, input, now = Date.now()) {
  const sharing = ensureSharing(doc);
  const name = String(input.name || "").trim();
  const role = String(input.role || "");
  const type = String(input.type || "");
  const registrationId = String(input.registrationId || "").trim();

  if (name.length < 2) return { ok: false, error: "provider_name_required" };
  if (!PROVIDER_TYPES.includes(type)) return { ok: false, error: "provider_type_required" };
  if (!ROLES.includes(role)) return { ok: false, error: "provider_role_required" };
  if (registrationId.length < 3) return { ok: false, error: "provider_registration_required" };

  const existing = sharing.providers.find(
    (p) => p.name.toLowerCase() === name.toLowerCase() && p.registrationId === registrationId
  );
  if (existing) return { ok: true, provider: existing, existing: true };

  const provider = {
    id: makeId("prv", name + registrationId),
    name,
    type,
    role,
    registrationId,
    contact: String(input.contact || "").trim(),
    region: String(input.region || "").trim(),
    status: "pending",
    /* Named for what it is. Nothing here checks a registry or a licence. */
    verificationMethod: "local-record-review",
    createdAt: now,
    verifiedAt: null
  };
  sharing.providers.push(provider);
  appendAudit(sharing, { action: "provider_registered", actor: "user", detail: `${name} (${role})`, at: now });
  return { ok: true, provider };
}

export function setProviderStatus(doc, providerId, status, now = Date.now()) {
  const sharing = ensureSharing(doc);
  if (!["pending", "verified", "suspended"].includes(status)) return { ok: false, error: "bad_status" };
  const provider = sharing.providers.find((p) => p.id === providerId);
  if (!provider) return { ok: false, error: "provider_missing" };
  provider.status = status;
  provider.verifiedAt = status === "verified" ? now : null;
  appendAudit(sharing, {
    action: status === "verified" ? "provider_verified" : status === "suspended" ? "provider_suspended" : "provider_pending",
    actor: "user",
    detail: provider.name,
    at: now
  });
  return { ok: true, provider };
}

export function listProviders(doc) {
  return ensureSharing(doc).providers.slice().sort((a, b) => a.name.localeCompare(b.name));
}

/* ------------------------------------------------------------------ grants */

export function createGrant(doc, input, now = Date.now()) {
  const sharing = ensureSharing(doc);
  const provider = sharing.providers.find((p) => p.id === input.providerId);
  if (!provider) return { ok: false, error: "provider_missing" };
  if (provider.status !== "verified") return { ok: false, error: "provider_not_verified" };

  const requested = Array.isArray(input.scopes) ? input.scopes : [];
  if (!requested.length) return { ok: false, error: "scopes_required" };

  const allowed = scopesForRole(provider.role);
  const scopes = requested.filter((s) => SCOPES.includes(s) && allowed.includes(s));
  if (!scopes.length) return { ok: false, error: "scopes_not_permitted_for_role" };

  const purpose = String(input.purpose || "").trim();
  if (purpose.length < 4) return { ok: false, error: "purpose_required" };

  const days = Math.min(90, Math.max(0, Number(input.days)));
  if (!Number.isFinite(days) || days <= 0) return { ok: false, error: "expiry_required" };

  const maxViews = Math.min(20, Math.max(1, Number(input.maxViews) || 1));

  const grant = {
    id: makeId("grn", provider.id + purpose),
    code: makeAccessCode(provider.id + purpose),
    providerId: provider.id,
    providerName: provider.name,
    role: provider.role,
    scopes,
    purpose,
    days,
    maxViews,
    views: 0,
    createdAt: now,
    expiresAt: now + days * 86400000,
    revokedAt: null,
    revokeReason: "",
    lastOpenedAt: null
  };
  sharing.grants.push(grant);
  appendAudit(sharing, {
    action: "grant_created",
    actor: "user",
    grantId: grant.id,
    detail: `${provider.name}: ${scopes.join(", ")} for ${days} day(s), max ${maxViews} view(s)`,
    at: now
  });
  return { ok: true, grant };
}

export function revokeGrant(doc, grantId, reason = "", now = Date.now()) {
  const sharing = ensureSharing(doc);
  const grant = sharing.grants.find((g) => g.id === grantId);
  if (!grant) return { ok: false, error: "grant_missing" };
  if (grant.revokedAt) return { ok: true, grant };
  grant.revokedAt = now;
  grant.revokeReason = String(reason || "").trim();
  appendAudit(sharing, {
    action: "grant_revoked",
    actor: "user",
    grantId: grant.id,
    detail: grant.revokeReason || "revoked by the record owner",
    at: now
  });
  return { ok: true, grant };
}

export function listGrants(doc) {
  return ensureSharing(doc)
    .grants.slice()
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function findGrantByCode(doc, code) {
  const wanted = String(code || "").trim().toUpperCase();
  return ensureSharing(doc).grants.find((g) => g.code === wanted) || null;
}

/* Refusal reasons are returned, never guessed at by the caller. */
export function grantState(grant, now = Date.now()) {
  if (!grant) return { ok: false, reason: "code_unknown" };
  if (grant.revokedAt) return { ok: false, reason: "grant_revoked" };
  if (now > grant.expiresAt) return { ok: false, reason: "grant_expired" };
  if (grant.views >= grant.maxViews) return { ok: false, reason: "grant_views_used" };
  return { ok: true, reason: "grant_active" };
}

export function openGrant(doc, code, actor = "provider", now = Date.now()) {
  const sharing = ensureSharing(doc);
  const grant = findGrantByCode(doc, code);
  const state = grantState(grant, now);

  if (!state.ok) {
    appendAudit(sharing, {
      action: `open_refused:${state.reason}`,
      actor,
      grantId: grant ? grant.id : "",
      detail: grant ? grant.providerName : "unknown code",
      at: now
    });
    return { ok: false, reason: state.reason };
  }

  grant.views += 1;
  grant.lastOpenedAt = now;
  appendAudit(sharing, {
    action: "grant_opened",
    actor,
    grantId: grant.id,
    detail: `${grant.providerName} opened ${grant.scopes.join(", ")} (view ${grant.views} of ${grant.maxViews})`,
    at: now
  });
  return { ok: true, grant, payload: buildSharePayload(doc, grant) };
}

/* -------------------------------------------------- minimisation and audit */

/* Only fields inside the granted scopes, and only what the role may see. This
 * is the single place a provider view gets its data from. */
export function buildSharePayload(doc, grant) {
  /* The stored document has no cached summary: it is derived from the logs. */
  const summary = summarize(doc, dayKey(Date.now()));
  const scopes = (grant.scopes || []).filter((s) => scopeAllowedForRole(grant.role, s));
  const payload = { scopes, generatedAt: Date.now(), includes: {} };

  if (scopes.includes("summary")) {
    payload.includes.summary = true;
    payload.summary = {
      index: summary.index == null ? null : summary.index,
      coverage: summary.coverage == null ? null : summary.coverage,
      partial: Boolean(summary.partial)
    };
  }
  if (scopes.includes("domains")) {
    payload.includes.domains = true;
    payload.domains = summary.domains || {};
  }
  if (scopes.includes("factors")) {
    payload.includes.factors = true;
    payload.factors = summary.factors || {};
  }
  if (scopes.includes("flags")) {
    payload.includes.flags = true;
    payload.flags = (doc.checks || []).length ? "available" : "none";
  }
  if (scopes.includes("checks")) {
    payload.includes.checks = true;
    payload.checks = (doc.checks || []).slice(-10).map((c) => ({
      ts: c.ts,
      condition: c.condition,
      level: c.level
    }));
  }
  if (scopes.includes("sensors")) {
    payload.includes.sensors = true;
    payload.sensors = (doc.sessions || []).slice(-10).map((s) => ({ ts: s.ts, metrics: s.metrics }));
  }
  if (scopes.includes("plan")) {
    payload.includes.plan = true;
    payload.plan = doc.plan || null;
  }

  payload.disclaimer = "wellness_only";
  return payload;
}

/* Hash-chained so an edit to an older entry breaks verification. */
export function appendAudit(sharing, entry) {
  const audit = sharing.audit;
  const prev = audit.length ? audit[audit.length - 1].hash : "genesis";
  const body = {
    seq: audit.length + 1,
    at: entry.at,
    action: entry.action,
    actor: entry.actor || "user",
    grantId: entry.grantId || "",
    detail: entry.detail || "",
    prevHash: prev
  };
  body.hash = hash32(JSON.stringify(body));
  audit.push(body);
  return body;
}

export function verifyAudit(doc) {
  const audit = ensureSharing(doc).audit;
  let prev = "genesis";
  for (let i = 0; i < audit.length; i += 1) {
    const entry = audit[i];
    const recomputed = hash32(
      JSON.stringify({
        seq: entry.seq,
        at: entry.at,
        action: entry.action,
        actor: entry.actor,
        grantId: entry.grantId,
        detail: entry.detail,
        prevHash: entry.prevHash
      })
    );
    if (entry.prevHash !== prev) return { ok: false, at: entry.seq, reason: "chain_broken" };
    if (entry.hash !== recomputed) return { ok: false, at: entry.seq, reason: "entry_altered" };
    prev = entry.hash;
  }
  return { ok: true, count: audit.length };
}

export function auditEntries(doc) {
  return ensureSharing(doc).audit.slice().reverse();
}
