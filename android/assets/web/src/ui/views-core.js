/* BrainGuard Companion — everyday views: today, log, trends, plan. */

import { t } from "./i18n.js";
import { card, pill, banner, empty, ringSvg, radarSvg, sparkSvg, esc, fmtDate, relDays } from "./components.js";
import { summarize, FACTORS, DOMAINS, METRICS, factorAverages, metricSeries, zAgainst, median } from "../domain/scoring.js";
import { insights, diffSummary, referral } from "../domain/insights.js";
import { buildPlan, toggleItem, planProgress } from "../domain/plan.js";
import { dayKey, shiftDays, weekStartKey } from "../core/storage.js";
import { badges, levelFor, movesToday, streakWithGrace, totalPoints, DAILY_CAP } from "../domain/gamify.js";

const DOMAIN_LABELS = () => ({
  heart: t("d_heart"),
  sleep: t("d_sleep"),
  mind: t("d_mind"),
  senses: t("d_senses"),
  motion: t("d_motion")
});

const FACTOR_LABELS = () => Object.fromEntries(FACTORS.map((f) => [f.id, t(f.labelKey)]));

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return t("t_morning");
  if (hour < 18) return t("t_afternoon");
  return t("t_evening");
}

function severityLabel(sev) {
  return {
    urgent: t("sev_urgent"),
    act: t("sev_act"),
    watch: t("sev_watch"),
    good: t("sev_good"),
    info: t("sev_info")
  }[sev] || t("sev_info");
}

function insightCard(item) {
  const drivers = (item.drivers || [])
    .map((d) => esc(FACTOR_LABELS()[d.key] || d.key))
    .filter(Boolean)
    .join(" · ");
  return `
    <article class="insight" data-sev="${esc(item.sev)}">
      <h3><span class="sev-dot" aria-hidden="true"></span>${esc(t(item.titleKey, item.vars))}</h3>
      <p>${esc(t(item.bodyKey, item.vars))}</p>
      <div class="meta">
        <span class="chip">${esc(severityLabel(item.sev))}</span>
        ${item.n ? `<span class="chip">${esc(String(item.n))} ${esc(t(item.n === 1 ? "unit_day" : "unit_days"))}</span>` : ""}
        ${item.confidence ? `<span class="chip">${esc(t(`conf_${item.confidence}`))}</span>` : ""}
        ${drivers ? `<span class="chip">${drivers}</span>` : ""}
      </div>
      <details>
        <summary>Why this appears</summary>
        <div class="why">
          <strong>${esc(t("pl_evidence"))}:</strong> ${esc((item.evidence || []).join(" · "))}<br>
          <strong>Threshold:</strong> ${esc(item.prov ? item.prov.threshold : "")}<br>
          <strong>${esc(t("rep_ruleset"))}:</strong> ${esc(item.prov ? item.prov.rulesetVersion : "")}
          ${item.prov && !item.prov.verified ? `<br><em>Citation not yet verified against a primary source.</em>` : ""}
        </div>
      </details>
    </article>`;
}

/* ------------------------------------------------------------------ today */

/* Gentle progress. Consistency only: nothing here reads a symptom, a flagged
 * result or a risk score, and the copy never implies a health outcome. */
