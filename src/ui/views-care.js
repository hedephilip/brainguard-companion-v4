/* BrainGuard Companion — care workflows.
 *
 * Two camera-first jobs: identify a medicine box, and prepare a consult request
 * with a photo attached. Both keep everything on the device. There is no
 * pharmacy lookup and no booking server, and the screen says so rather than
 * implying a connection that does not exist.
 */

import { t } from "./i18n.js";
import { card, pill, banner, esc, toast, modal, empty, fmtDateTime } from "./components.js";
import { MAX_PHOTO_CHARS } from "../domain/pictogram.js";
import { addConsultRequest, addMedicine, buildConsultRequest, removeMedicine, validBarcode } from "../domain/care.js";

let carePhoto = null;

/* One capture helper, promise-shaped, so both workflows share it. */
function capture({ titleKey, noteKey }) {
  return new Promise((resolve) => {
    let stream = null;
    let settled = false;

    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (stream) stream.getTracks().forEach((track) => track.stop());
      resolve(value);
    };

    modal({
      title: t(titleKey),
      body: `
        <p class="tag">${esc(t(noteKey))}</p>
        <div class="pc-cam"><video id="careVideo" playsinline muted></video></div>
        <canvas id="careCanvas" hidden></canvas>
        <p class="status-line" id="careCamStatus" role="status" aria-live="polite"></p>`,
      actions: [
        { label: t("cancel"), kind: "ghost", onClick: () => { finish(null); return true; } },
        {
          label: t("pc_photo_take"),
          kind: "primary",
          onClick: (root) => {
            const video = root.querySelector("#careVideo");
            const canvas = root.querySelector("#careCanvas");
            if (!video || !video.videoWidth) {
              root.querySelector("#careCamStatus").textContent = t("pc_camera_wait");
              return false;
            }
            const scale = Math.min(1, 720 / video.videoWidth);
            canvas.width = Math.round(video.videoWidth * scale);
            canvas.height = Math.round(video.videoHeight * scale);
            canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL("image/jpeg", 0.6);
            if (dataUrl.length > MAX_PHOTO_CHARS) {
              root.querySelector("#careCamStatus").textContent = t("pc_photo_too_big");
              return false;
            }
            finish(dataUrl);
            return true;
          }
        }
      ],
      onMount: (root) => {
        const video = root.querySelector("#careVideo");
        const status = root.querySelector("#careCamStatus");
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          status.textContent = t("pc_camera_unavailable");
          return;
        }
        const blocked = navigator.permissions && navigator.permissions.query
          ? navigator.permissions.query({ name: "camera" }).then((p) => p.state === "denied").catch(() => false)
          : Promise.resolve(false);

        blocked
          .then((denied) => {
            if (denied) {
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
            const name = error && error.name;
            status.textContent =
              name === "NotAllowedError" || name === "SecurityError" ? t("pc_camera_blocked") : t("pc_camera_unavailable");
          });
      }
    });
  });
}

/* A barcode scanner is used when the browser exposes one, because it is faster
 * and less error-prone than reading printed digits. Otherwise the camera still
 * takes a photo of the box and the person types the name. */
async function scanBarcode() {
  if (!("BarcodeDetector" in window)) return { ok: false, reason: "unsupported" };
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    const detector = new window.BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "code_128"] });
    const track = stream.getVideoTracks()[0];
    const image = new ImageCapture(track);
    const bitmap = await image.grabFrame();
    const found = await detector.detect(bitmap);
    stream.getTracks().forEach((t2) => t2.stop());
    if (!found.length) return { ok: false, reason: "none" };
    const code = found[0].rawValue;
    return validBarcode(code) ? { ok: true, code } : { ok: false, reason: "checksum" };
  } catch {
    if (stream) stream.getTracks().forEach((t2) => t2.stop());
    return { ok: false, reason: "error" };
  }
}

