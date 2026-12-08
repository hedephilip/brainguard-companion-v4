/* BrainGuard Companion — report, privacy, lock screen. */

import { t } from "./i18n.js";
import { card, pill, banner, esc, modal, toast, confirmDialog, fmtDateTime } from "./components.js";
import { summarize } from "../domain/scoring.js";
import { insights, RULESET } from "../domain/insights.js";
import { buildClinicalReport, downloadBytes } from "../report/pdf.js";
import { shortFingerprint } from "../core/crypto.js";
import { dayKey, shiftDays } from "../core/storage.js";

/* ----------------------------------------------------------------- report */

export function report(ctx) {
  const doc = ctx.store.get();
  const summary = summarize(doc, dayKey(Date.now()));
  const logs = ctx.store.lastNDays(28);
  const sessions = ctx.store.sessions();
  const flags = insights({ logs, sessions, today: dayKey(Date.now()) });
  const checks = ctx.store.checks();

  return {
    html: `
      <section class="card">
        <div class="card-head">
          <div><h2>${esc(t("rep_title"))}</h2><p>${esc(t("rep_intro"))}</p></div>
          <div style="display:flex;gap:var(--s-2)">
            <button class="btn small" type="button" id="dlPdf">${esc(t("rep_download"))}</button>
            <button class="btn ghost small" type="button" id="printBtn">${esc(t("rep_print"))}</button>
          </div>
        </div>

        ${summary.index == null ? banner("info", esc(t("rep_empty"))) : ""}

        <div style="display:flex;gap:var(--s-5);flex-wrap:wrap;margin-top:var(--s-4)">
          <div>
            <div class="tag">${esc(t("t_index"))}</div>
            <div class="metric"><span class="num">${summary.index == null ? "—" : Math.round(summary.index)}</span><span class="unit">/100</span></div>
          </div>
          <div>
            <div class="tag">${esc(t("t_coverage", { p: Math.round(summary.coverage * 100) }))}</div>
            <div class="metric"><span class="num">${Math.round(summary.coverage * 100)}</span><span class="unit">%</span></div>
          </div>
          <div>
            <div class="tag">${esc(t("cl_when"))}</div>
            <div class="metric"><span class="num" style="font-size:var(--fs-16)">${esc(fmtDateTime(Date.now()))}</span></div>
          </div>
        </div>

        <div class="dl" style="margin-top:var(--s-5)">
          <dt>${esc(t("rep_ruleset"))}</dt><dd>${esc(RULESET.id)} · ${esc(RULESET.version)}</dd>
          <dt>${esc(t("rep_fingerprint"))}</dt><dd id="fingerprint">…</dd>
          <dt>${esc(t("rep_checks"))}</dt><dd>${checks.length}</dd>
        </div>

        ${summary.partial ? `<div style="margin-top:var(--s-3)">${banner("warn", esc(t("rep_coverage_note")))}</div>` : ""}
        <div style="margin-top:var(--s-3)">${banner("danger", `<strong>${esc(t("rep_not_medical"))}</strong>`)}</div>
      </section>

      <section class="card">
        <div class="card-head"><h2>${esc(t("rep_flags"))}</h2></div>
        ${
          flags.length
            ? `<ul style="display:grid;gap:var(--s-2)">${flags
                .slice(0, 6)
                .map(
                  (item) =>
                    `<li style="display:flex;gap:var(--s-2);font-size:var(--fs-13)"><span class="sev-dot" style="margin-top:6px" aria-hidden="true"></span><span>${esc(t(item.titleKey, item.vars))}</span></li>`
                )
                .join("")}</ul>`
            : `<p style="color:var(--ink-3);font-size:var(--fs-13)">${esc(t("check_reason_none"))}</p>`
        }
      </section>`,
    mount(root) {
      const payload = ctx.store.exportString();
      shortFingerprint(payload).then((value) => {
        const node = root.querySelector("#fingerprint");
        if (node) node.textContent = value;
      });

      root.querySelector("#printBtn").addEventListener("click", () => window.print());

      root.querySelector("#dlPdf").addEventListener("click", async () => {
        const fresh = summarize(ctx.store.get(), dayKey(Date.now()));
        const fingerprint = await shortFingerprint(ctx.store.exportString());
        const { bytes } = buildClinicalReport({
          t,
          profile: ctx.store.get().profile,
          summary: fresh,
          insights: flags,
          sessions,
          checks,
          fingerprint,
          ruleset: RULESET.version,
          generatedAt: new Date()
        });
        downloadBytes(bytes, `brainguard-report-${new Date().toISOString().slice(0, 10)}.pdf`);
        toast(t("toast_exported"));
      });
    }
  };
}

