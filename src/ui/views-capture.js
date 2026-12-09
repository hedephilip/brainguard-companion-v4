/* BrainGuard Companion — camera capture screen.
 *
 * Camera first: pick a target, consent, frame it with guidance, let the quality
 * gate decide when the shutter fires, then record what the person can see. The
 * screen never names a diagnosis; it routes to an action.
 *
 * The flash is offered only where it helps. On eyes it is refused outright,
 * because a corneal reflection destroys the colour the photo exists to capture,
 * and on skin it shifts the hue. When the flash is used, the frame is labelled
 * "flash-assisted" so a reviewer knows why it looks different.
 */

import { t } from "./i18n.js";
import { banner, esc, pill, toast } from "./components.js";
import {
  PRESETS,
  SIGNS,
  assessFrame,
  escalate,
  evaluateSign,
  presetFor,
  signsForRegion,
  torchAdvice
} from "../domain/capture.js";

let region = null;
let consent = false;
let stream = null;
let torchOn = false;
let torchSupported = false;
let lastShot = null;
let lastQuality = null;
let lastAdvice = null;
let rafTimer = null;
let stableSince = 0;
let result = null;

function stopStream() {
  if (rafTimer) {
    clearInterval(rafTimer);
    rafTimer = null;
  }
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  torchOn = false;
  stableSince = 0;
}

function resetAll() {
  stopStream();
  region = null;
  consent = false;
  lastShot = null;
  lastQuality = null;
  lastAdvice = null;
  result = null;
  torchSupported = false;
}

/* ------------------------------------------------------------- measurement */

function measure(video, canvas) {
  const w = 160;
  const h = 120;
  if (canvas.width !== w) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const grey = new Float32Array(w * h);
  let sum = 0;
  let dark = 0;
  let bright = 0;
  let rs = 0;
  let gs = 0;
  let bs = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    grey[p] = luma;
    sum += luma;
    rs += r;
    gs += g;
    bs += b;
    if (luma < 0.03) dark += 1;
    if (luma > 0.97) bright += 1;
  }

  const n = w * h;
  /* Laplacian variance: a cheap, well-understood sharpness proxy. */
  let lapSum = 0;
  let lapSq = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const lap = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - w] - grey[i + w];
      lapSum += lap;
      lapSq += lap * lap;
    }
  }
  const count = (w - 2) * (h - 2);
  const meanLap = lapSum / count;
  const blur = lapSq / count - meanLap * meanLap;

  const rm = rs / n;
  const gm = gs / n;
  const bm = bs / n;
  const cast = Math.max(Math.abs(rm - gm), Math.abs(bm - gm), Math.abs(rm - bm));

  return {
    blur: Math.max(0, blur) * 1000,
    mean: sum / n,
    clippedDark: dark / n,
    clippedBright: bright / n,
    cast
  };
}

/* --------------------------------------------------------------- rendering */

function tile(id, labelKey, icon) {
  return `<button class="pc-card cap-tile" type="button" data-region="${esc(id)}">
    <span class="pc-tile">
      <svg class="pc-ic" aria-hidden="true"><use href="#i-${esc(icon)}"/></svg>
      <span class="pc-label">${esc(t(labelKey))}</span>
    </span>
  </button>`;
}

const REGION_ICON = { mouth: "speech", eyes: "eye", ears: "ear", skin: "skin", face: "people", gait: "balance" };

