/* BrainGuard Companion — escalation checks, first aid, emergency, communication. */

import { t } from "./i18n.js";
import { card, pill, banner, esc, fmtDateTime, toast } from "./components.js";
import { CONDITIONS, evaluate } from "../domain/triage.js";
import { FIRST_AID, APHASIA_PHRASES, BEFAST, emergencyNumberFor, EMERGENCY_NUMBERS } from "../domain/firstaid.js";

let selectedCondition = null;
let lastResult = null;

export function resetCheck() {
  selectedCondition = null;
  lastResult = null;
}

/* ------------------------------------------------------------- field defs */

const FORMS = {
  stroke: [
    { id: "face", label: "q_face", type: "choice" },
    { id: "arm", label: "q_arm", type: "choice" },
    { id: "speech", label: "q_speech", type: "choice" },
    { id: "timeKnown", label: "q_time", type: "time" },
    { id: "bpSys", label: "q_bp_optional", type: "number", min: 70, max: 260 }
  ],
  cardiac: [
    { id: "chest", label: "q_chest", type: "choice" },
    { id: "radiate", label: "q_radiate", type: "choice" },
    { id: "sweat", label: "q_sweat", type: "choice" },
    { id: "breathless", label: "q_breathless", type: "choice" },
    { id: "nausea", label: "q_nausea", type: "choice" }
  ],
  neonatal: [
    { id: "ageDays", label: "q_age_days", type: "number", min: 0, max: 28 },
    { id: "jaundice", label: "q_jaundice", type: "choice" },
    { id: "feeding", label: "q_feeding", type: "feeding" },
    { id: "drowsy", label: "q_drowsy", type: "choice" },
    { id: "fever", label: "q_fever", type: "choice" }
  ],
  diabetes: [
    { id: "sugar", label: "q_sugar", type: "number", min: 0, max: 40, step: 0.1 },
    { id: "thirst", label: "q_thirst", type: "choice" },
    { id: "urination", label: "q_urination", type: "choice" },
    { id: "weightLoss", label: "q_weight_loss", type: "choice" },
    { id: "vomiting", label: "q_vomiting", type: "choice" },
    { id: "drowsy", label: "q_drowsy", type: "choice" }
  ]
};

function choiceRow(field) {
  return `
    <div class="field" role="group" aria-labelledby="g_${field.id}">
      <span class="label" id="g_${field.id}">${esc(t(field.label))}</span>
      <div class="segmented" data-choice="${field.id}" role="radiogroup" aria-labelledby="g_${field.id}">
        <button type="button" role="radio" aria-checked="false" data-value="yes">${esc(t("yes"))}</button>
        <button type="button" role="radio" aria-checked="false" data-value="no">${esc(t("no"))}</button>
        <button type="button" role="radio" aria-checked="false" data-value="">${esc(t("unsure"))}</button>
      </div>
    </div>`;
}

function renderField(field) {
  if (field.type === "choice") return choiceRow(field);
  if (field.type === "feeding") {
    return `
      <div class="field" role="group" aria-labelledby="g_feeding">
        <span class="label" id="g_feeding">${esc(t("q_feeding"))}</span>
        <div class="segmented" data-choice="feeding" role="radiogroup" aria-labelledby="g_feeding">
          <button type="button" role="radio" aria-checked="false" data-value="good">${esc(t("q_feeding_good"))}</button>
          <button type="button" role="radio" aria-checked="false" data-value="poor">${esc(t("q_feeding_poor"))}</button>
        </div>
      </div>`;
  }
  if (field.type === "time") {
    return `
      <div class="field" role="group" aria-labelledby="g_timeKnown">
        <span class="label" id="g_timeKnown">${esc(t("q_time"))}</span>
        <div class="segmented" data-choice="timeKnown" role="radiogroup" aria-labelledby="g_timeKnown">
          <button type="button" role="radio" aria-checked="false" data-value="known">${esc(t("q_time_known"))}</button>
          <button type="button" role="radio" aria-checked="false" data-value="unknown">${esc(t("q_time_unknown"))}</button>
        </div>
        <input type="time" id="onsetTime" aria-label="${esc(t("q_time_known"))}">
      </div>`;
  }
  return `
    <div class="field">
      <label for="f_${field.id}">${esc(t(field.label))}</label>
      <input id="f_${field.id}" name="${field.id}" type="number" inputmode="decimal"
             min="${field.min}" max="${field.max}" step="${field.step || 1}">
    </div>`;
}

