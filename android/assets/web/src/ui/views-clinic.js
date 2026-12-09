/* BrainGuard Companion — clinic desk.
 *
 * A single-device case list. This is deliberately not a multi-user backend: the
 * honest version of "clinic mode" without a server is a reviewed queue plus a
 * portable handover card, and the page says so instead of implying more.
 */

import { t } from "./i18n.js";
import { card, pill, banner, empty, esc, fmtDateTime, modal, toast } from "./components.js";
import { LEVEL_RANK, buildHandoverCard, parseHandoverCard } from "../domain/triage.js";

const LEVEL_KIND = { emergency: "danger", urgent: "warn", routine: "info" };

function caseRow(record, ctx) {
  const reasonText = (record.reasons || [])
    .map((reason) => (typeof reason === "string" ? t(reason) : t(reason.key, reason.vars)))
    .join(" · ");

  return `
    <li class="factor-card" style="gap:var(--s-2)">
      <div class="top">
        <span class="sev-dot" style="background:${record.level === "emergency" ? "var(--danger)" : record.level === "urgent" ? "var(--warn)" : "var(--info)"}" aria-hidden="true"></span>
        <b style="font-size:var(--fs-13)">${esc(t(`cond_${record.condition}_t`))}</b>
        <span class="val" style="font-size:var(--fs-12)">${esc(fmtDateTime(record.ts))}</span>
      </div>
      <div style="display:flex;gap:var(--s-2);flex-wrap:wrap">
        ${pill(t(`level_${record.level}`), LEVEL_KIND[record.level])}
        ${record.reviewed ? pill(t("cl_reviewed"), "ok") : ""}
      </div>
      ${reasonText ? `<div class="tag">${esc(reasonText)}</div>` : ""}
      ${record.note ? `<div class="why" style="font-size:var(--fs-12)">${esc(record.note)}</div>` : ""}
      <div style="display:flex;gap:var(--s-2);flex-wrap:wrap;margin-top:var(--s-2)">
        <button class="btn ghost small" type="button" data-review="${esc(record.id)}">
          ${esc(record.reviewed ? t("cl_reviewed") : t("cl_review"))}
        </button>
        <button class="btn quiet small" type="button" data-note="${esc(record.id)}">${esc(t("cl_note"))}</button>
      </div>
    </li>`;
}

export function clinic(ctx) {
  const doc = ctx.store.get();
  const records = ctx.store
    .checks()
    .slice()
    .sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || b.ts - a.ts);

  return {
    html: `
      <section class="card">
        <div class="card-head">
          <div><h2>${esc(t("cl_queue"))}</h2><p>${esc(t("cl_intro"))}</p></div>
          ${pill(`${records.length}`, records.length ? "info" : "")}
        </div>
        ${banner("info", esc(t("cl_limits")))}
        ${
          records.length
            ? `<ul style="display:grid;gap:var(--s-3);margin-top:var(--s-4)">${records.map((r) => caseRow(r, ctx)).join("")}</ul>
               <div style="display:flex;gap:var(--s-2);flex-wrap:wrap;margin-top:var(--s-4)">
                 <button class="btn ghost small" type="button" id="exportCard">${esc(t("cl_export_card"))}</button>
                 <button class="btn ghost small" type="button" id="importCard">${esc(t("cl_import_card"))}</button>
                 <button class="btn quiet small" type="button" id="clearReviewed">${esc(t("cl_clear"))}</button>
               </div>`
            : `<div style="margin-top:var(--s-4)">${empty(t("cl_empty"))}</div>
               <button class="btn ghost small" type="button" id="importCard">${esc(t("cl_import_card"))}</button>`
        }
      </section>`,
    mount(root) {
      root.querySelectorAll("[data-review]").forEach((button) => {
        button.addEventListener("click", () => {
          const id = button.getAttribute("data-review");
          const record = ctx.store.checks().find((c) => c.id === id);
          if (!record) return;
          ctx.store.updateCheck(id, { reviewed: !record.reviewed });
          ctx.render();
        });
      });

      root.querySelectorAll("[data-note]").forEach((button) => {
        button.addEventListener("click", () => {
          const id = button.getAttribute("data-note");
          const record = ctx.store.checks().find((c) => c.id === id);
          if (!record) return;
          modal({
            title: t("cl_note"),
            body: `<div class="field"><label for="noteField">${esc(t("cl_note_hint"))}</label>
                     <textarea id="noteField" maxlength="500">${esc(record.note || "")}</textarea>
                     <span class="hint">${(record.note || "").length}/500</span></div>`,
            actions: [
              { label: t("cancel") },
              {
                label: t("save"),
                primary: true,
                onClick: (dialog) => {
                  const value = dialog.querySelector("#noteField").value;
                  ctx.store.updateCheck(id, { note: value });
                  toast(t("toast_saved"));
                  ctx.render();
                }
              }
            ]
          });
        });
      });

      const exportButton = root.querySelector("#exportCard");
      if (exportButton) {
        exportButton.addEventListener("click", () => {
          const payload = JSON.stringify(buildHandoverCard(ctx.store.get()), null, 2);
          const blob = new Blob([payload], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `brainguard-handover-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
          toast(t("toast_exported"));
        });
      }

      const importButton = root.querySelector("#importCard");
      if (importButton) {
        importButton.addEventListener("click", () => {
          modal({
            title: t("cl_import_card"),
            body: `<div class="field"><label for="cardField">${esc(t("cl_import_hint"))}</label>
                     <textarea id="cardField" placeholder='{"app":"BrainGuard Companion","kind":"handover",...}'></textarea></div>`,
            actions: [
              { label: t("cancel") },
              {
                label: t("import"),
                primary: true,
                onClick: (dialog) => {
                  const raw = dialog.querySelector("#cardField").value;
                  try {
                    const card = parseHandoverCard(raw);
                    let added = 0;
                    for (const check of card.checks) {
                      ctx.store.addCheck({
                        ts: Number(check.ts) || Date.now(),
                        condition: check.condition,
                        level: check.level,
                        answers: {},
                        reasons: check.reasons || [],
                        reviewed: Boolean(check.reviewed)
                      });
                      added += 1;
                    }
                    toast(`${t("cl_imported")} (${added})`);
                    ctx.render();
                  } catch {
                    toast(t("cl_bad_card"));
                    return false;
                  }
                  return true;
                }
              }
            ]
          });
        });
      }

      const clearButton = root.querySelector("#clearReviewed");
      if (clearButton) {
        clearButton.addEventListener("click", () => {
          const reviewed = ctx.store.checks().filter((c) => c.reviewed);
          reviewed.forEach((c) => ctx.store.deleteCheck(c.id));
          toast(t("cl_cleared"));
          ctx.render();
        });
      }

      void doc;
    }
  };
}
