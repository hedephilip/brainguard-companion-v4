/* BrainGuard Companion — camera capture screen.
 *
 * Camera first: pick a target, consent, frame it with guidance, let the quality
 * gate decide when the shutter fires, then record what the person can see. The
 * screen never names a diagnosis; it routes to an action.
 *
 * Lens: eyes, mouth and face open the front camera by default, because you
 * cannot photograph your own conjunctiva with a rear lens. Ears, skin and gait
 * default to the rear lens, because they need distance or a second person. A
 * switch is always offered, and the screen reports the lens the device actually
 * opened rather than the one that was requested.
 *
 * The flash is offered only where it helps, and never from the front lens. On
 * eyes it is refused outright, because a corneal reflection destroys the colour
 * the photo exists to capture, and on skin it shifts the hue.
 */

import { t } from "./i18n.js";
import { banner, esc, pill, toast } from "./components.js";
import {
  PRESETS,
  assessFrame,
  escalate,
  evaluateSign,
  lensFor,
  presetFor,
  signsForRegion,
  torchAdvice
} from "../domain/capture.js";
import { createCamera } from "./camera.js";

let region = null;
let consent = false;
let lastShot = null;
let lastQuality = null;
let stableSince = 0;
let result = null;
let camera = null;
let camState = "idle";
let camDetail = {};
let torchOn = false;
let lens = "environment";

/* Only one capture screen can own the camera. Mounting a second one tears the
 * first down, so a route change can never leave tracks running. */
let releaseActive = null;