function movesCard(store) {
  const doc = store.get();
  const now = Date.now();
  const moves = movesToday(doc, now);
  const points = totalPoints(doc, now);
  const level = levelFor(points);
  const streak = streakWithGrace(doc, now);
  const earned = badges(doc, now).filter((b) => b.earned);

  return `<section class="card" aria-labelledby="movesHead">
    <div class="card-head">
      <div>
        <h2 id="movesHead">${esc(t("gm_title"))}</h2>
        <p>${esc(t("gm_sub"))}</p>
      </div>
      ${pill(`${streak} ${t("gm_streak")}`, streak > 0 ? "ok" : "info")}
    </div>

    <div class="gm-card">
      <div class="gm-figures">
        <div class="gm-figure"><b>${points}</b><span class="tag">${esc(t("gm_points"))}</span></div>
        <div class="gm-figure"><b>${streak}</b><span class="tag">${esc(t("gm_streak"))}</span></div>
        <div class="gm-figure"><b>${level.level}</b><span class="tag">${esc(t("gm_level"))} · ${esc(level.name)}</span></div>
      </div>
      <div>
        <div class="gm-progress" role="img" aria-label="${esc(level.name)}"><i style="width:${Math.round(level.progress * 100)}%"></i></div>
        <p class="tag" style="margin-top:6px">${
          level.nextAt == null
            ? esc(t("gm_done"))
            : esc(t("gm_next", { n: Math.max(0, level.nextAt - points), name: level.nextName }))
        }</p>
      </div>
    </div>

    <div class="gm-moves">
      ${moves
        .map(
          (move) => `<div class="gm-move ${move.done ? "on" : ""}">
            <span class="dot" aria-hidden="true"></span>
            <span>${esc(t(`gm_move_${move.id}`))}</span>
            <span class="tag" style="margin-left:auto">${esc(move.done ? t("gm_done") : t("gm_todo"))}</span>
          </div>`
        )
        .join("")}
    </div>

    <div class="gm-badges">
      ${earned
        .slice(0, 6)
        .map((badge) => `<span class="gm-badge on">${esc(t(`gm_badge_${badge.id}`))}</span>`)
        .join("")}
    </div>

    <p class="tag" style="margin-top:var(--s-3)">${esc(t("gm_rest_note"))}</p>
    <p class="tag">${esc(t("gm_cap_note", { n: DAILY_CAP }))}</p>
    ${banner("info", `<strong>${esc(t("gm_disclaimer"))}</strong>`)}
  </section>`;
}