export function care(ctx) {
  const doc = ctx.store.get();
  const medicines = (doc.medicines || []).slice().reverse();
  const consults = (doc.consults || []).slice().reverse();

  return {
    html: `
      <div class="stack">
        ${banner("info", `<strong>${esc(t("care_intro"))}</strong><p>${esc(t("care_local_note"))}</p>`)}

        <section class="card">
          <div class="card-head">
            <div><h2>${esc(t("care_scan_head"))}</h2><p>${esc(t("care_scan_sub"))}</p></div>
          </div>
          <div class="pc-grid">
            <button class="pc-card" type="button" id="scanCode">
              <span class="pc-tile">
                <svg class="pc-ic" aria-hidden="true"><use href="#i-upload"/></svg>
                <span class="pc-label">${esc(t("care_scan_code"))}</span>
                <span class="tag">${esc(t("care_scan_code_hint"))}</span>
              </span>
            </button>
            <button class="pc-card" type="button" id="scanBox">
              <span class="pc-tile">
                <svg class="pc-ic" aria-hidden="true"><use href="#i-bottle"/></svg>
                <span class="pc-label">${esc(t("care_scan_photo"))}</span>
                <span class="tag">${esc(t("care_scan_photo_hint"))}</span>
              </span>
            </button>
          </div>
          <p class="status-line" id="careStatus" role="status" aria-live="polite"></p>

          <div class="field-grid" style="margin-top:var(--s-4)">
            <label class="field"><span>${esc(t("care_med_name"))}</span><input type="text" id="medName" autocomplete="off"></label>
            <label class="field"><span>${esc(t("care_med_dose"))}</span><input type="text" id="medDose" placeholder="500 mg"></label>
            <label class="field"><span>${esc(t("care_med_time"))}</span><input type="time" id="medTime"></label>
          </div>
          <div class="row-actions" style="margin-top:var(--s-3)">
            <button class="btn" type="button" id="addMed">${esc(t("care_med_add"))}</button>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><div><h2>${esc(t("care_list_head"))}</h2><p>${esc(t("care_list_sub"))}</p></div></div>
          ${medicines.length
            ? `<div class="table-wrap"><table class="data"><thead><tr><th>${esc(t("care_med_name"))}</th><th>${esc(t("care_med_dose"))}</th><th>${esc(t("care_med_time"))}</th><th></th></tr></thead><tbody>
                ${medicines
                  .map(
                    (m) => `<tr>
                      <td><strong>${esc(m.name)}</strong>${m.barcode ? `<br><span class="tag mono">${esc(m.barcode)}</span>` : ""}</td>
                      <td>${esc(m.dose || "—")}</td>
                      <td>${esc((m.times || []).join(", ") || "—")}</td>
                      <td><button class="btn ghost sm" data-del="${esc(m.id)}">${esc(t("delete"))}</button></td>
                    </tr>`
                  )
                  .join("")}
              </tbody></table></div>`
            : empty(t("care_list_empty"), t("care_list_empty_body"))}
        </section>

        <section class="card">
          <div class="card-head"><div><h2>${esc(t("care_consult_head"))}</h2><p>${esc(t("care_consult_sub"))}</p></div></div>
          <div class="pc-grid">
            ${[["chest", "care_reason_chest"], ["head", "care_reason_head"], ["skin", "care_reason_skin"], ["med", "care_reason_med"]]
              .map(
                ([id, key]) => `<button class="pc-card" type="button" data-reason="${esc(t(key))}">
                  <span class="pc-tile"><svg class="pc-ic" aria-hidden="true"><use href="#i-${id === "chest" ? "heart" : id === "head" ? "brain" : id === "skin" ? "skin" : "bottle"}"/></svg>
                  <span class="pc-label">${esc(t(key))}</span></span>
                </button>`
              )
              .join("")}
          </div>
          <div class="field-grid" style="margin-top:var(--s-3)">
            <label class="field"><span>${esc(t("care_consult_reason"))}</span><input type="text" id="consultReason"></label>
            <label class="field"><span>${esc(t("care_consult_urgency"))}</span>
              <select id="consultUrgency">
                <option value="routine">${esc(t("care_urgency_routine"))}</option>
                <option value="soon" selected>${esc(t("care_urgency_soon"))}</option>
                <option value="now">${esc(t("care_urgency_now"))}</option>
              </select></label>
          </div>
          <label class="field" style="margin-top:var(--s-3)"><span>${esc(t("care_consult_note"))}</span>
            <input type="text" id="consultNote" maxlength="200"></label>
          <div class="row-actions" style="margin-top:var(--s-3)">
            <button class="btn ghost" type="button" id="consultPhoto">${esc(t("pc_add_photo"))}</button>
            <button class="btn" type="button" id="consultSend">${esc(t("care_consult_prepare"))}</button>
          </div>
          ${carePhoto ? `<img class="pc-shot" src="${esc(carePhoto)}" alt="${esc(t("pc_photo_alt"))}">` : ""}
          <p class="status-line" id="consultStatus" role="status" aria-live="polite"></p>
          ${consults.length
            ? `<ul class="plain" style="margin-top:var(--s-3)">${consults
                .slice(0, 5)
                .map(
                  (c) =>
                    `<li>${esc(c.reason)} · ${esc(t(`care_urgency_${c.urgency}`))} · ${esc(fmtDateTime(c.createdAt))}</li>`
                )
                .join("")}</ul>`
            : ""}
        </section>
      </div>`,
    mount(root) {
      let barcode = "";
      const status = root.querySelector("#careStatus");

      const attach = (selector, handler) => {
        const node = root.querySelector(selector);
        if (node) node.addEventListener("click", handler);
      };

      attach("#scanCode", async () => {
        status.textContent = t("care_scanning");
        status.className = "status-line";
        const result = await scanBarcode();
        if (result.ok) {
          barcode = result.code;
          status.textContent = t("care_scanned", { code: result.code });
          status.className = "status-line ok";
          return;
        }
        status.textContent =
          result.reason === "checksum"
            ? t("med_barcode_invalid")
            : result.reason === "unsupported"
            ? t("care_scan_unsupported")
            : t("care_scan_failed");
        status.className = "status-line error";
      });

      attach("#scanBox", async () => {
        const shot = await capture({ titleKey: "care_scan_photo", noteKey: "care_photo_note" });
        if (!shot) return;
        carePhoto = shot;
        status.textContent = t("pc_photo_added");
        status.className = "status-line ok";
      });

      attach("#addMed", () => {
        const result = addMedicine(ctx.store.get(), {
          name: root.querySelector("#medName").value,
          dose: root.querySelector("#medDose").value,
          times: [root.querySelector("#medTime").value].filter(Boolean),
          barcode,
          photo: carePhoto
        });
        if (!result.ok) {
          status.textContent = t(`care_err_${result.error}`);
          status.className = "status-line error";
          return;
        }
        ctx.store.save();
        toast(result.existing ? t("care_med_exists") : t("care_med_saved"), result.existing ? "info" : "success");
        ctx.render();
      });

      root.querySelectorAll("[data-del]").forEach((btn) => {
        btn.addEventListener("click", () => {
          removeMedicine(ctx.store.get(), btn.getAttribute("data-del"));
          ctx.store.save();
          ctx.render();
        });
      });

      root.querySelectorAll("[data-reason]").forEach((btn) => {
        btn.addEventListener("click", () => {
          root.querySelector("#consultReason").value = btn.getAttribute("data-reason");
          root.querySelector("#consultReason").focus();
        });
      });

      attach("#consultPhoto", async () => {
        const shot = await capture({ titleKey: "care_consult_photo", noteKey: "care_photo_note" });
        if (!shot) return;
        carePhoto = shot;
        const node = root.querySelector("#consultStatus");
        node.textContent = t("pc_photo_added");
        node.className = "status-line ok";
        root.querySelector("#consultSend").dataset.photo = shot;
      });

      attach("#consultSend", () => {
        const out = root.querySelector("#consultStatus");
        const built = buildConsultRequest(
          {
            reason: root.querySelector("#consultReason").value,
            urgency: root.querySelector("#consultUrgency").value,
            note: root.querySelector("#consultNote").value,
            photo: root.querySelector("#consultSend").dataset.photo || null
          },
          Date.now()
        );
        if (!built.ok) {
          out.textContent = t(`care_err_${built.error}`);
          out.className = "status-line error";
          return;
        }
        addConsultRequest(ctx.store.get(), built.request);
        ctx.store.save();
        out.textContent = t("care_consult_prepared", { id: built.request.id });
        out.className = "status-line ok";
        toast(t("care_consult_prepared", { id: built.request.id }), "success");
        ctx.render();
      });
    }
  };
}
