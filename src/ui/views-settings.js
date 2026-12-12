/* BrainGuard Companion — display and accessibility settings.
 *
 * Everything here is a presentation choice stored on this device. Nothing is
 * sent anywhere, and the settings survive a reload because they live in the same
 * local record as the rest of the app.
 */

import { t } from "./i18n.js";
import { card, esc, toast, banner } from "./components.js";

import { applyTheme } from "./theme.js";

export const DEFAULT_A11Y = {
  scale: 100,
  contrast: "standard",
  motion: "full",
  spacing: "comfortable"
};

const SCALES = [100, 115, 130, 150];

export function a11yOf(doc) {
  return Object.assign({}, DEFAULT_A11Y, (doc.settings && doc.settings.a11y) || {});
}

/* Applied on <html> so print, dialogs and the shell all inherit it. */
export function applyA11y(prefs) {
  const root = document.documentElement;
  root.style.setProperty("--a11y-scale", String((prefs.scale || 100) / 100));
  root.setAttribute("data-contrast", prefs.contrast === "high" ? "high" : "standard");
  root.setAttribute("data-motion", prefs.motion === "reduced" ? "reduced" : "full");
  root.setAttribute("data-spacing", prefs.spacing === "spacious" ? "spacious" : "comfortable");
}

function choiceGroup({ name, legend, options, current, hint }) {
  return `
    <fieldset class="choice-set" role="radiogroup" aria-label="${esc(legend)}">
      <legend>${esc(legend)}</legend>
      ${hint ? `<p class="tag">${esc(hint)}</p>` : ""}
      <div class="choice-row">
        ${options
          .map(
            (option) => `
          <label class="choice ${option.value === current ? "is-on" : ""}">
            <input type="radio" name="${esc(name)}" value="${esc(String(option.value))}" ${option.value === current ? "checked" : ""}>
            <span>${esc(option.label)}</span>
          </label>`
          )
          .join("")}
      </div>
    </fieldset>`;
}

export function settings(ctx) {
  const prefs = a11yOf(ctx.store.get());

  return {
    html: `
      <section class="card">
        <div class="card-head">
          <div>
            <h2>${esc(t("set_title"))}</h2>
            <p>${esc(t("set_sub"))}</p>
          </div>
        </div>

        <div class="set-grid">
          ${choiceGroup({
            name: "scale",
            legend: t("set_text_size"),
            hint: t("set_text_size_hint"),
            current: prefs.scale,
            options: SCALES.map((value) => ({ value, label: `${value}%` }))
          })}

          ${choiceGroup({
            name: "contrast",
            legend: t("set_contrast"),
            hint: t("set_contrast_hint"),
            current: prefs.contrast,
            options: [
              { value: "standard", label: t("set_standard") },
              { value: "high", label: t("set_high") }
            ]
          })}

          ${choiceGroup({
            name: "spacing",
            legend: t("set_spacing"),
            hint: t("set_spacing_hint"),
            current: prefs.spacing,
            options: [
              { value: "comfortable", label: t("set_comfortable") },
              { value: "spacious", label: t("set_spacious") }
            ]
          })}

          ${choiceGroup({
            name: "motion",
            legend: t("set_motion"),
            hint: t("set_motion_hint"),
            current: prefs.motion,
            options: [
              { value: "full", label: t("set_full") },
              { value: "reduced", label: t("set_reduced") }
            ]
          })}

          ${choiceGroup({
            name: "theme",
            legend: t("set_theme"),
            hint: t("set_theme_hint"),
            current: ctx.store.get().profile.theme || "system",
            options: [
              { value: "system", label: t("set_theme_system") },
              { value: "light", label: t("set_theme_light") },
              { value: "dark", label: t("set_theme_dark") }
            ]
          })}
        </div>

        <div class="preview-box" id="a11yPreview" aria-live="polite">
          <p class="preview-title">${esc(t("set_preview_title"))}</p>
          <p>${esc(t("set_preview_body"))}</p>
          <p class="tag">${esc(t("set_preview_tag"))}</p>
        </div>

        <div class="row-actions">
          <button class="btn ghost" type="button" id="resetA11y">${esc(t("set_reset"))}</button>
          <button class="btn ghost" type="button" id="checkUpdate">${esc(t("set_update"))}</button>
        </div>
      </section>

      <div class="stack">
        ${banner("info", `<strong>${esc(t("set_local_note"))}</strong>`)}
      </div>`,
    mount(root) {
      const save = (patch) => {
        ctx.store.update((doc) => {
          doc.settings = doc.settings || {};
          doc.settings.a11y = Object.assign({}, a11yOf(doc), patch);
        });
        applyA11y(a11yOf(ctx.store.get()));
        root.querySelectorAll(".choice").forEach((label) => {
          const input = label.querySelector("input");
          label.classList.toggle("is-on", input.checked);
        });
        toast(t("set_saved"), "success");
      };

      root.querySelectorAll('input[type="radio"]').forEach((input) => {
        input.addEventListener("change", () => {
          const name = input.getAttribute("name");
          const raw = input.value;

          /* Theme lives on the profile, not in the a11y block, and it applies
           * immediately rather than on the next render. */
          if (name === "theme") {
            ctx.store.setProfile({ theme: raw });
            applyTheme(raw);
            root.querySelectorAll(".choice").forEach((label) => {
              label.classList.toggle("is-on", label.querySelector("input").checked);
            });
            toast(t("set_saved"), "success");
            return;
          }

          const value = name === "scale" ? Number(raw) : raw;
          save({ [name]: value });
        });
      });

      const update = root.querySelector("#checkUpdate");
      if (update) {
        update.addEventListener("click", async () => {
          if (!("serviceWorker" in navigator)) {
            toast(t("set_update_unavailable"), "warning");
            return;
          }
          try {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg) await reg.update();
            toast(t("set_update_checking"), "info");
            setTimeout(() => location.reload(), 1200);
          } catch {
            toast(t("set_update_failed"), "warning");
          }
        });
      }

      const reset = root.querySelector("#resetA11y");
      if (reset) {
        reset.addEventListener("click", () => {
          save({ ...DEFAULT_A11Y });
          root.querySelectorAll('input[type="radio"]').forEach((input) => {
            const name = input.getAttribute("name");
            /* Reset restores accessibility defaults only; it must not silently
             * change the theme the person chose. */
            if (name === "theme") return;
            const value = DEFAULT_A11Y[name];
            input.checked = String(value) === input.value;
            input.closest(".choice").classList.toggle("is-on", input.checked);
          });
        });
      }
    }
  };
}
