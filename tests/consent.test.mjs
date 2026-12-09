import test from "node:test";
import assert from "node:assert/strict";

import {
  createGrant,
  ensureSharing,
  grantState,
  listGrants,
  makeAccessCode,
  openGrant,
  registerProvider,
  revokeGrant,
  scopesForRole,
  setProviderStatus,
  verifyAudit,
  auditEntries
} from "../src/domain/consent.js";
import { migrate } from "../src/core/storage.js";

const NOW = Date.UTC(2026, 11, 9, 8, 0, 0);

function doc() {
  return {
    summary: {
      index: 61,
      coverage: 0.5,
      partial: true,
      domains: { heart: { value: 31, coverage: 0.56 } },
      factors: { sleep: { value: 80, n: 3 } }
    },
    logs: { "2026-12-09": { sleepH: 7 } },
    checks: [{ ts: NOW, condition: "stroke", level: "emergency" }],
    sessions: [{ ts: NOW, metrics: { tapRate: 5.2 } }],
    plan: { focus: "sleep" },
    events: []
  };
}

function verifiedProvider(target, role = "clinician", type = "clinic") {
  const result = registerProvider(
    target,
    { name: "Kota Kinabalu Clinic", type, role, registrationId: "MMC-12345", contact: "desk@example.org" },
    NOW
  );
  assert.ok(result.ok);
  setProviderStatus(target, result.provider.id, "verified", NOW);
  return result.provider;
}

test("a provider cannot be granted anything before it is verified", () => {
  const d = doc();
  const registered = registerProvider(d, { name: "Clinic A", type: "clinic", role: "clinician", registrationId: "X-1" }, NOW);
  const grant = createGrant(d, { providerId: registered.provider.id, scopes: ["summary"], purpose: "review", days: 7 }, NOW);
  assert.equal(grant.ok, false);
  assert.equal(grant.error, "provider_not_verified");
});

test("registration refuses an incomplete provider record", () => {
  const d = doc();
  assert.equal(registerProvider(d, { name: "", type: "clinic", role: "clinician", registrationId: "X" }, NOW).error, "provider_name_required");
  assert.equal(registerProvider(d, { name: "Clinic", type: "spa", role: "clinician", registrationId: "X" }, NOW).error, "provider_type_required");
  assert.equal(registerProvider(d, { name: "Clinic", type: "clinic", role: "janitor", registrationId: "X" }, NOW).error, "provider_role_required");
  assert.equal(registerProvider(d, { name: "Clinic", type: "clinic", role: "clinician", registrationId: "" }, NOW).error, "provider_registration_required");
});

test("an insurer reviewer can never be handed factor, sensor or escalation scopes", () => {
  const d = doc();
  const provider = verifiedProvider(d, "insurer_reviewer", "insurer");

  assert.deepEqual(scopesForRole("insurer_reviewer"), ["summary", "domains"]);

  const grant = createGrant(
    d,
    { providerId: provider.id, scopes: ["summary", "factors", "sensors", "checks"], purpose: "cover review", days: 7 },
    NOW
  );
  assert.ok(grant.ok);
  assert.deepEqual(grant.grant.scopes, ["summary", "domains"].filter((s) => grant.grant.scopes.includes(s)));

  const payload = openGrant(d, grant.grant.code, "insurer_reviewer", NOW).payload;
  assert.ok(payload.includes.summary);
  assert.equal(payload.includes.factors, undefined, "factors were never permitted for this role");
  assert.equal(payload.factors, undefined);
  assert.equal(payload.sensors, undefined);
});

test("a grant needs a scope, a purpose and an expiry", () => {
  const d = doc();
  const provider = verifiedProvider(d);
  assert.equal(createGrant(d, { providerId: provider.id, scopes: [], purpose: "review", days: 7 }, NOW).error, "scopes_required");
  assert.equal(createGrant(d, { providerId: provider.id, scopes: ["summary"], purpose: "  ", days: 7 }, NOW).error, "purpose_required");
  assert.equal(createGrant(d, { providerId: provider.id, scopes: ["summary"], purpose: "review", days: 0 }, NOW).error, "expiry_required");
});

test("an expired grant is refused and the refusal is written to the audit trail", () => {
  const d = doc();
  const provider = verifiedProvider(d);
  const grant = createGrant(d, { providerId: provider.id, scopes: ["summary"], purpose: "review", days: 1, maxViews: 3 }, NOW).grant;

  const later = NOW + 2 * 86400000;
  const opened = openGrant(d, grant.code, "clinician", later);
  assert.equal(opened.ok, false);
  assert.equal(opened.reason, "grant_expired");

  const actions = ensureSharing(d).audit.map((a) => a.action);
  assert.ok(actions.includes("open_refused:grant_expired"));
});

test("a view limit is enforced and counted", () => {
  const d = doc();
  const provider = verifiedProvider(d);
  const grant = createGrant(d, { providerId: provider.id, scopes: ["summary"], purpose: "review", days: 7, maxViews: 2 }, NOW).grant;

  assert.ok(openGrant(d, grant.code, "clinician", NOW).ok);
  assert.ok(openGrant(d, grant.code, "clinician", NOW).ok);
  const third = openGrant(d, grant.code, "clinician", NOW);
  assert.equal(third.ok, false);
  assert.equal(third.reason, "grant_views_used");
});

