/* BrainGuard Companion — consent-based sharing and the provider seat.
 *
 * Two views live here: the record owner's consent desk, and a provider seat that
 * has to be registered, recorded and matched to a grant before it can read
 * anything. Access is enforced in src/domain/consent.js; this file only collects
 * input and renders what the domain layer allows.
 *
 * There is no server in this build. The interface says so on both views rather
 * than implying a hospital or insurer connection that does not exist.
 */

import { t } from "./i18n.js";
import { card, pill, banner, esc, modal, toast, confirmDialog, fmtDateTime, empty, statusLine } from "./components.js";
import {
  PROVIDER_TYPES,
  SCOPES,
  auditEntries,
  createGrant,
  findGrantByCode,
  grantState,
  listGrants,
  listProviders,
  openGrant,
  registerProvider,
  revokeGrant,
  scopesForRole,
  setProviderStatus,
  verifyAudit
} from "../domain/consent.js";

const TYPE_LABEL = { clinic: "share_type_clinic", hospital: "share_type_hospital", insurer: "share_type_insurer" };
const ROLE_LABEL = { clinician: "share_role_clinician", care_coordinator: "share_role_coordinator", insurer_reviewer: "share_role_insurer" };
const SCOPE_LABEL = {
  summary: "share_scope_summary",
  domains: "share_scope_domains",
  factors: "share_scope_factors",
  flags: "share_scope_flags",
  checks: "share_scope_checks",
  sensors: "share_scope_sensors",
  plan: "share_scope_plan"
};

const typeLabel = (value) => t(TYPE_LABEL[value] || "share_type_unknown");
const roleLabel = (value) => t(ROLE_LABEL[value] || "share_role_unknown");
const scopeLabel = (value) => t(SCOPE_LABEL[value] || "share_scope_unknown");

function statusPill(status) {
  if (status === "verified") return pill(t("share_status_verified"), "ok");
  if (status === "suspended") return pill(t("share_status_suspended"), "warn");
  return pill(t("share_status_pending"), "info");
}

function grantPill(grant, now) {
  const state = grantState(grant, now);
  if (state.ok) return pill(t("share_grant_active"), "ok");
  if (state.reason === "grant_revoked") return pill(t("share_grant_revoked"), "warn");
  if (state.reason === "grant_expired") return pill(t("share_grant_expired"), "warn");
  return pill(t("share_grant_used"), "info");
}

function providerForm(ctx, onDone) {
  modal({
    title: t("share_add_provider"),
    body: `
      <p class="tag">${esc(t("share_provider_form_note"))}</p>
      <div class="field-grid">
        <label class="field"><span>${esc(t("share_field_name"))}</span>
          <input type="text" id="pvName" autocomplete="organization" required></label>
        <label class="field"><span>${esc(t("share_field_type"))}</span>
          <select id="pvType">${PROVIDER_TYPES.map((v) => `<option value="${v}">${esc(typeLabel(v))}</option>`).join("")}</select></label>
        <label class="field"><span>${esc(t("share_field_role"))}</span>
          <select id="pvRole">${Object.keys(ROLE_LABEL).map((v) => `<option value="${v}">${esc(roleLabel(v))}</option>`).join("")}</select></label>
        <label class="field"><span>${esc(t("share_field_registration"))}</span>
          <input type="text" id="pvReg" required><small>${esc(t("share_field_registration_hint"))}</small></label>
        <label class="field"><span>${esc(t("share_field_contact"))}</span>
          <input type="text" id="pvContact" autocomplete="off"></label>
      </div>
      <p class="status-line" id="pvStatus" role="status" aria-live="polite"></p>`,
    actions: [
      { label: t("cancel"), kind: "ghost" },
      {
        label: t("share_save_provider"),
        kind: "primary",
        onClick: (root) => {
          const result = registerProvider(ctx.store.get(), {
            name: root.querySelector("#pvName").value,
            type: root.querySelector("#pvType").value,
            role: root.querySelector("#pvRole").value,
            registrationId: root.querySelector("#pvReg").value,
            contact: root.querySelector("#pvContact").value
          });
          if (!result.ok) {
            root.querySelector("#pvStatus").textContent = t(`share_err_${result.error}`);
            return false;
          }
          ctx.store.save();
          toast(t(result.existing ? "share_provider_exists" : "share_provider_added"), result.existing ? "info" : "success");
          onDone();
          return true;
        }
      }
    ]
  });
}

