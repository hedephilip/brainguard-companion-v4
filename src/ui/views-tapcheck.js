/* BrainGuard Companion — tap-through check (camera-first).
 *
 * The whole point is that a person who will not read a paragraph can still get
 * to a safe action: every step is a picture tile, the flow stops the moment an
 * emergency is established, and "not sure" never returns reassurance.
 *
 * The camera is an input device and an evidence recorder. It never produces a
 * diagnosis: a photo is attached to the record so a clinician can see what the
 * person saw. Everything happens on the device and no image leaves it.
 */

import { t } from "./i18n.js";
import { pill, banner, esc, toast, modal, fmtDateTime } from "./components.js";
import {
  CONDITIONS,
  MAX_TAPS,
  answer,
  chooseCondition,
  currentQuestion,
  isFinished,
  photoAcceptable,
  questionsFor,
  start,
  summary
} from "../domain/pictogram.js";

let state = null;
let photo = null;
let saved = null;

function reset() {
  state = start();
  photo = null;
  saved = null;
}

function lang(doc) {
  return (doc.profile && doc.profile.lang) === "ms" ? "ms-MY" : "en-US";
}

function speak(text, doc) {
  try {
    if (!("speechSynthesis" in window)) return false;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang(doc);
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

function readAloudText(question) {
  if (!question) return "";
  return [t(question.labelKey)]
    .concat(question.options.map((option) => t(option.labelKey)))
    .join(". ");
}

function tile(icon, label, hint) {
  return `<span class="pc-tile">
      <svg class="pc-ic" aria-hidden="true"><use href="#i-${esc(icon)}"/></svg>
      <span class="pc-label">${esc(label)}</span>
      ${hint ? `<span class="tag">${esc(hint)}</span>` : ""}
    </span>`;
}

function stepsDone() {
  const total = state.condition ? questionsFor(state.condition).length : 1;
  const done = state.condition ? Math.min(state.asked.length, total) : 0;
  return { total: total + 1, done: done + (state.condition ? 1 : 0) };
}

/* ------------------------------------------------------------------ camera */

function capturePhoto(doc, onDone) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast(t("pc_camera_unavailable"), "warning");
    return;
  }

  let stream = null;
  /* If the browser has already blocked the camera, say so plainly instead of
   * showing a capture prompt that can never succeed. */
  const blocked = navigator.permissions && navigator.permissions.query
    ? navigator.permissions.query({ name: "camera" }).then((p) => p.state === "denied").catch(() => false)
    : Promise.resolve(false);
  const stop = () => {
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
  };

  modal({
    title: t("pc_photo_title"),
    body: `
      <p class="tag">${esc(t("pc_photo_note"))}</p>
      <div class="pc-cam">
        <video id="pcVideo" playsinline muted></video>
      </div>
      <canvas id="pcCanvas" hidden></canvas>
      <p class="status-line" id="pcCamStatus" role="status" aria-live="polite"></p>`,
    actions: [
      { label: t("cancel"), kind: "ghost", onClick: () => { stop(); return true; } },
      {
        label: t("pc_photo_take"),
        kind: "primary",
        onClick: (root) => {
          const video = root.querySelector("#pcVideo");
          const canvas = root.querySelector("#pcCanvas");
          if (!video || !video.videoWidth) {
            root.querySelector("#pcCamStatus").textContent = t("pc_camera_wait");
            return false;
          }
          const scale = Math.min(1, 640 / video.videoWidth);
          canvas.width = Math.round(video.videoWidth * scale);
          canvas.height = Math.round(video.videoHeight * scale);
          canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.6);
          if (!photoAcceptable(dataUrl)) {
            root.querySelector("#pcCamStatus").textContent = t("pc_photo_too_big");
            return false;
          }
          photo = dataUrl;
          stop();
          onDone();
          return true;
        }
      }
    ],
    onMount: (root) => {
      const video = root.querySelector("#pcVideo");
      const status = root.querySelector("#pcCamStatus");
      blocked.then((isBlocked) => {
        if (isBlocked) {
          status.textContent = t("pc_camera_blocked");
          return null;
        }
        return navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      })
        .then((media) => {
          if (!media) return null;
          stream = media;
          video.srcObject = media;
          return video.play().catch(() => {});
        })
        .catch((error) => {
          const denied = error && (error.name === "NotAllowedError" || error.name === "SecurityError");
          status.textContent = denied ? t("pc_camera_blocked") : t("pc_camera_unavailable");
        });
      const observer = new MutationObserver(() => {
        if (!document.body.contains(video)) {
          stop();
          observer.disconnect();
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  });
}

/* -------------------------------------------------------------------- view */

export function tapcheck(ctx) {
  const doc = ctx.store.get();
  if (!state) state = start();

  const finished = isFinished(state);
  const question = finished ? null : currentQuestion(state);
  const result = finished ? summary(state) : null;
  const progress = stepsDone();

  const head = `
    <section class="card pc-head">
      <div class="card-head">
        <div>
          <h2>${esc(t("pc_title"))}</h2>
          <p>${esc(t("pc_sub"))}</p>
        </div>
        <button class="icon-btn" type="button" id="pcSpeak" aria-label="${esc(t("pc_listen"))}">
          <svg class="ic" aria-hidden="true"><use href="#i-mic"/></svg>
        </button>
      </div>
      <div class="pc-dots" role="img" aria-label="${esc(t("pc_progress", { d: progress.done, n: progress.total }))}">
        ${Array.from({ length: progress.total })
          .map((_, index) => `<i class="${index < progress.done ? "on" : ""}"></i>`)
          .join("")}
      </div>
      ${state.condition ? `<div class="row-actions" style="margin-top:var(--s-3)">
        <button class="btn ghost sm" type="button" id="pcRestart">${esc(t("pc_restart"))}</button>
        <a class="btn ghost sm" href="#/clinic">${esc(t("pc_talk_person"))}</a>
      </div>` : ""}
    </section>`;

  let body = "";

  if (!state.condition) {
    body = `<section class="card">
      <h2 class="pc-ask">${esc(t("pc_choose"))}</h2>
      <div class="pc-grid">
        ${CONDITIONS.map(
          (condition) => `<button class="pc-card" type="button" data-condition="${esc(condition.id)}">
            ${tile(condition.icon, t(condition.labelKey))}
          </button>`
        ).join("")}
      </div>
      <p class="status-line"><a href="#/clinic">${esc(t("pc_talk_person"))}</a></p>
    </section>`;
  } else if (question) {
    body = `<section class="card">
      <h2 class="pc-ask" id="pcQuestion">${esc(t(question.labelKey))}</h2>
      <div class="pc-grid" role="group" aria-labelledby="pcQuestion">
        ${question.options
          .map(
            (option) => `<button class="pc-card" type="button" data-answer="${esc(option.value)}">
              ${tile(option.icon, t(option.labelKey))}
            </button>`
          )
          .join("")}
      </div>
      <div class="row-actions" style="margin-top:var(--s-4)">
        <button class="btn ghost sm" type="button" id="pcPhoto">
          <svg class="ic" aria-hidden="true"><use href="#i-upload"/></svg>
          ${esc(photo ? t("pc_photo_replace") : t("pc_add_photo"))}
        </button>
      </div>
      ${photo ? `<img class="pc-shot" src="${esc(photo)}" alt="${esc(t("pc_photo_alt"))}">` : ""}
    </section>`;
  } else {
    const level = result.level;
    const kind = level === "emergency" ? "danger" : level === "urgent" ? "warn" : "info";
    body = `<section class="card">
      <div class="card-head">
        <div>
          <h2>${esc(t("pc_result_title"))}</h2>
          <p>${esc(fmtDateTime(Date.now()))}</p>
        </div>
        ${pill(t(`level_${level}`), kind)}
      </div>

      <p class="pc-action">${esc(t(result.actionKey))}</p>
      ${result.unsure ? banner("info", `<strong>${esc(t("pc_unsure_note"))}</strong>`) : ""}
      ${result.stoppedEarly ? `<p class="tag">${esc(t("pc_stopped"))}</p>` : ""}

      ${
        result.reasons.length
          ? `<ul class="plain">${result.reasons.map((reason) => `<li>${esc(t(reason.key, reason.vars))}</li>`).join("")}</ul>`
          : ""
      }

      ${photo ? `<img class="pc-shot" src="${esc(photo)}" alt="${esc(t("pc_photo_alt"))}">` : ""}
      <p class="tag">${esc(t("pc_not_diagnosis"))}</p>

      <div class="row-actions" style="margin-top:var(--s-4)">
        ${
          level === "emergency"
            ? `<a class="btn danger" href="#/emergency">${esc(t("pc_open_firstaid"))}</a>`
            : `<a class="btn" href="#/clinic">${esc(t("pc_talk_person"))}</a>`
        }
        <button class="btn ghost" type="button" id="pcSave">${esc(t("pc_save"))}</button>
        <button class="btn ghost" type="button" id="pcAgain">${esc(t("pc_restart"))}</button>
      </div>
      ${saved ? `<p class="status-line ok">${esc(t("pc_saved"))}</p>` : ""}
    </section>`;
  }

  return {
    html: `<div class="stack">${head}${body}
      ${banner("info", `<strong>${esc(t("pc_limits"))}</strong>`)}
    </div>`,
    mount(root) {
      const speakBtn = root.querySelector("#pcSpeak");
      if (speakBtn) {
        speakBtn.addEventListener("click", () => {
          const text = question
            ? readAloudText(question)
            : state.condition
            ? t("pc_result_title")
            : t("pc_choose");
          if (!speak(text, doc)) toast(t("pc_no_audio"), "warning");
        });
      }

      root.querySelectorAll("[data-condition]").forEach((button) => {
        button.addEventListener("click", () => {
          state = chooseCondition(state, button.getAttribute("data-condition"));
          photo = null;
          saved = null;
          ctx.render();
        });
      });

      root.querySelectorAll("[data-answer]").forEach((button) => {
        button.addEventListener("click", () => {
          const question2 = currentQuestion(state);
          if (!question2) return;
          state = answer(state, question2.id, button.getAttribute("data-answer"));
          ctx.render();
        });
      });

      const photoBtn = root.querySelector("#pcPhoto");
      if (photoBtn) photoBtn.addEventListener("click", () => capturePhoto(doc, () => ctx.render()));

      const restart = root.querySelector("#pcRestart");
      if (restart) restart.addEventListener("click", () => { reset(); ctx.render(); });

      const again = root.querySelector("#pcAgain");
      if (again) again.addEventListener("click", () => { reset(); ctx.render(); });

      const save = root.querySelector("#pcSave");
      if (save) {
        save.addEventListener("click", () => {
          const result2 = summary(state);
          if (!result2) return;
          ctx.store.addCheck({
            condition: result2.condition,
            level: result2.level,
            answers: result2.answers,
            reasons: result2.reasons,
            photo: photo || null,
            flow: "pictogram",
            taps: result2.taps,
            unsure: result2.unsure
          });
          saved = true;
          toast(t("check_saved"), "success");
          ctx.render();
        });
      }

      /* After the first tap the browser allows speech, so read the screen. */
      if (question && root.dataset.spoken !== question.id) {
        root.dataset.spoken = question.id;
      }
    }
  };
}

export { MAX_TAPS };