/* ------------------------------------------------------------------ check */

export function check(ctx) {
  if (lastResult) return resultView(ctx, lastResult);

  if (!selectedCondition) {
    return {
      html: `
        <section class="card">
          <div class="card-head">
            <div><h2>${esc(t("check_pick"))}</h2><p>${esc(t("check_intro"))}</p></div>
          </div>
          ${banner("warn", esc(t("check_disclaimer")))}
          <div class="tiles" style="margin-top:var(--s-4)">
            ${CONDITIONS.map(
              (condition) => `
              <button class="tile" type="button" data-cond="${condition.id}" style="text-align:left;cursor:pointer">
                <b>${esc(t(condition.titleKey))}</b>
                <span>${esc(t(condition.blurbKey))}</span>
                <span class="tag">${esc(t(condition.windowKey))}</span>
              </button>`
            ).join("")}
          </div>
        </section>`,
      mount(root) {
        root.querySelectorAll("[data-cond]").forEach((button) => {
          button.addEventListener("click", () => {
            selectedCondition = button.getAttribute("data-cond");
            ctx.render();
          });
        });
      }
    };
  }

  const condition = CONDITIONS.find((c) => c.id === selectedCondition);
  const fields = FORMS[selectedCondition];

  return {
    html: `
      <section class="card">
        <div class="card-head">
          <div><h2>${esc(t(condition.titleKey))}</h2><p>${esc(t(condition.blurbKey))}</p></div>
          <button class="btn quiet small" type="button" id="backToPick">${esc(t("back"))}</button>
        </div>
        ${banner("warn", esc(t("check_disclaimer")))}
        <form id="checkForm" style="margin-top:var(--s-4)">
          ${fields.map(renderField).join("")}
          <div class="field" id="checkError" hidden>
            <span class="err" role="alert">${esc(t("check_need_answer"))}</span>
          </div>
          <div style="display:flex;gap:var(--s-2);flex-wrap:wrap">
            <button class="btn" type="submit">${esc(t("check_result"))}</button>
          </div>
        </form>
      </section>`,
    mount(root) {
      const answers = {};
      root.querySelector("#backToPick").addEventListener("click", () => {
        selectedCondition = null;
        ctx.render();
      });

      root.querySelectorAll("[data-choice]").forEach((group) => {
        const field = group.getAttribute("data-choice");
        group.addEventListener("click", (event) => {
          const button = event.target.closest("button[data-value]");
          if (!button) return;
          answers[field] = button.getAttribute("data-value");
          group.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b === button)));
        });
      });

      root.querySelector("#checkForm").addEventListener("submit", (event) => {
        event.preventDefault();
        root.querySelectorAll('input[name]').forEach((input) => {
          if (input.value === "") return;
          answers[input.name] = input.type === "number" ? Number(input.value) : input.value;
        });
        const onset = root.querySelector("#onsetTime");
        if (onset && onset.value) answers.onsetTime = onset.value;

        // An entirely blank form must not read as "routine" — silence is not a
        // negative finding, and a clinician would never accept that inference.
        const answered = Object.keys(answers).filter((key) => key !== "onsetTime").length > 0;
        const error = root.querySelector("#checkError");
        if (!answered) {
          error.hidden = false;
          error.scrollIntoView({ block: "center" });
          return;
        }
        error.hidden = true;

        const result = evaluate(selectedCondition, answers);
        lastResult = result;
        ctx.store.addCheck({
          condition: result.condition,
          level: result.level,
          answers,
          reasons: result.reasons.map((r) => ({ key: r.key, vars: r.vars }))
        });
        toast(t("check_saved"));
        ctx.render();
      });
    }
  };
}