export function today(ctx) {
  const doc = ctx.store.get();
  const summary = summarize(doc, dayKey(Date.now()));
  const logs = ctx.store.lastNDays(28);
  const sessions = ctx.store.sessions();
  const flags = insights({ logs, sessions, today: dayKey(Date.now()) });
  const plan = doc.plan && doc.plan.weekStart === weekStartKey(dayKey(Date.now()))
    ? doc.plan
    : buildPlan({ logs, sessions, today: dayKey(Date.now()) }, doc.plan);
  const streak = ctx.store.streak();
  const diff = diffSummary(doc.lastVisit, summary);
  const stats = ctx.store.stats();

  const since = diff
    ? `<div class="grid-2" style="margin-top:var(--s-3)">
         <div>
           <div class="tag">${esc(t("t_since_last"))} · ${esc(relDays(doc.lastVisit.ts))}</div>
           <p style="font-weight:600;margin-top:2px">${
             diff.indexDelta == null
               ? esc(t("not_enough"))
               : diff.indexDelta === 0
               ? esc(t("t_index_same"))
               : esc(t(diff.indexDelta > 0 ? "t_index_up" : "t_index_down", { d: Math.abs(diff.indexDelta), u: Math.abs(diff.indexDelta) === 1 ? t("unit_point") : t("unit_points") }))
           }</p>
         </div>
         <div>
           <div class="tag">${esc(t("t_factor_changes"))}</div>
           <p style="margin-top:2px">${
             diff.changed.length
               ? diff.changed
                   .slice(0, 3)
                   .map((c) => `${esc(FACTOR_LABELS()[c.id] || c.id)} ${c.delta > 0 ? "+" : ""}${c.delta}`)
                   .join(" · ")
               : esc(t("t_no_changes"))
           }</p>
         </div>
       </div>`
    : "";

  const quotaBanner =
    stats.level === "critical"
      ? banner("danger", `<strong>${esc(t("pv_quota_crit"))}</strong>`)
      : stats.level === "warn"
      ? banner("warn", `<strong>${esc(t("pv_quota_warn"))}</strong>`)
      : "";

  const persistBanner = stats.persistFailed
    ? banner("danger", "<strong>This device refused the last write.</strong> Export a backup now — new entries will not survive a reload.")
    : "";

  const planItems = plan && plan.items ? plan.items.slice(0, 3) : [];

  return {
    html: `
      ${quotaBanner}${persistBanner}
      ${movesCard(ctx.store)}
      <section class="card">
        <div class="hero">
          ${ringSvg(summary.index, { partial: summary.partial, label: t("t_index") })}
          <div>
            <p class="tag">${esc(greeting())}</p>
            <h2 style="font-size:var(--fs-20);letter-spacing:-.01em">${esc(t("t_index"))}</h2>
            <p style="color:var(--ink-2)">
              ${
                summary.index == null
                  ? esc(t("t_data_none"))
                  : esc(t("t_coverage", { p: Math.round(summary.coverage * 100) })) +
                    (summary.partial ? " · " + esc(t("t_partial_badge")) : "")
              }
            </p>
            <div style="display:flex;gap:var(--s-2);flex-wrap:wrap;margin-top:var(--s-3)">
              ${pill(streak === 0 ? t("t_streak_zero") : t("t_streak", { n: streak }), streak > 0 ? "ok" : "")}
              ${summary.partial && summary.index != null ? pill(t("t_partial_badge"), "warn") : ""}
            </div>
            ${since}
          </div>
        </div>
      </section>

      <section class="section">
        <div class="card-head" style="padding:0 var(--s-1)">
          <h2>${esc(t("t_insights"))}</h2>
          <span class="tag">${esc(t("tr_28"))}</span>
        </div>
        ${flags.length ? flags.slice(0, 4).map(insightCard).join("") : empty(t("t_no_insights"))}
      </section>

      <section class="section card">
        <div class="card-head">
          <h2>${esc(t("t_domains"))}</h2>
          <span class="tag">${esc(t("t_coverage", { p: Math.round(summary.coverage * 100) }))}</span>
        </div>
        <div style="display:flex;gap:var(--s-5);align-items:center;flex-wrap:wrap;justify-content:center">
          ${radarSvg(
            Object.fromEntries(DOMAINS.map((d) => [d.id, summary.domains[d.id] ? summary.domains[d.id].value : null])),
            DOMAIN_LABELS()
          )}
          <ul style="display:grid;gap:6px;min-width:180px;flex:1">
            ${DOMAINS.map((d) => {
              const value = summary.domains[d.id] ? summary.domains[d.id].value : null;
              return `<li style="display:flex;justify-content:space-between;font-size:var(--fs-13)">
                <span style="color:var(--ink-2)">${esc(t(d.labelKey))}</span>
                <span style="font-family:var(--font-num);font-weight:600">${value == null ? "—" : Math.round(value)}</span>
              </li>`;
            }).join("")}
          </ul>
        </div>
      </section>

      <section class="section card">
        <div class="card-head">
          <h2>${esc(t("t_plan_preview"))}</h2>
          <a class="btn ghost small" href="#/plan">${esc(t("nav_plan"))}</a>
        </div>
        ${
          planItems.length
            ? `<ul style="display:grid;gap:var(--s-2)">${planItems
                .map(
                  (item) => `<li style="display:flex;gap:var(--s-2);align-items:flex-start;font-size:var(--fs-13)">
                    <span class="sev-dot" style="margin-top:6px;background:${item.done ? "var(--ok)" : "var(--line-strong)"}" aria-hidden="true"></span>
                    <span style="${item.done ? "color:var(--ink-3);text-decoration:line-through" : ""}">${esc(t(item.key))}</span>
                  </li>`
                )
                .join("")}</ul>`
            : empty(t("t_no_insights"))
        }
      </section>

      <section class="section">
        <div class="tiles">
          <a class="tile" href="#/log"><b>${esc(t("t_log_today"))}</b><span>${esc(t("sub_log"))}</span></a>
          <a class="tile" href="#/check"><b>${esc(t("t_run_check"))}</b><span>${esc(t("sub_check"))}</span></a>
          <a class="tile" href="#/report"><b>${esc(t("t_view_report"))}</b><span>${esc(t("sub_report"))}</span></a>
          <a class="tile" href="#/clinic"><b>${esc(t("nav_clinic"))}</b><span>${esc(t("sub_clinic"))}</span></a>
        </div>
      </section>

      ${
        doc.profile.demo
          ? `<p class="tag" style="margin-top:var(--s-4)">${esc(t("demo_note"))} · <a href="#" data-demo-clear="1">${esc(t("demo_clear"))}</a></p>`
          : ""
      }
    `,
    mount(root) {
      const clear = root.querySelector("[data-demo-clear]");
      if (clear) clear.addEventListener("click", (event) => {
        event.preventDefault();
        ctx.clearDemo();
      });
      ctx.store.rememberVisit({
        index: summary.index,
        coverage: summary.coverage,
        factors: Object.fromEntries(FACTORS.map((f) => [f.id, summary.factors[f.id] ? summary.factors[f.id].value : null]))
      });
    }
  };
}