/* ------------------------------------------------------------- owner view */

export function sharing(ctx) {
  const doc = ctx.store.get();
  const now = Date.now();
  const providers = listProviders(doc);
  const grants = listGrants(doc);
  const audit = auditEntries(doc);
  const integrity = verifyAudit(doc);
  const verified = providers.filter((p) => p.status === "verified");

  const providerRows = providers.length
    ? providers
        .map(
          (p) => `
      <tr>
        <td><strong>${esc(p.name)}</strong><br><span class="tag">${esc(typeLabel(p.type))} · ${esc(roleLabel(p.role))}</span></td>
        <td>${statusPill(p.status)}<br><span class="tag">${esc(p.registrationId)}</span></td>
        <td class="row-actions">
          ${
            p.status === "verified"
              ? `<button class="btn ghost sm" data-suspend="${esc(p.id)}">${esc(t("share_suspend"))}</button>`
              : `<button class="btn ghost sm" data-verify="${esc(p.id)}">${esc(t("share_mark_verified"))}</button>`
          }
        </td>
      </tr>`
        )
        .join("")
    : "";

  const grantRows = grants.length
    ? grants
        .map((g) => {
          const state = grantState(g, now);
          return `
      <tr>
        <td><strong>${esc(g.providerName)}</strong><br><span class="tag">${esc(g.purpose)}</span></td>
        <td><span class="code-chip">${esc(g.code)}</span><br><span class="tag">${esc(g.scopes.map(scopeLabel).join(", "))}</span></td>
        <td>${grantPill(g, now)}<br><span class="tag">${esc(t("share_views", { n: g.views, max: g.maxViews }))}</span></td>
        <td><span class="tag">${esc(fmtDateTime(g.expiresAt))}</span></td>
        <td class="row-actions">
          ${g.revokedAt ? "" : `<button class="btn ghost sm" data-revoke="${esc(g.id)}">${esc(t("share_revoke"))}</button>`}
        </td>
      </tr>`;
        })
        .join("")
    : "";

  const auditRows = audit.length
    ? audit
        .slice(0, 40)
        .map(
          (entry) => `
      <tr>
        <td>${entry.seq}</td>
        <td>${esc(fmtDateTime(entry.at))}</td>
        <td>${esc(t(`audit_${String(entry.action || "").split(":")[0]}`) || entry.action || "")}${String(entry.action || "").includes(":") ? `<br><span class="tag">${esc(String(entry.action).split(":")[1])}</span>` : ""}</td>
        <td>${esc(entry.detail)}</td>
        <td><span class="mono tag">${esc(entry.hash.slice(0, 8))}</span></td>
      </tr>`
        )
        .join("")
    : "";

  return {
    html: `
      <div class="stack">
        ${banner("info", `<strong>${esc(t("share_intro"))}</strong><p>${esc(t("share_local_note"))}</p>`)}

        <section class="card">
          <div class="card-head">
            <div><h2>${esc(t("share_providers_head"))}</h2><p>${esc(t("share_providers_sub"))}</p></div>
            <button class="btn sm" type="button" id="addProvider">${esc(t("share_add_provider"))}</button>
          </div>
          ${
            providers.length
              ? `<div class="table-wrap"><table class="data"><thead><tr><th>${esc(t("share_col_provider"))}</th><th>${esc(t("share_col_status"))}</th><th></th></tr></thead><tbody>${providerRows}</tbody></table></div>`
              : empty(t("share_no_providers"), t("share_no_providers_body"))
          }
        </section>

        <section class="card">
          <div class="card-head">
            <div><h2>${esc(t("share_new_grant"))}</h2><p>${esc(t("share_new_grant_sub"))}</p></div>
          </div>
          ${
            verified.length
              ? `<div class="field-grid">
                  <label class="field"><span>${esc(t("share_field_provider"))}</span>
                    <select id="grProvider">${verified.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} · ${esc(roleLabel(p.role))}</option>`).join("")}</select></label>
                  <label class="field"><span>${esc(t("share_field_purpose"))}</span>
                    <input type="text" id="grPurpose" placeholder="${esc(t("share_field_purpose_hint"))}"></label>
                  <label class="field"><span>${esc(t("share_field_days"))}</span>
                    <select id="grDays"><option value="1">1</option><option value="7" selected>7</option><option value="30">30</option><option value="90">90</option></select></label>
                  <label class="field"><span>${esc(t("share_field_views"))}</span>
                    <select id="grViews"><option value="1">1</option><option value="3" selected>3</option><option value="10">10</option></select></label>
                </div>
                <fieldset class="scope-set"><legend>${esc(t("share_field_scopes"))}</legend>
                  <p class="tag" id="scopeHint">${esc(t("share_scopes_hint"))}</p>
                  <div class="scope-row" id="scopeRow">
                    ${SCOPES.map(
                      (scope) => `<label class="choice"><input type="checkbox" value="${scope}" data-scope> <span>${esc(scopeLabel(scope))}</span></label>`
                    ).join("")}
                  </div>
                </fieldset>
                <div class="row-actions"><button class="btn" type="button" id="createGrant">${esc(t("share_create_grant"))}</button></div>
                <p class="status-line" id="grantStatus" role="status" aria-live="polite"></p>`
              : empty(t("share_need_verified"), t("share_need_verified_body"))
          }
        </section>

        <section class="card">
          <div class="card-head"><div><h2>${esc(t("share_grants_head"))}</h2><p>${esc(t("share_grants_sub"))}</p></div></div>
          ${grants.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>${esc(t("share_col_recipient"))}</th><th>${esc(t("share_col_code"))}</th><th>${esc(t("share_col_status"))}</th><th>${esc(t("share_col_expires"))}</th><th></th></tr></thead><tbody>${grantRows}</tbody></table></div>` : empty(t("share_no_grants"), t("share_no_grants_body"))}
        </section>

        <section class="card">
          <div class="card-head">
            <div><h2>${esc(t("share_audit_head"))}</h2><p>${esc(t("share_audit_sub"))}</p></div>
            ${integrity.ok ? pill(t("share_audit_ok", { n: integrity.count }), "ok") : pill(t("share_audit_broken"), "danger")}
          </div>
          ${audit.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>#</th><th>${esc(t("share_col_when"))}</th><th>${esc(t("share_col_action"))}</th><th>${esc(t("share_col_detail"))}</th><th>${esc(t("share_col_hash"))}</th></tr></thead><tbody>${auditRows}</tbody></table></div>` : empty(t("share_no_audit"), t("share_no_audit_body"))}
        </section>
      </div>`,
    mount(root) {
      const first = verified[0];
      const refresh = () => ctx.render();

      const addBtn = root.querySelector("#addProvider");
      if (addBtn) addBtn.addEventListener("click", () => providerForm(ctx, refresh));

      root.querySelectorAll("[data-verify]").forEach((btn) => {
        btn.addEventListener("click", () => {
          confirmDialog({
            title: t("share_verify_title"),
            body: t("share_verify_body"),
            okLabel: t("share_mark_verified"),
            danger: false,
            onOk: () => {
              setProviderStatus(ctx.store.get(), btn.getAttribute("data-verify"), "verified");
              ctx.store.save();
              toast(t("share_provider_verified"), "success");
              refresh();
            }
          });
        });
      });

      root.querySelectorAll("[data-suspend]").forEach((btn) => {
        btn.addEventListener("click", () => {
          setProviderStatus(ctx.store.get(), btn.getAttribute("data-suspend"), "suspended");
          ctx.store.save();
          toast(t("share_provider_suspended"), "info");
          refresh();
        });
      });

      root.querySelectorAll("[data-revoke]").forEach((btn) => {
        btn.addEventListener("click", () => {
          confirmDialog({
            title: t("share_revoke_title"),
            body: t("share_revoke_body"),
            okLabel: t("share_revoke"),
            onOk: () => {
              revokeGrant(ctx.store.get(), btn.getAttribute("data-revoke"), t("share_revoke_reason"));
              ctx.store.save();
              toast(t("share_revoked"), "warning");
              refresh();
            }
          });
        });
      });

      const providerSelect = root.querySelector("#grProvider");
      const scopeRow = root.querySelector("#scopeRow");
      const syncScopes = () => {
        if (!providerSelect || !scopeRow) return;
        const provider = verified.find((p) => p.id === providerSelect.value) || first;
        const allowed = scopesForRole(provider.role);
        scopeRow.querySelectorAll("input[data-scope]").forEach((input) => {
          const ok = allowed.includes(input.value);
          input.disabled = !ok;
          if (!ok) input.checked = false;
          input.closest(".choice").classList.toggle("is-off", !ok);
        });
        const hint = root.querySelector("#scopeHint");
        if (hint) {
          hint.textContent = t("share_role_cap", { role: roleLabel(provider.role), scopes: allowed.map(scopeLabel).join(", ") });
        }
      };
      if (providerSelect) providerSelect.addEventListener("change", syncScopes);
      syncScopes();

      const createBtn = root.querySelector("#createGrant");
      if (createBtn) {
        createBtn.addEventListener("click", () => {
          const status = root.querySelector("#grantStatus");
          const scopes = [...root.querySelectorAll("input[data-scope]:checked")].map((i) => i.value);
          const result = createGrant(ctx.store.get(), {
            providerId: providerSelect.value,
            scopes,
            purpose: root.querySelector("#grPurpose").value,
            days: Number(root.querySelector("#grDays").value),
            maxViews: Number(root.querySelector("#grViews").value)
          });
          if (!result.ok) {
            status.textContent = t(`share_err_${result.error}`);
            status.className = "status-line error";
            return;
          }
          ctx.store.save();
          status.textContent = t("share_grant_created", { code: result.grant.code });
          status.className = "status-line ok";
          toast(t("share_grant_created_toast", { code: result.grant.code }), "success");
          refresh();
        });
      }
    }
  };
}

/* ---------------------------------------------------------- provider seat */

export function providers(ctx) {
  const doc = ctx.store.get();
  const seat = listProviders(doc)[0] || null;
  const session = ctx.ui && ctx.ui.providerSession ? ctx.ui.providerSession : null;

  return {
    html: `
      <div class="stack">
        ${banner("warn", `<strong>${esc(t("prov_seat_title"))}</strong><p>${esc(t("prov_seat_note"))}</p>`)}

        ${
          seat
            ? `<section class="card">
                <div class="card-head">
                  <div><h2>${esc(t("prov_registered"))}</h2><p>${esc(t("prov_registered_sub"))}</p></div>
                  ${statusPill(seat.status)}
                </div>
                <dl class="dl">
                  <dt>${esc(t("share_field_name"))}</dt><dd>${esc(seat.name)}</dd>
                  <dt>${esc(t("share_field_type"))}</dt><dd>${esc(typeLabel(seat.type))}</dd>
                  <dt>${esc(t("share_field_role"))}</dt><dd>${esc(roleLabel(seat.role))}</dd>
                  <dt>${esc(t("share_field_registration"))}</dt><dd>${esc(seat.registrationId)}</dd>
                  <dt>${esc(t("share_col_status"))}</dt><dd>${esc(seat.status === "verified" ? t("share_status_verified") : t("share_status_pending"))}</dd>
                </dl>
              </section>`
            : `<section class="card">
                <div class="card-head"><div><h2>${esc(t("prov_register_title"))}</h2><p>${esc(t("prov_register_sub"))}</p></div></div>
                <div class="field-grid">
                  <label class="field"><span>${esc(t("share_field_name"))}</span><input type="text" id="seatName" required></label>
                  <label class="field"><span>${esc(t("share_field_type"))}</span>
                    <select id="seatType">${PROVIDER_TYPES.map((v) => `<option value="${v}">${esc(typeLabel(v))}</option>`).join("")}</select></label>
                  <label class="field"><span>${esc(t("share_field_role"))}</span>
                    <select id="seatRole">${Object.keys(ROLE_LABEL).map((v) => `<option value="${v}">${esc(roleLabel(v))}</option>`).join("")}</select></label>
                  <label class="field"><span>${esc(t("share_field_registration"))}</span><input type="text" id="seatReg" required><small>${esc(t("share_field_registration_hint"))}</small></label>
                </div>
                <div class="row-actions"><button class="btn" type="button" id="seatCreate">${esc(t("prov_register_action"))}</button></div>
                <p class="status-line" id="seatStatus" role="status" aria-live="polite"></p>
              </section>`
        }

        <section class="card">
          <div class="card-head"><div><h2>${esc(t("prov_access_title"))}</h2><p>${esc(t("prov_access_sub"))}</p></div></div>
          <div class="access-row">
            <label class="field"><span>${esc(t("share_col_code"))}</span><input type="text" id="accessCode" placeholder="ABCD-1234" autocomplete="off"></label>
            <button class="btn" type="button" id="openCode">${esc(t("prov_open"))}</button>
          </div>
          <p class="status-line" id="accessStatus" role="status" aria-live="polite"></p>
          <div id="accessBody"></div>
        </section>
      </div>`,
    mount(root) {
      const seatCreate = root.querySelector("#seatCreate");
      if (seatCreate) {
        seatCreate.addEventListener("click", () => {
          const status = root.querySelector("#seatStatus");
          const result = registerProvider(ctx.store.get(), {
            name: root.querySelector("#seatName").value,
            type: root.querySelector("#seatType").value,
            role: root.querySelector("#seatRole").value,
            registrationId: root.querySelector("#seatReg").value
          });
          if (!result.ok) {
            status.textContent = t(`share_err_${result.error}`);
            status.className = "status-line error";
            return;
          }
          ctx.store.save();
          toast(t(result.existing ? "share_provider_exists" : "share_provider_added"), result.existing ? "info" : "success");
          ctx.render();
        });
      }

      const openBtn = root.querySelector("#openCode");
      const accessStatus = root.querySelector("#accessStatus");
      const accessBody = root.querySelector("#accessBody");

      if (openBtn) {
        openBtn.addEventListener("click", () => {
          const code = root.querySelector("#accessCode").value;
          const current = listProviders(ctx.store.get())[0];
          const actor = current ? current.role : "unregistered";
          const result = openGrant(ctx.store.get(), code, actor);
          ctx.store.save();

          if (!result.ok) {
            accessStatus.textContent = t(`share_refuse_${result.reason}`);
            accessStatus.className = "status-line error";
            accessBody.innerHTML = "";
            return;
          }

          accessStatus.textContent = t("prov_access_ok");
          accessStatus.className = "status-line ok";
          accessBody.innerHTML = renderPayload(result.grant, result.payload);
        });
      }
    }
  };
}

function renderPayload(grant, payload) {
  const row = (label, value) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`;
  const domainRows = payload.domains
    ? Object.entries(payload.domains)
        .map(([key, value]) => `<tr><td>${esc(t(`d_${key}`))}</td><td>${value && value.value != null ? Math.round(value.value) : "—"}</td><td>${value && value.coverage != null ? Math.round(value.coverage * 100) + "%" : "—"}</td></tr>`)
        .join("")
    : "";

  return `
    <div class="share-pack">
      <h3>${esc(t("prov_pack_title"))}</h3>
      <dl class="dl">
        ${row(t("share_col_recipient"), grant.providerName)}
        ${row(t("share_field_purpose"), grant.purpose)}
        ${row(t("share_col_expires"), fmtDateTime(grant.expiresAt))}
        ${row(t("share_field_scopes"), grant.scopes.map(scopeLabel).join(", "))}
      </dl>
      ${
        payload.summary
          ? `<p class="big-metric">${payload.summary.index == null ? "—" : Math.round(payload.summary.index)}<span class="tag">/ 100</span></p>
             <p class="tag">${esc(t("t_coverage", { p: Math.round((payload.summary.coverage || 0) * 100) }))}${payload.summary.partial ? ` · ${esc(t("t_partial_badge"))}` : ""}</p>`
          : ""
      }
      ${domainRows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${esc(t("t_domains"))}</th><th>${esc(t("t_index"))}</th><th>${esc(t("t_coverage_head"))}</th></tr></thead><tbody>${domainRows}</tbody></table></div>` : ""}
      ${payload.checks && payload.checks.length ? `<ul class="plain">${payload.checks.map((c) => `<li>${esc(fmtDateTime(c.ts))} · ${esc(c.condition)} · ${esc(c.level)}</li>`).join("")}</ul>` : ""}
      ${payload.plan ? `<p>${esc(t("share_plan_included"))}</p>` : ""}
      ${banner("info", `<strong>${esc(t("share_pack_disclaimer"))}</strong>`)}
    </div>`;
}