function resultView(ctx, result) {
  const label = { emergency: "level_emergency", urgent: "level_urgent", routine: "level_routine" }[result.level];
  const kind = result.level === "emergency" ? "danger" : result.level === "urgent" ? "warn" : "info";

  return {
    html: `
      <section class="card">
        <div class="card-head">
          <div><h2>${esc(t("check_result"))}</h2><p>${esc(fmtDateTime(Date.now()))}</p></div>
          ${pill(t(label), result.level === "emergency" ? "danger" : result.level === "urgent" ? "warn" : "info")}
        </div>
        <div class="insight" data-sev="${result.level === "emergency" ? "urgent" : result.level === "urgent" ? "act" : "good"}">
          <h3><span class="sev-dot" aria-hidden="true"></span>${esc(t(label))}</h3>
          <p style="font-size:var(--fs-14)">${esc(t(result.actionKey))}</p>
        </div>

        <h3 style="font-size:var(--fs-13);margin:var(--s-4) 0 var(--s-2)">${esc(t("check_reasons"))}</h3>
        ${
          result.reasons.length
            ? `<ul style="display:grid;gap:6px">${result.reasons
                .map(
                  (r) =>
                    `<li style="display:flex;gap:var(--s-2);font-size:var(--fs-13)"><span class="sev-dot" style="margin-top:6px" aria-hidden="true"></span>${esc(t(r.key, r.vars))}</li>`
                )
                .join("")}</ul>`
            : `<p style="color:var(--ink-3);font-size:var(--fs-13)">${esc(t("check_reason_none"))}</p>`
        }

        <div style="display:flex;gap:var(--s-2);flex-wrap:wrap;margin-top:var(--s-5)">
          ${result.level !== "routine" ? `<a class="btn danger" href="#/emergency">${esc(t("check_open_emergency"))}</a>` : ""}
          <a class="btn ghost" href="#/firstaid">${esc(t("check_open_firstaid"))}</a>
          <button class="btn ghost" type="button" id="again">${esc(t("check_again"))}</button>
        </div>
      </section>`,
    mount(root) {
      root.querySelector("#again").addEventListener("click", () => {
        selectedCondition = null;
        lastResult = null;
        ctx.render();
      });
    }
  };
}

/* --------------------------------------------------------------- first aid */

export function firstaid() {
  return {
    html: `
      <section class="card">
        <div class="card-head"><div><h2>${esc(t("nav_firstaid"))}</h2><p>${esc(t("sub_firstaid"))}</p></div></div>
        ${banner("info", esc(t("fa_disclaimer")))}
      </section>
      ${FIRST_AID.map(
        (block) => `
        <section class="card">
          <h2 style="font-size:var(--fs-15);margin-bottom:var(--s-3)">${esc(t(block.titleKey))}</h2>
          <ol style="display:grid;gap:var(--s-2);counter-reset:step">
            ${block.steps
              .map(
                (step) =>
                  `<li style="display:flex;gap:var(--s-3);font-size:var(--fs-13)"><span style="font-family:var(--font-num);color:var(--ink-3);min-width:16px">${block.steps.indexOf(step) + 1}</span><span>${esc(t(step))}</span></li>`
              )
              .join("")}
          </ol>
        </section>`
      ).join("")}
      <section class="card">
        <div class="card-head"><div><h2>${esc(t("ap_title"))}</h2><p>${esc(t("ap_hint"))}</p></div></div>
        <div id="apDisplay" class="test-stage" style="min-height:86px;margin-bottom:var(--s-3)">
          <span class="tag">${esc(t("ap_title"))}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:var(--s-2)">
          ${APHASIA_PHRASES.map(
            (phrase) => `<button class="btn ghost" type="button" data-phrase="${esc(phrase)}" style="min-height:56px">${esc(phrase)}</button>`
          ).join("")}
        </div>
      </section>`,
    mount(root) {
      const display = root.querySelector("#apDisplay");
      root.querySelectorAll("[data-phrase]").forEach((button) => {
        const phrase = button.getAttribute("data-phrase");
        let timer = null;
        const speak = () => {
          if (!("speechSynthesis" in window)) return;
          const utterance = new SpeechSynthesisUtterance(phrase);
          utterance.rate = 0.9;
          window.speechSynthesis.speak(utterance);
        };
        button.addEventListener("click", () => {
          display.innerHTML = `<span style="font-size:var(--fs-26);font-weight:650">${esc(phrase)}</span>`;
          clearTimeout(timer);
          timer = setTimeout(speak, 180);
        });
        button.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          speak();
        });
      });
    }
  };
}

/* --------------------------------------------------------------- emergency */

let onsetStamp = null;