/* ---------------------------------------------------------------- privacy */

export function privacy(ctx) {
  const doc = ctx.store.get();
  const stats = ctx.store.stats();
  const kb = Math.round(stats.bytes / 1024);
  const limitMb = Math.round(stats.limit / (1024 * 1024));
  const encrypted = ctx.store.hasEnvelope();

  return {
    html: `
      <section class="card">
        <div class="card-head"><div><h2>${esc(t("pv_title"))}</h2><p>${esc(t("pv_body"))}</p></div></div>
        <div style="display:flex;gap:var(--s-2);flex-wrap:wrap">
          ${pill(t("pv_no_network"), "ok")}
          ${pill(encrypted ? t("pv_encrypt") : t("local_only"), encrypted ? "ok" : "info")}
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2>${esc(t("pv_consent"))}</h2></div>
        ${switchRow("mic", t("pv_mic"), t("pv_mic_d"), doc.consent.mic)}
        ${switchRow("motion", t("pv_motion"), t("pv_motion_d"), doc.consent.motion)}
        ${switchRow("reminders", t("pv_reminders"), t("pv_reminders_d"), doc.consent.reminders)}
      </section>

      <section class="card">
        <div class="card-head"><div><h2>${esc(t("pv_encrypt"))}</h2><p>${esc(t("pv_encrypt_d"))}</p></div></div>
        <div style="display:flex;gap:var(--s-2);flex-wrap:wrap">
          <button class="btn" type="button" id="setPass">${esc(t("pv_set_pass"))}</button>
          ${encrypted ? "" : `<button class="btn ghost" type="button" id="lockNow">${esc(t("pv_lock_now"))}</button>`}
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2>${esc(t("pv_storage"))}</h2></div>
        <div class="dl">
          <dt>${esc(t("pv_used", { kb, limit: limitMb }))}</dt><dd>${Math.round(stats.ratio * 100)}%</dd>
          <dt>${esc(t("nav_log"))}</dt><dd>${stats.logs}</dd>
          <dt>${esc(t("nav_check"))}</dt><dd>${doc.checks.length}</dd>
        </div>
        ${stats.level !== "ok" ? `<div style="margin-top:var(--s-3)">${banner(stats.level === "critical" ? "danger" : "warn", esc(stats.level === "critical" ? t("pv_quota_crit") : t("pv_quota_warn")))}</div>` : ""}
        <div style="display:flex;gap:var(--s-2);flex-wrap:wrap;margin-top:var(--s-4)">
          <button class="btn ghost small" type="button" id="exp">${esc(t("pv_export"))}</button>
          <button class="btn ghost small" type="button" id="imp">${esc(t("pv_import"))}</button>
          <button class="btn ghost small" type="button" id="trim">${esc(t("pv_trim"))}</button>
          <button class="btn danger small" type="button" id="wipe">${esc(t("pv_delete"))}</button>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2>${esc(t("pv_arch"))}</h2></div>
        <p style="font-size:var(--fs-13);color:var(--ink-2)">${esc(t("pv_arch_body"))}</p>
        <p style="font-size:var(--fs-13);color:var(--ink-2);margin-top:var(--s-2)">${esc(t("pv_session"))}</p>
      </section>`,
    mount(root) {
      root.querySelectorAll("[data-consent]").forEach((button) => {
        button.addEventListener("click", () => {
          const key = button.getAttribute("data-consent");
          const next = button.getAttribute("aria-checked") !== "true";
          ctx.store.setConsent(key, next);
          button.setAttribute("aria-checked", String(next));
        });
      });

      root.querySelector("#setPass").addEventListener("click", () => {
        modal({
          title: t("pv_set_pass"),
          body: `<div class="field">
                   <label for="pass1">${esc(t("pv_set_pass"))}</label>
                   <input id="pass1" type="password" autocomplete="new-password" minlength="10">
                   <span class="hint">${esc(t("pv_pass_hint"))}</span>
                 </div>
                 <div class="field">
                   <label for="pass2">${esc(t("pv_set_pass"))} (repeat)</label>
                   <input id="pass2" type="password" autocomplete="new-password" minlength="10">
                 </div>
                 <div class="err" id="passErr" role="alert" hidden></div>
                 ${banner("warn", esc(t("pv_pass_warn")))}`,
          actions: [
            { label: t("cancel") },
            {
              label: t("pv_lock_now"),
              primary: true,
              onClick: async (dialog) => {
                const first = dialog.querySelector("#pass1").value;
                const second = dialog.querySelector("#pass2").value;
                const error = dialog.querySelector("#passErr");
                if (first.length < 10 || first !== second) {
                  error.hidden = false;
                  error.textContent = first.length < 10 ? t("pv_pass_hint") : "Passphrases do not match";
                  return false;
                }
                await ctx.store.lock(first);
                ctx.lockNow();
                return true;
              }
            }
          ]
        });
      });

      const lockButton = root.querySelector("#lockNow");
      if (lockButton) {
        lockButton.addEventListener("click", () => {
          modal({
            title: t("pv_lock_now"),
            body: `<div class="field"><label for="passL">${esc(t("pv_set_pass"))}</label>
                     <input id="passL" type="password" minlength="10" autocomplete="new-password">
                     <span class="hint">${esc(t("pv_pass_warn"))}</span></div>`,
            actions: [
              { label: t("cancel") },
              {
                label: t("pv_lock_now"),
                primary: true,
                onClick: async (dialog) => {
                  const value = dialog.querySelector("#passL").value;
                  if (value.length < 10) return false;
                  await ctx.store.lock(value);
                  ctx.lockNow();
                  return true;
                }
              }
            ]
          });
        });
      }

      root.querySelector("#exp").addEventListener("click", () => {
        const blob = new Blob([ctx.store.exportString()], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `brainguard-backup-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        toast(t("toast_exported"));
      });

      root.querySelector("#imp").addEventListener("click", () => {
        modal({
          title: t("pv_import"),
          body: `<div class="field"><label for="importField">${esc(t("pv_import"))}</label>
                   <textarea id="importField" placeholder='{"app":"BrainGuard Companion",...}'></textarea></div>`,
          actions: [
            { label: t("cancel") },
            {
              label: t("import"),
              primary: true,
              onClick: (dialog) => {
                try {
                  ctx.store.importString(dialog.querySelector("#importField").value);
                  toast(t("toast_imported"));
                  ctx.render();
                  return true;
                } catch {
                  toast(t("err_generic"));
                  return false;
                }
              }
            }
          ]
        });
      });

      root.querySelector("#trim").addEventListener("click", () => {
        const cutoff = shiftDays(dayKey(Date.now()), -365);
        const removed = ctx.store.trim(cutoff);
        toast(t("pv_trim_done", { n: removed }));
        ctx.render();
      });

      root.querySelector("#wipe").addEventListener("click", () => {
        confirmDialog({
          title: t("confirm_delete"),
          body: t("confirm_delete_body"),
          okLabel: t("delete"),
          onOk: () => {
            ctx.store.wipe();
            toast(t("toast_deleted"));
            ctx.go("today");
          }
        });
      });
    }
  };
}

function switchRow(key, title, description, checked) {
  return `
    <div class="switch">
      <div class="txt"><b>${esc(title)}</b><span>${esc(description)}</span></div>
      <button class="toggle" type="button" role="switch" aria-checked="${Boolean(checked)}"
              aria-label="${esc(title)}" data-consent="${esc(key)}"></button>
    </div>`;
}

/* ------------------------------------------------------------ lock screen */

export function lockScreen(ctx) {
  return {
    html: `
      <section class="card" style="max-width:420px;margin:var(--s-7) auto">
        <div class="card-head"><div><h2>${esc(t("lock_title"))}</h2><p>${esc(t("lock_body"))}</p></div></div>
        <form id="unlockForm">
          <div class="field">
            <label for="unlockPass">${esc(t("pv_set_pass"))}</label>
            <input id="unlockPass" type="password" autocomplete="current-password" autofocus>
            <span class="hint" id="unlockErr" hidden>${esc(t("pv_wrong_pass"))}</span>
          </div>
          <button class="btn" type="submit">${esc(t("lock_button"))}</button>
        </form>
      </section>`,
    mount(root) {
      const form = root.querySelector("#unlockForm");
      const error = root.querySelector("#unlockErr");
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const value = root.querySelector("#unlockPass").value;
        try {
          await ctx.store.unlock(value);
          toast(t("toast_unlocked"));
          ctx.unlockApp();
        } catch {
          error.hidden = false;
          root.querySelector("#unlockPass").value = "";
        }
      });
    }
  };
}