/* -------------------------------------------------------------------- log */

const NUMERIC_FIELDS = [
  { id: "sleepH", label: "q_sleep_hours", min: 0, max: 14, step: 0.5, unit: "unit_hours" },
  { id: "moveMin", label: "q_move_min", min: 0, max: 600, step: 5, unit: "unit_min" },
  { id: "bpSys", label: "q_sys", min: 70, max: 260, step: 1, unit: "unit_mmhg" },
  { id: "bpDia", label: "q_dia", min: 40, max: 160, step: 1, unit: "unit_mmhg" },
  { id: "mindDays", label: "q_mind_days", min: 0, max: 7, step: 1, unit: "unit_days" }
];

const CHOICE_FIELDS = [
  { id: "sleepQ", label: "q_sleep_quality", options: [1, 2, 3, 4, 5] },
  { id: "stress", label: "q_stress", options: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  { id: "mood", label: "q_mood", options: [1, 2, 3, 4, 5] }
];

const SELECT_FIELDS = [
  { id: "smoke", label: "q_smoke", options: [["none", "opt_none"], ["occ", "opt_occ"], ["daily", "opt_daily"]] },
  { id: "alcohol", label: "q_alcohol", options: [["none", "opt_none"], ["low", "opt_low"], ["mid", "opt_mid"], ["high", "opt_high"]] },
  { id: "connect", label: "q_connect", options: [["daily", "opt_daily"], ["weekly", "opt_weekly"], ["rare", "opt_rare"], ["never", "opt_never"]] },
  { id: "hear", label: "q_hear", options: [["no", "no"], ["some", "opt_some"], ["yes", "opt_yes"]] },
  { id: "vision", label: "q_vision", options: [["no", "no"], ["some", "opt_some"], ["yes", "opt_yes"]] },
  { id: "dietVeg", label: "q_diet_veg", options: [["never", "opt_never"], ["once", "opt_once"], ["twice", "opt_twice"]] },
  { id: "dietFried", label: "q_diet_fried", options: [["never", "opt_never"], ["once", "opt_once"], ["twice", "opt_twice"]] },
  { id: "dietSalt", label: "q_diet_salt", options: [["never", "opt_never"], ["once", "opt_once"], ["twice", "opt_twice"]] }
];

function numericField(field, value) {
  return `
    <div class="field">
      <label for="f_${field.id}">${esc(t(field.label))} <span class="hint">(${esc(t(field.unit))})</span></label>
      <input id="f_${field.id}" name="${field.id}" type="number" inputmode="decimal"
             min="${field.min}" max="${field.max}" step="${field.step}"
             value="${value == null ? "" : esc(value)}"
             aria-describedby="h_${field.id}">
      <span class="hint" id="h_${field.id}">${esc(t("optional"))}</span>
    </div>`;
}

function scaleField(field, value) {
  return `
    <div class="field" role="group" aria-labelledby="l_${field.id}">
      <span class="label" id="l_${field.id}">${esc(t(field.label))}</span>
      <div class="scale" data-scale="${field.id}">
        ${field.options
          .map(
            (option) =>
              `<button type="button" data-value="${option}" aria-pressed="${String(value) === String(option)}" aria-label="${esc(t(field.label))} ${option}">${option}</button>`
          )
          .join("")}
      </div>
      <span class="hint">${esc(t("optional"))}</span>
    </div>`;
}

function selectField(field, value) {
  return `
    <div class="field">
      <label for="f_${field.id}">${esc(t(field.label))}</label>
      <select id="f_${field.id}" name="${field.id}">
        <option value="">${esc(t("optional"))}</option>
        ${field.options
          .map(([key, label]) => `<option value="${key}"${value === key ? " selected" : ""}>${esc(t(label))}</option>`)
          .join("")}
      </select>
    </div>`;
}

export function log(ctx) {
  const todayKey = dayKey(Date.now());
  const entry = ctx.store.getLog(todayKey) || {};
  const isEditing = Object.keys(entry).length > 0;

  return {
    html: `
      <section class="card">
        <div class="card-head">
          <div>
            <h2>${esc(fmtDate(Date.now()))}</h2>
            <p>${esc(t("log_intro"))}</p>
          </div>
          ${isEditing ? pill(t("t_partial_badge"), "info") : ""}
        </div>

        <form id="logForm" novalidate>
          <fieldset>
            <legend>${esc(t("group_sleep"))}</legend>
            <div class="grid-2">
              ${numericField(NUMERIC_FIELDS[0], entry.sleepH)}
              ${scaleField(CHOICE_FIELDS[0], entry.sleepQ)}
            </div>
            ${scaleField(CHOICE_FIELDS[1], entry.stress)}
          </fieldset>

          <fieldset>
            <legend>${esc(t("group_activity"))}</legend>
            <div class="grid-2">
              ${numericField(NUMERIC_FIELDS[1], entry.moveMin)}
              ${scaleField(CHOICE_FIELDS[2], entry.mood)}
            </div>
            <div class="grid-2">
              ${selectField(SELECT_FIELDS[5], entry.dietVeg)}
              ${selectField(SELECT_FIELDS[6], entry.dietFried)}
            </div>
            ${selectField(SELECT_FIELDS[7], entry.dietSalt)}
          </fieldset>

          <fieldset>
            <legend>${esc(t("group_heart"))}</legend>
            <div class="grid-2">
              ${numericField(NUMERIC_FIELDS[2], entry.bpSys)}
              ${numericField(NUMERIC_FIELDS[3], entry.bpDia)}
            </div>
            ${selectField(
              { id: "bpSymptoms", label: "q_bp_symptoms", options: [["no", "bp_no_symptoms"], ["yes", "bp_has_symptoms"]] },
              entry.bpSymptoms
            )}
            <div class="grid-2">
              ${selectField(SELECT_FIELDS[0], entry.smoke)}
              ${selectField(SELECT_FIELDS[1], entry.alcohol)}
            </div>
          </fieldset>

          <fieldset>
            <legend>${esc(t("group_mind"))}</legend>
            ${selectField(SELECT_FIELDS[2], entry.connect)}
            ${numericField(NUMERIC_FIELDS[4], entry.mindDays)}
          </fieldset>

          <fieldset>
            <legend>${esc(t("group_senses"))}</legend>
            <div class="grid-2">
              ${selectField(SELECT_FIELDS[3], entry.hear)}
              ${selectField(SELECT_FIELDS[4], entry.vision)}
            </div>
          </fieldset>

          <div id="logError" class="field" hidden>
            <span class="err" role="alert">${esc(t("log_empty_error"))}</span>
          </div>

          <div class="sticky-actions" style="display:flex;gap:var(--s-2);flex-wrap:wrap">
            <button class="btn" type="submit">${esc(t("save"))}</button>
            <button class="btn ghost" type="button" id="logClear">${esc(t("cancel"))}</button>
          </div>
        </form>
      </section>`,
    mount(root) {
      const form = root.querySelector("#logForm");
      const error = root.querySelector("#logError");
      const draft = Object.assign({}, entry);

      root.querySelectorAll("[data-scale]").forEach((group) => {
        const field = group.getAttribute("data-scale");
        group.addEventListener("click", (event) => {
          const button = event.target.closest("button[data-value]");
          if (!button) return;
          const value = Number(button.getAttribute("data-value"));
          draft[field] = draft[field] === value ? null : value;
          group.querySelectorAll("button").forEach((b) => {
            b.setAttribute("aria-pressed", String(Number(b.getAttribute("data-value")) === draft[field]));
          });
        });
      });

      root.querySelector("#logClear").addEventListener("click", () => ctx.go("today"));

      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const data = {};
        form.querySelectorAll("input[name], select[name]").forEach((input) => {
          const value = input.value.trim();
          if (value !== "") data[input.name] = input.type === "number" ? Number(value) : value;
        });
        // Draft carries the scale-button answers; DOM values must win for text and
        // number inputs, otherwise a field that already had a value silently reverts.
        const merged = Object.assign({}, draft, data);
        const meaningful = Object.entries(merged).filter(([, v]) => v !== null && v !== undefined && v !== "");
        if (!meaningful.length) {
          error.hidden = false;
          return;
        }
        error.hidden = true;
        ctx.store.upsertLog(todayKey, merged);
        ctx.store.setPlan(null);
        ctx.toast(t("log_saved"));
        ctx.go("today");
      });
    }
  };
}