test("revocation takes effect immediately", () => {
  const d = doc();
  const provider = verifiedProvider(d);
  const grant = createGrant(d, { providerId: provider.id, scopes: ["summary"], purpose: "review", days: 7, maxViews: 5 }, NOW).grant;

  assert.ok(openGrant(d, grant.code, "clinician", NOW).ok);
  revokeGrant(d, grant.id, "changed my mind", NOW);
  const after = openGrant(d, grant.code, "clinician", NOW);
  assert.equal(after.ok, false);
  assert.equal(after.reason, "grant_revoked");

  const state = grantState(listGrants(d)[0], NOW);
  assert.equal(state.ok, false);
});

test("the shared payload carries only granted sections and never the raw log", () => {
  const d = doc();
  const provider = verifiedProvider(d);
  const grant = createGrant(d, { providerId: provider.id, scopes: ["summary", "domains"], purpose: "review", days: 7 }, NOW).grant;

  const payload = openGrant(d, grant.code, "clinician", NOW).payload;
  assert.ok(payload.includes.summary);
  assert.ok(payload.includes.domains);
  assert.equal(payload.logs, undefined, "raw daily entries are never part of a share");
  assert.equal(payload.includes.factors, undefined);
  assert.equal(payload.disclaimer, "wellness_only");
});

test("the audit chain verifies and detects an altered entry", () => {
  const d = doc();
  const provider = verifiedProvider(d);
  const grant = createGrant(d, { providerId: provider.id, scopes: ["summary"], purpose: "review", days: 7 }, NOW).grant;
  openGrant(d, grant.code, "clinician", NOW);

  assert.deepEqual(verifyAudit(d), { ok: true, count: ensureSharing(d).audit.length });
  assert.ok(auditEntries(d).length >= 3);

  const audit = ensureSharing(d).audit;
  audit[1].detail = "something else";
  const broken = verifyAudit(d);
  assert.equal(broken.ok, false);
  assert.equal(broken.reason, "entry_altered");
});

test("an unknown access code is refused and logged without leaking anything", () => {
  const d = doc();
  const result = openGrant(d, "ZZZZ-ZZZZ", "stranger", NOW);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "code_unknown");
  assert.equal(result.payload, undefined);
  assert.ok(ensureSharing(d).audit.some((a) => a.action === "open_refused:code_unknown"));
});

test("access codes are readable and unique enough to hand over", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) seen.add(makeAccessCode(`seed-${i}`));
  assert.ok(seen.size > 190, "codes should not collide in normal use");
  for (const code of seen) assert.match(code, /^[0-9A-F]{4}-[0-9A-F]{4}$/);
});

test("the sharing record survives a save and reload", () => {
  const doc = {
    logs: { "2026-12-09": { sleepH: 7 } },
    sessions: [],
    checks: [],
    events: [],
    profile: {},
    settings: {},
    consent: {}
  };
  const provider = verifiedProvider(doc);
  createGrant(doc, { providerId: provider.id, scopes: ["summary"], purpose: "review", days: 7 }, NOW);

  const reloaded = migrate(JSON.parse(JSON.stringify(doc)));
  assert.ok(reloaded.sharing, "the sharing record must not be dropped on read");
  assert.equal(reloaded.sharing.providers.length, 1);
  assert.equal(reloaded.sharing.grants.length, 1);
  assert.ok(reloaded.sharing.audit.length >= 3);
  assert.equal(reloaded.sharing.grants[0].code, doc.sharing.grants[0].code);
});

test("registering the same organisation twice does not duplicate it", () => {
  const doc = { logs: {}, sessions: [], checks: [], events: [] };
  const first = registerProvider(doc, { name: "Clinic A", type: "clinic", role: "clinician", registrationId: "R-1" }, NOW);
  const second = registerProvider(doc, { name: "clinic a", type: "clinic", role: "clinician", registrationId: "R-1" }, NOW);
  assert.ok(first.ok && second.ok);
  assert.equal(second.existing, true);
  assert.equal(ensureSharing(doc).providers.length, 1);
});

test("a granted summary reflects the record instead of an empty cache", () => {
  const doc = {
    logs: { "2026-12-09": { sleepH: 7, moveMin: 30, bpSys: 148, bpDia: 93 } },
    sessions: [],
    checks: [],
    events: []
  };
  const provider = verifiedProvider(doc);
  const grant = createGrant(doc, { providerId: provider.id, scopes: ["summary"], purpose: "review", days: 7 }, NOW).grant;
  const payload = openGrant(doc, grant.code, "clinician", NOW).payload;
  assert.ok(payload.summary.coverage > 0, "coverage must be derived, not read from a missing cache");
});

test("a share can be revoked even after its view limit is used up", () => {
  const doc = { logs: {}, sessions: [], checks: [], events: [] };
  const provider = verifiedProvider(doc);
  const grant = createGrant(doc, { providerId: provider.id, scopes: ["summary"], purpose: "review", days: 7, maxViews: 1 }, NOW).grant;
  assert.ok(openGrant(doc, grant.code, "clinician", NOW).ok);
  assert.equal(grantState(grant, NOW).reason, "grant_views_used");

  // The owner must still be able to withdraw it.
  const revoked = revokeGrant(doc, grant.id, "withdrawn", NOW);
  assert.ok(revoked.ok);
  assert.equal(grantState(grant, NOW).reason, "grant_revoked");
});