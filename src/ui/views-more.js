/* BrainGuard Companion — report, privacy, lock screen. */

import { t } from "./i18n.js";
import { card, pill, banner, esc, modal, toast, confirmDialog, fmtDateTime, setBusy } from "./components.js";
import { summarize } from "../domain/scoring.js";
import { insights, RULESET } from "../domain/insights.js";
import { buildClinicalReport, clinicalReportModel, downloadBytes } from "../report/pdf.js";
import { shortFingerprint } from "../core/crypto.js";
import { dayKey, shiftDays } from "../core/storage.js";

/* ----------------------------------------------------------------- report */

/* Print and download have to agree. Both are rendered from clinicalReportModel,
 * so a section switched off in the builder is absent from paper as well as from
 * the file. Printing the on-screen DOM could never do that: the domains, factor
 * and escalation tables only ever existed inside the PDF builder. */
function blocksToHtml(blocks, fingerprint) {
  const tone = (colour) => {
    if (!colour) return "";
    const parts = String(colour).trim().split(/\s+/).map(Number);
    if (parts.length < 3 || parts.some(Number.isNaN)) return "";
    const rgb = parts.slice(0, 3).map((v) => Math.round(v * 255));
    return `color:rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  };

  /* The PDF carries the fingerprint in its page footer. Paper has no footer, so
   * the same identifier is printed once at the top of the document. */
  const header = fingerprint
    ? `<p class="pd-line pd-meta">${esc(t("rep_fingerprint"))}: ${esc(fingerprint)}</p>`
    : "";

  return header + blocks
    .map((block) => {
      if (block.kind === "heading") {
        return `<h3 class="pd-h">${esc(block.text)}</h3>`;
      }
      if (block.kind === "rule") {
        return `<hr class="pd-rule">`;
      }
      if (block.kind === "space") {
        return `<div class="pd-space"></div>`;
      }
      if (block.kind === "table") {
        const head = block.columns.map((c) => `<th>${esc(c.label)}</th>`).join("");
        const rows = block.rows
          .map((row) => `<tr>${row.map((cell) => `<td>${esc(String(cell))}</td>`).join("")}</tr>`)
          .join("");
        return `<table class="pd-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
      }
      const style = [block.opts && block.opts.size ? `font-size:${block.opts.size}pt` : "", tone(block.opts && block.opts.colour)]
        .filter(Boolean)
        .join(";");
      const cls = block.opts && block.opts.bold ? "pd-line pd-bold" : "pd-line";
      const indent = block.opts && block.opts.indent ? `margin-left:${block.opts.indent}pt` : "";
      return `<p class="${cls}" style="${[style, indent].filter(Boolean).join(";")}">${esc(block.text)}</p>`;
    })
    .join("");
}