/* ----------------------------------------------------------------- trends */

export function trends(ctx) {
  const windowDays = ctx.trendDays || 28;
  const endKey = dayKey(Date.now());
  const logs = ctx.store.lastNDays(windowDays);
  const sessions = ctx.store.sessions();
  const averages = factorAverages(logs, windowDays, endKey);
  const summary = summarize(ctx.store.get(), endKey);

  const factorRows = FACTORS.map((factor) => {
    const entry = averages[factor.id];
    const points = (entry.series || []).slice(-windowDays);
    return `
      <div style="display:grid;grid-template-columns:minmax(96px,1fr) auto;gap:var(--s-3);align-items:center;padding:10px 0;border-bottom:1px solid var(--line-soft)">
        <div>
          <div style="font-size:var(--fs-13);color:var(--ink-2)">${esc(t(factor.labelKey))}</div>
          ${points.length > 1 ? sparkSvg(points) : `<div class="tag">${esc(t("not_enough"))}</div>`}
        </div>
        <div style="font-family:var(--font-num);font-size:var(--fs-16);font-weight:600;min-width:44px;text-align:right">
          ${entry.value == null ? "—" : entry.value}
        </div>
      </div>`;
  }).join("");

  const sensorRows = METRICS.filter((m) => metricSeries(sessions, m.id).length > 0)
    .map((metric) => {
      const series = metricSeries(sessions, metric.id);
      const latestValue = series[series.length - 1];
      const base = series.slice(0, -1);
      const z = base.length >= 2 ? zAgainst(base, latestValue) : null;
      return `<tr>
        <td>${esc(t(metric.labelKey))}</td>
        <td class="num">${esc(String(latestValue))}</td>
        <td class="num">${z == null ? "—" : z.toFixed(1)}</td>
        <td>${z == null ? `<span class="tag">${esc(t("tr_baseline_needed"))}</span>` : Math.abs(z) >= 2 ? `<span class="chip">${esc(t("tr_change"))}</span>` : `<span class="tag">${esc(t("tr_stable"))}</span>`}</td>
      </tr>`;
    })
    .join("");

  return {
    html: `
      <section class="card">
        <div class="card-head">
          <div><h2>${esc(t("tr_factor_lines"))}</h2><p>${esc(t("sub_trends"))}</p></div>
          <div class="segmented" role="group" aria-label="${esc(t("tr_window"))}">
            <button type="button" data-window="28" aria-pressed="${windowDays === 28}">${esc(t("tr_28"))}</button>
            <button type="button" data-window="90" aria-pressed="${windowDays === 90}">${esc(t("tr_90"))}</button>
          </div>
        </div>
        ${logs.length ? factorRows : empty(t("tr_no_data"))}
      </section>

      <section class="card">
        <div class="card-head"><h2>${esc(t("tr_domains"))}</h2></div>
        <div style="display:flex;justify-content:center">
          ${radarSvg(
            Object.fromEntries(DOMAINS.map((d) => [d.id, summary.domains[d.id] ? summary.domains[d.id].value : null])),
            DOMAIN_LABELS(),
            { size: 240 }
          )}
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2>${esc(t("tr_sensors"))}</h2></div>
        ${
          sensorRows
            ? `<div class="table-wrap"><table>
                 <thead><tr><th>${esc(t("tr_metric"))}</th><th class="num">${esc(t("tr_value"))}</th><th class="num">${esc(t("tr_z"))}</th><th></th></tr></thead>
                 <tbody>${sensorRows}</tbody>
               </table></div>`
            : empty(t("sensor_none"))
        }
      </section>`,
    mount(root) {
      root.querySelectorAll("[data-window]").forEach((button) => {
        button.addEventListener("click", () => {
          ctx.setTrendDays(Number(button.getAttribute("data-window")));
        });
      });
    }
  };
}