export function emergency(ctx) {
  const doc = ctx.store.get();
  const number = emergencyNumberFor(doc.profile.country, doc.profile.emergencyNumber);

  return {
    html: `
      <section class="card">
        <div class="card-head"><div><h2>${esc(t("em_call"))}</h2><p>${esc(t("sub_emergency"))}</p></div></div>
        ${banner("danger", `<strong>${esc(t("em_number"))}: ${esc(number || "—")}</strong><br>${esc(t("em_verify"))}`)}
        <div style="display:flex;gap:var(--s-2);flex-wrap:wrap;margin-top:var(--s-4)">
          ${number ? `<a class="btn danger" href="tel:${esc(number)}" style="min-height:56px;font-size:var(--fs-16)">${esc(t("em_call"))} · ${esc(number)}</a>` : ""}
          <a class="btn ghost" href="#/firstaid">${esc(t("nav_firstaid"))}</a>
        </div>
      </section>

      <section class="card">
        <h3 style="font-size:var(--fs-13);margin-bottom:var(--s-3)">${esc(t("em_befa"))}</h3>
        <ul style="display:grid;gap:var(--s-2)">
          ${BEFAST.map(
            (item) =>
              `<li style="display:flex;gap:var(--s-3);font-size:var(--fs-13)"><span class="sev-dot" style="margin-top:6px" aria-hidden="true"></span>${esc(t(item.key))}</li>`
          ).join("")}
        </ul>
      </section>

      <section class="card">
        <div class="card-head">
          <div><h2>${esc(t("em_time_note"))}</h2><p>${esc(t("bf_time"))}</p></div>
          <button class="btn ghost small" type="button" id="resetClock">${esc(t("em_timer_reset"))}</button>
        </div>
        <div class="test-stage">
          <div class="big" id="clockValue">—</div>
          <div class="tag" id="clockHint">${esc(t("em_timer_start"))}</div>
          <button class="btn" type="button" id="startClock">${esc(t("em_timer_start"))}</button>
        </div>
      </section>

      <section class="card">
        <h3 style="font-size:var(--fs-13);margin-bottom:var(--s-3)">${esc(t("em_do"))}</h3>
        <ul style="display:grid;gap:var(--s-2)">
          ${["em_do_1", "em_do_2", "em_do_3", "em_do_4"]
            .map(
              (key) =>
                `<li style="display:flex;gap:var(--s-3);font-size:var(--fs-13)"><span class="sev-dot" style="margin-top:6px" aria-hidden="true"></span>${esc(t(key))}</li>`
            )
            .join("")}
        </ul>
      </section>

      <section class="card">
        <div class="card-head"><h2>${esc(t("em_override"))}</h2></div>
        <div class="field">
          <label for="emNum">${esc(t("em_number"))}</label>
          <input id="emNum" type="tel" inputmode="tel" value="${esc(doc.profile.emergencyNumber || "")}" placeholder="${esc(number)}">
          <span class="hint">${esc(t("em_verify"))}</span>
        </div>
        <button class="btn ghost small" type="button" id="saveNum">${esc(t("save"))}</button>
      </section>`,
    mount(root) {
      let interval = null;
      const value = root.querySelector("#clockValue");
      const hint = root.querySelector("#clockHint");

      const paint = () => {
        if (!onsetStamp) {
          value.textContent = "—";
          hint.textContent = t("em_timer_start");
          return;
        }
        const elapsed = Date.now() - onsetStamp;
        const minutes = Math.floor(elapsed / 60000);
        const seconds = Math.floor((elapsed % 60000) / 1000);
        value.textContent = `${minutes}:${String(seconds).padStart(2, "0")}`;
        hint.textContent = t("em_minutes", { n: minutes });
      };

      root.querySelector("#startClock").addEventListener("click", () => {
        onsetStamp = Date.now();
        paint();
        clearInterval(interval);
        interval = setInterval(paint, 1000);
      });

      root.querySelector("#resetClock").addEventListener("click", () => {
        onsetStamp = null;
        clearInterval(interval);
        paint();
      });

      root.querySelector("#saveNum").addEventListener("click", () => {
        const value2 = root.querySelector("#emNum").value.trim();
        ctx.store.setProfile({ emergencyNumber: value2 });
        ctx.toast(t("toast_saved"));
        ctx.render();
      });

      paint();
    }
  };
}

export { EMERGENCY_NUMBERS };