function releaseCamera() {
  if (camera) {
    camera.dispose();
    camera = null;
  }
  camState = "idle";
  camDetail = {};
  torchOn = false;
  stableSince = 0;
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

/* Every failure has a name and a way out. A dead viewfinder with no explanation
 * is the one outcome this screen must never produce. */
const ERROR_STATES = ["denied", "insecure", "missing", "busy", "unsupported", "failed"];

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
          <button class="btn ghost sm" type="button" id="capLens" hidden>${esc(t("cam_lens_switch"))}</button>
          <button class="btn ghost sm" type="button" id="capTorch" hidden>${esc(t("cap_torch"))}</button>
          <button class="btn ghost sm" type="button" id="capBack">${esc(t("cap_back"))}</button>
        </div>
      </div>

      <div class="cap-stage" id="capStage">
        <video id="capVideo" playsinline muted autoplay></video>
        <div class="cap-guide" aria-hidden="true"></div>
        <span class="cap-flash" id="capFlashTag" hidden>${esc(t("cap_flash_tag"))}</span>
        <span class="cap-lens-tag" id="capLensTag" hidden></span>
      </div>
      <canvas id="capCanvas" hidden></canvas>

      <p class="cap-hint" id="capHint" role="status" aria-live="polite">${esc(t("cap_starting"))}</p>
      <div class="cap-bar"><i id="capBar"></i></div>

      <div class="cap-error" id="capError" hidden>
        <p class="cap-error-msg" id="capErrorMsg"></p>
        <div class="row-actions">
          <button class="btn" type="button" id="capRetry">${esc(t("cam_retry"))}</button>
          <button class="btn ghost" type="button" id="capFallback">${esc(t("cam_fallback"))}</button>
        </div>
        <p class="tag">${esc(t("cam_fallback_note"))}</p>
      </div>

      <div class="row-actions" style="margin-top:var(--s-3)">
        <button class="btn" type="button" id="capShoot">${esc(t("cap_shoot"))}</button>
        <button class="btn ghost" type="button" id="capRetake" hidden>${esc(t("cap_retake"))}</button>
      </div>
      <input type="file" id="capFile" accept="image/*" capture="user" hidden>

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
      /* A previous mount may still be holding tracks. Release before claiming. */
      if (releaseActive) {
        releaseActive();
        releaseActive = null;
      }

      const goBack = root.querySelector("#capBack");
      if (goBack) {
        goBack.addEventListener("click", () => {
          releaseCamera();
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
      const lensBtn = root.querySelector("#capLens");
      const lensTag = root.querySelector("#capLensTag");
      const flashTag = root.querySelector("#capFlashTag");
      const stage = root.querySelector("#capStage");
      const errorBox = root.querySelector("#capError");
      const errorMsg = root.querySelector("#capErrorMsg");
      const retryBtn = root.querySelector("#capRetry");
      const fallbackBtn = root.querySelector("#capFallback");
      const fileInput = root.querySelector("#capFile");
      const shootBtn = root.querySelector("#capShoot");
      const retakeBtn = root.querySelector("#capRetake");

      lens = lensFor(region);

      camera = createCamera({
        sample: (element) => measure(element, canvas),
        onState: (state, detail) => {
          camState = state;
          camDetail = detail || {};
          if (detail && detail.lens) lens = detail.lens;
          syncChrome();
        },
        onFrame: onFrame,
        onTorch: (on) => {
          torchOn = on;
          if (flashTag) flashTag.hidden = !on;
        }
      });
      camera.attach(video);

      function syncChrome() {
        const failed = ERROR_STATES.indexOf(camState) !== -1;
        const paused = camState === "paused";

        if (errorBox) errorBox.hidden = !failed;
        if (failed) {
          if (errorMsg) errorMsg.textContent = t(camDetail.messageKey || "cam_failed");
          if (hint) hint.textContent = t(camDetail.messageKey || "cam_failed");
        }
        if (paused && hint) hint.textContent = t("cam_paused");

        /* The lens switch only means something if the device opened a camera. */
        if (lensBtn) {
          lensBtn.hidden = !(camState === "live" || paused);
          lensBtn.textContent = lens === "user" ? t("cam_lens_rear") : t("cam_lens_front");
        }
        if (lensTag) {
          lensTag.hidden = camState !== "live";
          lensTag.textContent = lens === "user" ? t("cam_lens_front_tag") : t("cam_lens_rear_tag");
        }
        if (stage) stage.classList.toggle("is-front", lens === "user");
        if (video) video.classList.toggle("is-mirrored", lens === "user");
        if (torchBtn) torchBtn.hidden = !(camera && camera.torchSupported);

        /* A dead viewfinder with no explanation is the one outcome this screen
         * must never produce. When the camera fails, the black stage, the
         * brightness bar and a useless shutter all go away, so the message and
         * its two ways out are the first thing on screen without scrolling. */
        if (stage) stage.hidden = failed;
        if (bar && bar.parentElement) bar.parentElement.hidden = failed;
        if (shootBtn) shootBtn.hidden = failed || Boolean(lastShot);
      }

      function onFrame(metrics) {
        lastQuality = assessFrame(metrics);

        const advice = torchAdvice(metrics.mean, region, lens);
        if (torchBtn) {
          torchBtn.hidden = !(camera && camera.torchSupported) || advice.action === "off";
          torchBtn.classList.toggle("is-on", torchOn);
          torchBtn.textContent = torchOn ? t("cap_torch_on") : t("cap_torch");
        }

        const pct = Math.max(0, Math.min(100, Math.round(metrics.mean * 100)));
        if (bar) {
          bar.style.width = `${pct}%`;
          bar.dataset.ok = lastQuality.ok ? "1" : "0";
        }

        if (lastQuality.ok) {
          if (hint) hint.textContent = t("cap_ready");
          if (!stableSince) stableSince = Date.now();
          /* Auto-fire only after the frame has been good long enough that a
           * small wobble does not produce a grab nobody meant to take. */
          if (Date.now() - stableSince > 700 && !lastShot) takeShot();
        } else {
          stableSince = 0;
          if (hint) hint.textContent = t(lastQuality.hintKey);
        }
      }

      function takeShot() {
        if (!camera) return;
        const dataUrl = camera.snapshot();
        if (!dataUrl) return;
        lastShot = dataUrl;
        if (shootBtn) shootBtn.hidden = true;
        if (retakeBtn) retakeBtn.hidden = false;
        if (hint) hint.textContent = t("cap_captured");
        releaseCamera();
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

      if (torchBtn) {
        torchBtn.addEventListener("click", async () => {
          const ok = await camera.setTorch(!torchOn);
          if (!ok) {
            toast(t("cap_torch_failed"), "warning");
            torchBtn.hidden = true;
          }
        });
      }

      if (lensBtn) {
        lensBtn.addEventListener("click", async () => {
          stableSince = 0;
          lastQuality = null;
          if (hint) hint.textContent = t("cap_starting");
          await camera.switchLens();
        });
      }

      if (retryBtn) {
        retryBtn.addEventListener("click", async () => {
          if (hint) hint.textContent = t("cap_starting");
          await camera.start(region);
        });
      }

      /* When the camera cannot be opened at all, the device camera app still can.
       * The workflow continues; only the guided framing is lost. */
      if (fallbackBtn && fileInput) {
        fallbackBtn.addEventListener("click", () => fileInput.click());
        fileInput.addEventListener("change", () => {
          const file = fileInput.files && fileInput.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const image = new Image();
            image.onload = () => {
              const off = document.createElement("canvas");
              const scale = Math.min(1, 1024 / image.width);
              off.width = Math.round(image.width * scale);
              off.height = Math.round(image.height * scale);
              off.getContext("2d").drawImage(image, 0, 0, off.width, off.height);
              lastShot = off.toDataURL("image/jpeg", 0.7);
              lastQuality = { ok: true, codes: [], hintKey: null };
              releaseCamera();
              toast(t("cap_file_captured"), "success");
              ctx.render();
            };
            image.src = reader.result;
          };
          reader.readAsDataURL(file);
        });
      }

      /* Lifecycle: releasing on hide is what keeps the lens available to the
       * next app, and what stops the indicator light staying on in a pocket. */
      const onHidden = () => {
        if (document.visibilityState === "hidden" && camera) camera.pause();
      };
      const onVisible = async () => {
        if (document.visibilityState === "visible" && camera && camState === "paused" && !lastShot) {
          await camera.resume(region);
        }
      };
      const onPageHide = () => {
        if (camera) camera.pause();
      };

      document.addEventListener("visibilitychange", onHidden);
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("pagehide", onPageHide);

      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions
          .query({ name: "camera" })
          .then((status) => {
            if (status.state === "denied" && camera && camState !== "live") {
              camState = "denied";
              camDetail = { messageKey: "cam_denied" };
              syncChrome();
            }
          })
          .catch(() => {});
      }

      camera.start(region).then(() => syncChrome());

      releaseActive = () => {
        document.removeEventListener("visibilitychange", onHidden);
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("pagehide", onPageHide);
        releaseCamera();
      };

      syncChrome();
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