/* ------------------------------------------------------------------- plan */

export function plan(ctx) {
  const doc = ctx.store.get();
  const todayKey = dayKey(Date.now());
  let current = doc.plan;
  if (!current || current.weekStart !== weekStartKey(todayKey)) {
    current = buildPlan(
      { logs: ctx.store.lastNDays(28), sessions: ctx.store.sessions(), today: todayKey },
      current
    );
    ctx.store.setPlan(current);
  }
  const progress = planProgress(current);

  return {
    html: `
      <section class="card">
        <div class="card-head">
          <div>
            <h2>${esc(t("pl_week_of", { d: fmtDate(new Date(current.weekStart + "T00:00:00").getTime()) }))}</h2>
            <p>${esc(t("pl_intro"))}</p>
          </div>
          ${pill(t("pl_progress", { d: progress.done, t: progress.total }), progress.ratio === 1 ? "ok" : "")}
        </div>

        <ul style="display:grid;gap:var(--s-3)">
          ${current.items
            .map(
              (item) => `
            <li class="factor-card" style="flex-direction:row;align-items:flex-start;gap:var(--s-3)">
              <button class="toggle" type="button" role="switch" aria-checked="${item.done}"
                      aria-label="${esc(t(item.done ? "pl_unmark" : "pl_mark"))}" data-item="${esc(item.id)}"></button>
              <div style="flex:1">
                <div style="font-size:var(--fs-14);${item.done ? "text-decoration:line-through;color:var(--ink-3)" : ""}">${esc(t(item.key))}</div>
                <div class="tag" style="margin-top:4px">${esc(t("pl_evidence"))}: ${esc(item.ev)}</div>
              </div>
            </li>`
            )
            .join("")}
        </ul>
      </section>`,
    mount(root) {
      root.querySelectorAll("[data-item]").forEach((button) => {
        button.addEventListener("click", () => {
          const updated = toggleItem(ctx.store.plan(), button.getAttribute("data-item"));
          ctx.store.setPlan(updated);
          ctx.render();
        });
      });
    }
  };
}