export function report(ctx) {
  const doc = ctx.store.get();
  const summary = summarize(doc, dayKey(Date.now()));
  const logs = ctx.store.lastNDays(28);
  const sessions = ctx.store.sessions();
  const flags = insights({ logs, sessions, today: dayKey(Date.now()) });
  const checks = ctx.store.checks();
  const hasData = summary.index != null || sessions.length > 0 || checks.length > 0;

  const SECTION_DEFS = [
    ["domains", "rep_opt_domains", "rep_opt_domains_d", Object.keys(summary.domains || {}).length],
    ["factors", "rep_opt_factors", "rep_opt_factors_d", Object.values(summary.factors || {}).filter((f) => f && f.value != null).length],
    ["flags", "rep_opt_flags", "rep_opt_flags_d", flags.length],
    ["checks", "rep_opt_checks", "rep_opt_checks_d", checks.length],
    ["sensors", "rep_opt_sensors", "rep_opt_sensors_d", sessions.length]
  ];

  const option = ([id, labelKey, descKey]) => `
    <label class="option-row" for="opt_${id}">
      <input type="checkbox" id="opt_${id}" data-opt="${id}" checked>
      <span>${esc(t(labelKey))}<small>${esc(t(descKey))}</small></span>
    </label>`;

  const previewList = () =>
    SECTION_DEFS.map(
      ([id, labelKey, , count]) => `<li data-preview="${id}">
        <span>${esc(t(labelKey))}</span>
        <span style="color:var(--ink-3)">${count}</span>
      </li>`
    ).join("");

  return {
    html: `
      <div class="report-view">
      <section class="card no-print">
        <div class="card-head">
          <div><h2>${esc(t("rep_builder"))}</h2><p>${esc(t("rep_builder_sub"))}</p></div>
          ${summary.partial && summary.index != null ? pill(t("t_partial_badge"), "warn") : ""}
        </div>

        <div class="report-grid">
          <div>
            <fieldset>
              <legend>${esc(t("rep_include"))}</legend>
              ${SECTION_DEFS.map(option).join("")}
            </fieldset>
            <p class="tag">${esc(t("rep_always"))}</p>

            <div class="sticky-actions" style="display:flex;gap:var(--s-2);flex-wrap:wrap">
              <button class="btn" type="button" id="genBtn">${esc(t("rep_generate"))}</button>
              <button class="btn ghost" type="button" id="printBtn">${esc(t("rep_print"))}</button>
              <button class="btn ghost" type="button" id="againBtn" hidden>${esc(t("rep_download_again"))}</button>
            </div>
            <p class="status-line" id="pdfStatus" role="status" aria-live="polite"></p>
          </div>

          <div>
            <div class="preview-frame" id="preview">
              <div class="doc-title">${esc(t("rep_title"))}</div>
              <div>${esc(fmtDateTime(Date.now()))} · ${esc(t("rep_ruleset"))} ${esc(RULESET.version)}</div>
              <hr>
              <div class="metric" style="gap:var(--s-4)">
                <span><b style="font-family:var(--font-num);font-size:var(--fs-20)">${summary.index == null ? "—" : Math.round(summary.index)}</b> <span class="tag">${esc(t("t_index"))}</span></span>
                <span><b style="font-family:var(--font-num);font-size:var(--fs-20)">${Math.round(summary.coverage * 100)}%</b> <span class="tag">${esc(t("t_coverage", { p: Math.round(summary.coverage * 100) }))}</span></span>
              </div>
              <hr>
              <div class="tag" style="margin-bottom:6px">${esc(t("rep_sections"))}</div>
              <ul style="display:grid;gap:4px;font-size:var(--fs-12)" id="previewList">${previewList()}</ul>
              ${hasData ? "" : `<p class="tag" style="margin-top:var(--s-3)">${esc(t("rep_preview_empty"))}</p>`}
            </div>
          </div>
        </div>

        <div style="margin-top:var(--s-4)">
          ${banner("danger", `<strong>${esc(t("rep_not_medical"))}</strong>`)}
        </div>
      </section>

      <section class="card print-only" aria-hidden="true">
        <div class="card-head"><h2>${esc(t("rep_title"))}</h2><span class="tag">${esc(fmtDateTime(Date.now()))}</span></div>
        <div class="dl">
          <dt>${esc(t("t_index"))}</dt><dd>${summary.index == null ? "—" : Math.round(summary.index)} / 100</dd>
          <dt>${esc(t("t_coverage", { p: Math.round(summary.coverage * 100) }))}</dt><dd>${Math.round(summary.coverage * 100)}%</dd>
          <dt>${esc(t("rep_ruleset"))}</dt><dd>${esc(RULESET.version)}</dd>
        </div>
        <p style="margin-top:var(--s-3);font-size:var(--fs-12)">${esc(t("rep_not_medical"))}</p>
      </section>

      <section class="card">
        <div class="card-head"><h2>${esc(t("rep_flags"))}</h2><span class="tag">${esc(t("rep_fingerprint"))}: <span id="fingerprint">…</span></span></div>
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
      </section>
      <div id="printDoc" class="print-doc"></div>
      </div>`,
    mount(root) {
      const status = root.querySelector("#pdfStatus");
      const genBtn = root.querySelector("#genBtn");
      const againBtn = root.querySelector("#againBtn");
      const options = { domains: true, factors: true, flags: true, checks: true, sensors: true };
      let lastBytes = null;

      const setStatus = (text, kind) => {
        status.textContent = text;
        status.className = `status-line${kind ? " " + kind : ""}`;
      };

      setStatus(t("rep_preview"), "");

      root.querySelectorAll("[data-opt]").forEach((input) => {
        input.addEventListener("change", () => {
          options[input.getAttribute("data-opt")] = input.checked;
          const row = root.querySelector(`[data-preview="${input.getAttribute("data-opt")}"]`);
          if (row) row.style.opacity = input.checked ? "1" : "0.35";
          if (lastBytes) {
            againBtn.hidden = true;
            lastBytes = null;
            setStatus(t("rep_preview"), "");
          }
        });
      });

      shortFingerprint(ctx.store.fingerprintString()).then((value) => {
        const node = root.querySelector("#fingerprint");
        if (node) node.textContent = value;
      });

      root.querySelector("#printBtn").addEventListener("click", async () => {
        const target = root.querySelector("#printDoc");
        if (!target) return;
        setBusy(root.querySelector("#printBtn"), true, t("rep_printing"));
        try {
          const fresh = summarize(ctx.store.get(), dayKey(Date.now()));
          const fingerprint = await shortFingerprint(ctx.store.fingerprintString());
          target.innerHTML = blocksToHtml(
            clinicalReportModel({
              t,
              profile: ctx.store.get().profile,
              summary: fresh,
              insights: flags,
              sessions: options.sensors ? sessions : [],
              checks: options.checks ? checks : [],
            captures: options.checks ? ctx.store.get().captures || [] : [],
              fingerprint,
              ruleset: RULESET.version,
              generatedAt: new Date(),
              options: {
                includeDomains: options.domains,
                includeFactors: options.factors,
                includeFlags: options.flags,
                includeChecks: options.checks,
                includeSensors: options.sensors
              }
            }),
            fingerprint
          );
          document.body.dataset.print = "doc";
          setStatus(t("rep_print_ready"), "ok");
          // Clear the flag after the dialog closes, whatever the user chose.
          window.addEventListener(
            "afterprint",
            () => {
              delete document.body.dataset.print;
              target.innerHTML = "";
              setStatus(t("rep_preview"), "");
            },
            { once: true }
          );
          window.print();
        } catch (error) {
          delete document.body.dataset.print;
          target.innerHTML = "";
          setStatus(`${t("rep_failed")} ${error && error.message ? error.message : ""}`.trim(), "error");
        } finally {
          setBusy(root.querySelector("#printBtn"), false);
        }
      });

      async function generate() {
        const startedAt = performance.now();
        setBusy(genBtn, true, t("rep_generating"));
        setStatus(t("rep_generating"), "");
        await new Promise((resolve) => setTimeout(resolve, 16));
        try {
          const fresh = summarize(ctx.store.get(), dayKey(Date.now()));
          const fingerprint = await shortFingerprint(ctx.store.fingerprintString());
          const record = ctx.store.get();
          const latestCheck = record.checks.slice().reverse().find((entry) => entry && entry.photo);
          const latestCapture = (record.captures || []).slice().reverse().find((entry) => entry && entry.photo);
          const withPhoto =
            latestCapture && (!latestCheck || latestCapture.ts >= latestCheck.ts) ? latestCapture : latestCheck;
          const photo = withPhoto ? withPhoto.photo : null;
          const result = buildClinicalReport({
            t,
            profile: ctx.store.get().profile,
            summary: fresh,
            insights: flags,
            sessions: options.sensors ? sessions : [],
            checks: options.checks ? checks : [],
            photo,
            fingerprint,
            ruleset: RULESET.version,
            generatedAt: new Date(),
            options: {
              includeDomains: options.domains,
              includeFactors: options.factors,
              includeFlags: options.flags,
              includeChecks: options.checks,
              includeSensors: options.sensors
            }
          });
          lastBytes = result.bytes;
          downloadBytes(result.bytes, `brainguard-report-${new Date().toISOString().slice(0, 10)}.pdf`);
          setStatus(t("rep_ready", { pages: result.pages, kb: Math.max(1, Math.round(result.bytes.length / 1024)) }), "ok");
          againBtn.hidden = false;
          toast(t("toast_exported"), "success");
        } catch (error) {
          setStatus(`${t("rep_failed")} ${error && error.message ? error.message : ""}`.trim(), "error");
          toast(t("err_generic"), "error");
        } finally {
          // Hold the busy state long enough to be perceivable, so the button does
          // not flash between idle and done states.
          const elapsed = performance.now() - startedAt;
          if (elapsed < 450) await new Promise((resolve) => setTimeout(resolve, 450 - elapsed));
          setBusy(genBtn, false);
        }
      }

      genBtn.addEventListener("click", generate);
      againBtn.addEventListener("click", () => {
        if (!lastBytes) return;
        downloadBytes(lastBytes, `brainguard-report-${new Date().toISOString().slice(0, 10)}.pdf`);
        toast(t("toast_exported"), "success");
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