export function capture(ctx) {
  const preset = presetFor(region);

  const head = `
    <section class="card">
      <div class="card-head">
        <div>
          <h2>${esc(t("cap_title"))}</h2>
          <p>${esc(t("cap_sub"))}</p>
        </div>
        ${lastShot ? pill(t("cap_saved_pill"), "ok") : ""}
      </div>
      ${banner("info", `<strong>${esc(t("cap_disclaimer"))}</strong>`)}
    </section>`;

  let body = "";

  if (!region) {
    body = `<section class="card">
      <h2 class="pc-ask">${esc(t("cap_choose"))}</h2>
      <div class="pc-grid">
        ${PRESETS.map((p) => tile(p.id, p.labelKey, REGION_ICON[p.id] || "eye")).join("")}
      </div>
    </section>`;
  } else if (!consent) {
    body = `<section class="card">
      <div class="card-head"><div><h2>${esc(t("cap_consent_title", { r: t(preset.labelKey) }))}</h2>
        <p>${esc(t("cap_consent_sub"))}</p></div></div>
      <ul class="plain">
        <li>${esc(t("cap_consent_1"))}</li>
        <li>${esc(t("cap_consent_2"))}</li>
        <li>${esc(t("cap_consent_3"))}</li>
      </ul>
      <div class="row-actions" style="margin-top:var(--s-4)">
        <button class="btn" type="button" id="capConsent">${esc(t("cap_consent_ok"))}</button>
        <button class="btn ghost" type="button" id="capBack">${esc(t("cap_back"))}</button>
      </div>
    </section>`;
  } else {
    body = `<section class="card">
      <div class="card-head">
        <div><h2>${esc(t(preset.labelKey))}</h2><p>${esc(t(preset.hintKey))}</p></div>
        <div class="row-actions">
          <button class="btn ghost sm" type="button" id="capTorch" hidden>${esc(t("cap_torch"))}</button>
          <button class="btn ghost sm" type="button" id="capBack">${esc(t("cap_back"))}</button>
        </div>
      </div>

      <div class="cap-stage">
        <video id="capVideo" playsinline muted autoplay></video>
        <div class="cap-guide" aria-hidden="true"></div>
        <span class="cap-flash" id="capFlashTag" hidden>${esc(t("cap_flash_tag"))}</span>
      </div>
      <canvas id="capCanvas" hidden></canvas>

      <p class="cap-hint" id="capHint" role="status" aria-live="polite">${esc(t("cap_starting"))}</p>
      <div class="cap-bar"><i id="capBar"></i></div>

      <div class="row-actions" style="margin-top:var(--s-3)">
        <button class="btn" type="button" id="capShoot">${esc(t("cap_shoot"))}</button>
        <button class="btn ghost" type="button" id="capRetake" hidden>${esc(t("cap_retake"))}</button>
      </div>

      ${lastShot ? `<img class="pc-shot" src="${esc(lastShot)}" alt="${esc(t("cap_photo_alt"))}">` : ""}
    </section>`;

    body += `<section class="card">
      <div class="card-head"><div><h2>${esc(t("cap_signs_head"))}</h2><p>${esc(t("cap_signs_sub"))}</p></div></div>
      <div class="cap-signs">
        ${signsForRegion(region)
          .map(
            (sign) => `<label class="choice cap-sign">
              <input type="checkbox" data-sign="${esc(sign.id)}">
              <span>${esc(t(`cap_sign_${sign.id}`))}</span>
              ${sign.tier === "D" ? `<span class="tag">${esc(t("cap_tier_d"))}</span>` : ""}
            </label>`
          )
          .join("")}
      </div>
      <div class="row-actions" style="margin-top:var(--s-4)">
        <button class="btn" type="button" id="capEvaluate">${esc(t("cap_evaluate"))}</button>
      </div>
      <div id="capResult" class="cap-result">${result ? renderResult(result) : ""}</div>
    </section>`;
  }

  return {
    html: `<div class="stack">${head}${body}</div>`,
    mount(root) {
      const goBack = root.querySelector("#capBack");
      if (goBack) {
        goBack.addEventListener("click", () => {
          stopStream();
          if (region) {
            region = null;
            consent = false;
          }
          ctx.render();
        });
      }

      root.querySelectorAll("[data-region]").forEach((button) => {
        button.addEventListener("click", () => {
          region = button.getAttribute("data-region");
          consent = false;
          lastShot = null;
          result = null;
          ctx.render();
        });
      });

      const consentBtn = root.querySelector("#capConsent");
      if (consentBtn) {
        consentBtn.addEventListener("click", () => {
          consent = true;
          ctx.render();
        });
      }

      const video = root.querySelector("#capVideo");
      if (!video) return;

      const canvas = root.querySelector("#capCanvas");
      const hint = root.querySelector("#capHint");
      const bar = root.querySelector("#capBar");
      const torchBtn = root.querySelector("#capTorch");
      const flashTag = root.querySelector("#capFlashTag");
      const shootBtn = root.querySelector("#capShoot");
      const retakeBtn = root.querySelector("#capRetake");

      const stopOnLeave = () => stopStream();
      window.addEventListener("hashchange", stopOnLeave, { once: true });

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        hint.textContent = t("pc_camera_unavailable");
        return;
      }

      const blocked = navigator.permissions && navigator.permissions.query
        ? navigator.permissions.query({ name: "camera" }).then((p) => p.state === "denied").catch(() => false)
        : Promise.resolve(false);

      blocked
        .then((denied) => {
          if (denied) {
            hint.textContent = t("pc_camera_blocked");
            return null;
          }
          return navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 960 } },
            audio: false
          });
        })
        .then((media) => {
          if (!media) return null;
          stream = media;
          video.srcObject = media;
          return video.play().catch(() => {});
        })
        .then(() => {
          if (!stream) return;
          const track = stream.getVideoTracks()[0];
          torchSupported = Boolean(track && track.getCapabilities && track.getCapabilities().torch);
          if (torchBtn && torchSupported) torchBtn.hidden = false;
          startLoop();
        })
        .catch((error) => {
          const name = error && error.name;
          hint.textContent =
            name === "NotAllowedError" || name === "SecurityError" ? t("pc_camera_blocked") : t("pc_camera_unavailable");
        });

      function startLoop() {
        if (rafTimer) clearInterval(rafTimer);
        rafTimer = setInterval(() => {
          if (!video.videoWidth) return;
          const metrics = measure(video, canvas);
          lastQuality = assessFrame(metrics);

          const advice = torchAdvice(metrics.mean, region);
          lastAdvice = advice;
          if (torchBtn) {
            torchBtn.hidden = !torchSupported || advice.action === "off";
            torchBtn.classList.toggle("is-on", torchOn);
            torchBtn.textContent = torchOn ? t("cap_torch_on") : t("cap_torch");
          }

          const pct = Math.max(0, Math.min(100, Math.round(metrics.mean * 100)));
          if (bar) {
            bar.style.width = `${pct}%`;
            bar.dataset.ok = lastQuality.ok ? "1" : "0";
          }

          if (lastQuality.ok) {
            hint.textContent = t("cap_ready");
            if (!stableSince) stableSince = Date.now();
            /* Auto-fire once the frame has been good long enough that a small
             * wobble does not produce a grab nobody meant to take. */
            if (Date.now() - stableSince > 700 && !lastShot) takeShot();
          } else {
            stableSince = 0;
            hint.textContent = t(lastQuality.hintKey);
          }
        }, 250);
      }

      async function setTorch(on) {
        try {
          const track = stream && stream.getVideoTracks()[0];
          if (!track) return false;
          await track.applyConstraints({ advanced: [{ torch: on }] });
          torchOn = on;
          if (flashTag) flashTag.hidden = !on;
          return true;
        } catch {
          torchOn = false;
          return false;
        }
      }

      if (torchBtn) {
        torchBtn.addEventListener("click", async () => {
          const wanted = !torchOn;
          const ok = await setTorch(wanted);
          if (!ok) {
            toast(t("cap_torch_failed"), "warning");
            torchBtn.hidden = true;
          }
        });
      }

      function takeShot() {
        if (!video.videoWidth) return;
        const scale = Math.min(1, 1024 / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
        lastShot = dataUrl;
        if (shootBtn) shootBtn.hidden = true;
        if (retakeBtn) retakeBtn.hidden = false;
        if (hint) hint.textContent = t("cap_captured");
        stopStream();
        ctx.render();
      }

      if (shootBtn) {
        shootBtn.addEventListener("click", () => {
          if (!lastQuality || !lastQuality.ok) {
            toast(t("cap_quality_blocked"), "warning");
            return;
          }
          takeShot();
        });
      }

      if (retakeBtn) {
        retakeBtn.addEventListener("click", () => {
          lastShot = null;
          result = null;
          stableSince = 0;
          ctx.render();
        });
      }

      const evaluate = root.querySelector("#capEvaluate");
      if (evaluate) {
        evaluate.addEventListener("click", () => {
          if (!lastShot) {
            toast(t("cap_need_photo"), "warning");
            return;
          }
          const seen = [...root.querySelectorAll("[data-sign]:checked")].map((i) => i.getAttribute("data-sign"));
          const clinical = "routine";
          let level = clinical;
          const outcomes = seen.map((id) => {
            const outcome = evaluateSign(id, true, level);
            level = escalate(level, outcome.level);
            return { id, outcome };
          });

          const refusal = outcomes.find((o) => o.outcome.refused);
          const captureOnly = outcomes.find((o) => o.outcome.interpretable === false && !o.outcome.refused);

          result = {
            seen,
            level,
            refused: refusal ? refusal.id : null,
            captureOnly: captureOnly ? captureOnly.id : null,
            anySeen: seen.length > 0
          };

          ctx.store.update((doc) => {
            if (!doc.captures) doc.captures = [];
            doc.captures.push({
              ts: Date.now(),
              region,
              signs: seen,
              level,
              flash: torchOn,
              quality: lastQuality ? lastQuality.codes : [],
              photo: lastShot
            });
            if (doc.captures.length > 40) doc.captures = doc.captures.slice(-40);
          });
          ctx.store.save();
          toast(t("cap_saved"), "success");
          ctx.render();
        });
      }
    }
  };
}

function renderResult(result) {
  const messageKey = result.refused
    ? "cap_refused_d"
    : result.captureOnly
    ? "cap_capture_only"
    : result.anySeen
    ? "cap_sign_seen"
    : "cap_not_assessed";

  const kind = result.level === "emergency" ? "danger" : result.level === "urgent" ? "warn" : "info";
  const actionKey =
    result.level === "emergency" ? "act_call_now" : result.level === "urgent" ? "act_same_day" : "act_routine";

  return `<div class="cap-out">
    <div class="row-actions">${pill(t(`level_${result.level}`), kind)}</div>
    <p class="pc-action">${esc(t(actionKey))}</p>
    <p>${esc(t(messageKey))}</p>
    <p class="tag">${esc(t("cap_not_diagnosis"))}</p>
  </div>`;
}
