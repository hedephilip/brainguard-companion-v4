/* BrainGuard Companion — application shell.
 *
 * Router, navigation, onboarding, theme, reminders and the lock gate. Views are
 * pure functions of (store, navigation helpers) that return HTML plus a mount
 * function, so nothing in a view reaches into the DOM before it is rendered.
 */

import { t } from "./i18n.js";
import { toast, modal, esc, banner } from "./components.js";
import { createStore, dayKey, shiftDays, SCHEMA_VERSION } from "../core/storage.js";
import { today, log, trends, plan } from "./views-core.js";
import { check, firstaid, emergency, resetCheck } from "./views-check.js";
import { clinic } from "./views-clinic.js";
import { report, privacy, lockScreen } from "./views-more.js";
import { sharing, providers } from "./views-share.js";
import { settings, applyA11y, a11yOf } from "./views-settings.js";
import { tapcheck } from "./views-tapcheck.js";
import { capture } from "./views-capture.js";
import { care } from "./views-care.js";
import { BUILD, buildMismatch } from "../core/version.js";
import { applyTheme as applyThemeShared, nextTheme } from "./theme.js";
import { EMERGENCY_NUMBERS } from "../domain/firstaid.js";

const ROUTES = [
  { id: "today", icon: "home", titleKey: "nav_today", subKey: "sub_today", view: today },
  { id: "log", icon: "log", titleKey: "nav_log", subKey: "sub_log", view: log },
  { id: "capture", icon: "eye", titleKey: "nav_capture", subKey: "sub_capture", view: capture },
  { id: "tapcheck", icon: "tap", titleKey: "nav_tapcheck", subKey: "sub_tapcheck", view: tapcheck },
  { id: "check", icon: "pulse", titleKey: "nav_check", subKey: "sub_check", view: check },
  { id: "care", icon: "bottle", titleKey: "nav_care", subKey: "sub_care", view: care },
  { id: "firstaid", icon: "heart", titleKey: "nav_firstaid", subKey: "sub_firstaid", view: firstaid },
  { id: "trends", icon: "chart", titleKey: "nav_trends", subKey: "sub_trends", view: trends },
  { id: "plan", icon: "plan", titleKey: "nav_plan", subKey: "sub_plan", view: plan },
  { id: "report", icon: "print", titleKey: "nav_report", subKey: "sub_report", view: report },
  { id: "clinic", icon: "shield", titleKey: "nav_clinic", subKey: "sub_clinic", view: clinic },
  { id: "sharing", icon: "lock", titleKey: "nav_sharing", subKey: "sub_sharing", view: sharing },
  { id: "providers", icon: "shield", titleKey: "nav_providers", subKey: "sub_providers", view: providers },
  { id: "privacy", icon: "lock", titleKey: "nav_privacy", subKey: "sub_privacy", view: privacy },
  { id: "settings", icon: "plan", titleKey: "nav_settings", subKey: "sub_settings", view: settings },
  { id: "emergency", icon: "alert", titleKey: "nav_emergency", subKey: "sub_emergency", view: emergency }
];

const TAB_ROUTES = ["today", "log", "check", "trends", "plan"];
/* Theme constants now live in theme.js so the settings screen can share them. */

let store = null;
let current = "today";
let trendDays = 28;
let locked = false;
let reminderTimer = null;
let firstPaint = true;

/* ------------------------------------------------------------------ theme */

function applyTheme(theme) {
  applyThemeShared(theme);
}

function cycleTheme() {
  const doc = store.get();
  const next = nextTheme(doc.profile.theme || "system");
  store.setProfile({ theme: next });
  applyTheme(next);
  toast(`Theme: ${next}`);
}

/* -------------------------------------------------------------------- nav */

function buildNav() {
  const nav = document.getElementById("nav");
  const tabbar = document.getElementById("tabbar");
  if (!nav || !tabbar) return;

  nav.innerHTML = ROUTES.map(
    (route) => `<a href="#/${route.id}" data-route="${route.id}">
      <svg class="ic" aria-hidden="true"><use href="#i-${route.icon}"/></svg>
      <span>${esc(t(route.titleKey))}</span>
    </a>`
  ).join("");

  tabbar.innerHTML = TAB_ROUTES.map((id) => {
    const route = ROUTES.find((r) => r.id === id);
    return `<a href="#/${id}" data-tab="${id}">
      <svg class="ic" aria-hidden="true"><use href="#i-${route.icon}"/></svg>
      <span>${esc(t(route.titleKey))}</span>
    </a>`;
  }).join("");
}

function markNav() {
  document.querySelectorAll("[data-route]").forEach((link) => {
    link.classList.toggle("on", link.getAttribute("data-route") === current);
    if (link.getAttribute("data-route") === current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.querySelectorAll("[data-tab]").forEach((link) => {
    link.classList.toggle("on", link.getAttribute("data-tab") === current);
  });
}

/* ----------------------------------------------------------------- render */

function context() {
  return {
    store,
    boost: null,
    trendDays,
    go,
    render,
    toast,
    setTrendDays(value) {
      trendDays = value;
      render();
    },
    lockNow() {
      locked = true;
      render();
    },
    unlockApp() {
      locked = false;
      render();
    },
    clearDemo
  };
}

function render() {
  const main = document.getElementById("main");

  if (locked) {
    try {
      const view = lockScreen(context());
      main.innerHTML = view.html;
      if (view.mount) view.mount(main);
    } catch {
      main.innerHTML = `<!---->`;
    }
    document.getElementById("pageTitle").textContent = t("lock_title");
    document.getElementById("pageSub").textContent = "";
    return;
  }

  const route = ROUTES.find((r) => r.id === current) || ROUTES[0];

  // A view that throws must not leave a blank screen: the whole point of a
  // single-device health record is that the data is still readable when a
  // render goes wrong.
  try {
    const view = route.view(context());
    document.getElementById("pageTitle").textContent = t(route.titleKey);
    document.getElementById("pageSub").textContent = t(route.subKey);
    main.innerHTML = view.html;
    if (view.mount) view.mount(main);

    const streak = store.streak();
    const pill = document.getElementById("streakPill");
    if (pill) pill.textContent = streak === 0 ? t("t_streak_zero") : t("t_streak", { n: streak });

    markNav();
    document.title = `${t(route.titleKey)} · ${t("app_name")}`;
    announce(`${t(route.titleKey)}. ${t(route.subKey)}`);
    // Focusing main on every render is correct after navigation, but at boot it
    // would skip past the skip link, so the first paint leaves focus alone.
    if (!firstPaint) main.focus({ preventScroll: true });
    firstPaint = false;
    window.scrollTo({ top: 0 });
  } catch (error) {
    renderError(main, route, error);
  }
}

function renderError(main, route, error) {
  const message = error && error.message ? error.message : "Unknown error";
  main.innerHTML = `
    <section class="card">
      <div class="card-head"><div><h2>${esc(t("err_render_title"))}</h2><p>${esc(t("err_render_body"))}</p></div></div>
      <div class="banner danger" style="margin-bottom:var(--s-4)">
        <svg class="ic" aria-hidden="true"><use href="#i-alert"/></svg>
        <div><strong>${esc(route.id)}</strong> · ${esc(message)}</div>
      </div>
      <div style="display:flex;gap:var(--s-2);flex-wrap:wrap">
        <button class="btn" type="button" id="errRetry">${esc(t("err_retry"))}</button>
        <button class="btn ghost" type="button" id="errHome">${esc(t("nav_today"))}</button>
        <button class="btn ghost" type="button" id="errExport">${esc(t("pv_export"))}</button>
      </div>
    </section>`;

  main.querySelector("#errRetry").addEventListener("click", () => render());
  main.querySelector("#errHome").addEventListener("click", () => go("today"));
  main.querySelector("#errExport").addEventListener("click", () => {
    const blob = new Blob([store.exportString()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `brainguard-recovery-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });

  announce(t("err_render_title"));
}

function announce(text) {
  const node = document.getElementById("routeAnnouncer");
  if (node) node.textContent = text;
}

function go(id) {
  if (!ROUTES.some((r) => r.id === id)) return;
  location.hash = `#/${id}`;
}

function route() {
  const raw = (location.hash || "#/today").replace(/^#\/?/, "");
  const id = raw.split("?")[0] || "today";
  const next = ROUTES.some((r) => r.id === id) ? id : "today";
  if (current === "check" && next !== "check") resetCheck();
  current = next;
  render();
}

/* ------------------------------------------------------------- onboarding */

function ageBands() {
  return [
    ["", t("optional")],
    ["under40", t("ob_age_under_40")],
    ["40-54", t("ob_age_40_54")],
    ["55-64", t("ob_age_55_64")],
    ["65plus", t("ob_age_65_plus")]
  ];
}

function sexOptions() {
  return [
    ["", t("optional")],
    ["female", t("ob_sex_female")],
    ["male", t("ob_sex_male")],
    ["other", t("ob_sex_other")]
  ];
}

function firstRun() {
  const doc = store.get();
  if (doc.profile.onboarded) return;

  modal({
    title: t("ob_title"),
    body: `
      <p style="color:var(--ink-2);font-size:var(--fs-13)">${esc(t("ob_intro"))}</p>
      <div class="field" style="margin-top:var(--s-4)">
        <label for="obCountry">${esc(t("ob_country"))}</label>
        <select id="obCountry">
          ${EMERGENCY_NUMBERS.map(
            (row) => `<option value="${row.code}"${row.code === (doc.profile.country || "MY") ? " selected" : ""}>${esc(row.country)}</option>`
          ).join("")}
        </select>
      </div>
      <div class="grid-2">
        <div class="field">
          <label for="obAge">${esc(t("ob_age"))}</label>
          <select id="obAge">${ageBands().map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select>
        </div>
        <div class="field">
          <label for="obSex">${esc(t("ob_sex"))}</label>
          <select id="obSex">${sexOptions().map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select>
        </div>
      </div>
      <fieldset>
        <legend>${esc(t("ob_conditions"))}</legend>
        ${[
          ["bp", "ob_cond_bp"],
          ["diabetes", "ob_cond_diabetes"],
          ["af", "ob_cond_af"],
          ["priorStroke", "ob_cond_stroke"]
        ]
          .map(
            ([key, label]) => `<div class="switch">
              <div class="txt"><b>${esc(t(label))}</b></div>
              <button class="toggle" type="button" role="switch" aria-checked="false" data-cond="${key}" aria-label="${esc(t(label))}"></button>
            </div>`
          )
          .join("")}
      </fieldset>
      <p class="hint">${esc(t("ob_note"))}</p>`,
    actions: [
      {
        label: t("ob_start"),
        primary: true,
        onClick: (dialog) => {
          const country = dialog.querySelector("#obCountry").value;
          const ageBand = dialog.querySelector("#obAge").value;
          const sex = dialog.querySelector("#obSex").value;
          const conditions = {};
          dialog.querySelectorAll("[data-cond]").forEach((button) => {
            conditions[button.getAttribute("data-cond")] = button.getAttribute("aria-checked") === "true";
          });
          store.setProfile({ country, ageBand, sex, conditions, onboarded: true });
          store.logEvent("onboarded");
          render();
        }
      }
    ],
    onMount(dialog) {
      dialog.querySelectorAll("[data-cond]").forEach((button) => {
        button.addEventListener("click", () => {
          button.setAttribute("aria-checked", button.getAttribute("aria-checked") === "true" ? "false" : "true");
        });
      });
    }
  });
}

/* ------------------------------------------------------------------- demo */

function seedDemo() {
  const demo = confirmDemo();
  if (!demo) return;
}

function confirmDemo() {
  modal({
    title: t("demo_note"),
    body: `<p style="color:var(--ink-2);font-size:var(--fs-13)">${esc(t("demo_note"))}</p>`,
    actions: [
      { label: t("cancel") },
      {
        label: t("demo_load"),
        primary: true,
        onClick: () => {
          loadDemo();
        }
      }
    ]
  });
  return true;
}

function loadDemo() {
  const doc = store.get();
  const end = dayKey(Date.now());
  const logs = {};

  for (let i = 27; i >= 0; i -= 1) {
    const key = shiftDays(end, -i);
    const wave = Math.sin(i / 3.1);
    const date = new Date(key + "T00:00:00");
    const weekend = date.getDay() === 0 || date.getDay() === 6;
    logs[key] = {
      sleepH: Math.round((6.75 + wave * 0.5 + (weekend ? 0.4 : 0) - (i < 14 ? 0.8 : 0)) * 10) / 10,
      sleepQ: weekend ? 4 : 3,
      stress: Math.max(1, Math.min(10, Math.round(5 + wave * 1.6))),
      mood: weekend ? 4 : 3,
      moveMin: weekend ? 8 : 14 + Math.round(Math.abs(wave) * 12),
      dietVeg: i % 3 === 0 ? "once" : "twice",
      dietFried: i % 4 === 0 ? "once" : "never",
      dietSalt: i % 5 === 0 ? "once" : "never",
      connect: i % 4 === 0 ? "daily" : "weekly",
      hear: "no",
      vision: "some",
      mindDays: 1 + (i % 2),
      smoke: "none",
      alcohol: "low"
    };
    if (i === 24 || i === 12 || i === 3) {
      logs[key].bpSys = i === 24 ? 132 : i === 12 ? 136 : 138;
      logs[key].bpDia = i === 24 ? 84 : i === 12 ? 86 : 88;
    }
  }

  const sessions = [
    { days: 34, metrics: { tapRate: 3.3, tapCv: 9, speechRate: 4.8, f0Sd: 1.6, pauseRatio: 18, swayRms: 22, rtMedian: 295, rtCv: 14 } },
    { days: 24, metrics: { tapRate: 3.25, tapCv: 10, speechRate: 4.7, f0Sd: 1.7, pauseRatio: 19, swayRms: 24, rtMedian: 300, rtCv: 15 } },
    { days: 12, metrics: { tapRate: 2.7, tapCv: 16, speechRate: 4.5, f0Sd: 2.4, pauseRatio: 26, swayRms: 30, rtMedian: 336, rtCv: 20 } },
    { days: 3, metrics: { tapRate: 2.55, tapCv: 19, speechRate: 4.3, f0Sd: 2.9, pauseRatio: 31, swayRms: 34, rtMedian: 355, rtCv: 24 } }
  ].map((session, index) => ({
    id: `demo${index}`,
    ts: Date.now() - session.days * 86400000,
    kind: "battery",
    metrics: session.metrics,
    quality: { ok: true, level: "fair", notes: [] }
  }));

  doc.logs = logs;
  doc.sessions = sessions;
  doc.checks = [
    {
      id: "demo1",
      ts: Date.now() - 2 * 86400000,
      condition: "stroke",
      level: "emergency",
      answers: { face: "yes", arm: "no", speech: "no" },
      reasons: [{ key: "r_face", vars: {} }],
      reviewed: false,
      note: ""
    },
    {
      id: "demo2",
      ts: Date.now() - 6 * 86400000,
      condition: "diabetes",
      level: "urgent",
      answers: { sugar: 12.4, thirst: "yes" },
      reasons: [{ key: "r_sugar_high", vars: { v: 12.4 } }],
      reviewed: true,
      note: ""
    }
  ];
  doc.plan = null;
  doc.profile.demo = true;
  doc.profile.onboarded = true;
  store.save();
  toast(t("demo_note"));
  go("today");
  render();
}

function clearDemo() {
  store.wipe();
  store.setProfile({ onboarded: true, country: "MY" });
  toast(t("toast_deleted"));
  go("today");
  render();
}

/* -------------------------------------------------------------- reminders */

function scheduleReminder() {
  clearTimeout(reminderTimer);
  const doc = store.get();
  if (!doc.consent.reminders || !doc.settings.reminderEnabled) return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;

  const [hours, minutes] = (doc.settings.reminderTime || "19:30").split(":").map(Number);
  const now = new Date();
  const target = new Date();
  target.setHours(hours || 19, minutes || 30, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  const delay = target - now;

  reminderTimer = setTimeout(() => {
    if (!store.get().logs[dayKey(Date.now())]) {
      new Notification(t("reminder_title"), { body: t("reminder_body"), icon: "src/assets/icon.svg" });
    }
    scheduleReminder();
  }, delay);
}

/* ------------------------------------------------------------------- boot */

function bindGlobal() {
  document.addEventListener("click", (event) => {
    const goTarget = event.target.closest("[data-go]");
    if (goTarget) {
      event.preventDefault();
      go(goTarget.getAttribute("data-go"));
      document.getElementById("sidebar").classList.remove("open");
      return;
    }
    const anchor = event.target.closest('a[href^="#/"]');
    if (anchor) {
      document.getElementById("sidebar").classList.remove("open");
    }
  });

  const sidebar = document.getElementById("sidebar");
  const menuButton = document.getElementById("menuBtn");
  const scrim = document.getElementById("scrim");

  function setDrawer(open) {
    sidebar.classList.toggle("open", open);
    document.body.classList.toggle("drawer-open", open);
    menuButton.setAttribute("aria-expanded", String(open));
    if (scrim) scrim.hidden = !open;
  }

  menuButton.addEventListener("click", () => {
    setDrawer(!sidebar.classList.contains("open"));
  });

  if (scrim) scrim.addEventListener("click", () => setDrawer(false));

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && sidebar.classList.contains("open")) {
      setDrawer(false);
      menuButton.focus();
    }
  });

  // Closing the drawer after a navigation keeps the aria-expanded state honest.
  window.addEventListener("hashchange", () => setDrawer(false));

  document.getElementById("themeBtn").addEventListener("click", cycleTheme);

  window.addEventListener("hashchange", route);

  const langSel = document.getElementById("langSel");
  if (langSel) {
    langSel.innerHTML = `<option value="en" selected>English</option>`;
    langSel.disabled = true;
    langSel.setAttribute("aria-label", "English");
  }
}

/* The hosted copy is a demonstration. The complete build lives on the owner's
 * machine, so the site says so rather than implying it is the production
 * service. */
function markDemoBuild() {
  const host = location.hostname;
  const hosted = host.endsWith("github.io") || host.endsWith("githack.com");
  if (!hosted) return;
  const footer = document.querySelector("footer");
  if (!footer || footer.querySelector(".demo-chip")) return;
  const chip = document.createElement("span");
  chip.className = "pill warn demo-chip";
  chip.textContent = "Demo build - not a clinical service";
  chip.style.marginLeft = "8px";
  footer.appendChild(chip);
}

/* A tap should feel like a tap. Suppressed entirely under reduced motion. */
function wireHaptics() {
  document.addEventListener(
    "pointerdown",
    (event) => {
      const hit = event.target.closest("button, .btn, .pc-card, .choice, .gm-move, a");
      if (!hit) return;
      if (document.documentElement.getAttribute("data-motion") === "reduced") return;
      if (typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(8);
        } catch {
          /* Vibration is a nicety, never a dependency. */
        }
      }
    },
    { passive: true }
  );
}

function boot() {
  /* A stale tab can run old modules beside a new shell. Reload once to converge
   * rather than rendering a half-updated app. */
  if (buildMismatch(document.body.dataset.build)) {
    try {
      if (!sessionStorage.getItem("bgBuildReload")) {
        sessionStorage.setItem("bgBuildReload", BUILD);
        location.reload();
        return;
      }
    } catch {
      /* Private mode without storage: fall through and render what we have. */
    }
  }
  store = createStore();
  applyTheme(store.get().profile.theme || "system");
  applyA11y(a11yOf(store.get()));
  markDemoBuild();
  wireHaptics();
  locked = store.isLocked();

  buildNav();
  bindGlobal();
  route();

  if (!locked) {
    firstRun();
    scheduleReminder();
  }

  /* Service workers need a secure context. https covers the hosted demo, and
   * http://127.0.0.1 is also a secure context — the Android shell serves over
   * it, so excluding it meant the APK never got offline caching at all. */
  const swSecure =
    "serviceWorker" in navigator &&
    (location.protocol === "https:" || location.hostname === "127.0.0.1" || location.hostname === "localhost");

  if (swSecure) {
    navigator.serviceWorker
      .register("sw.js")
      .then((reg) => {
        /* Ask for a fresh worker on launch and whenever the app returns to the
         * foreground. A phone holding an old bundle looks exactly like a broken
         * layout, so it has to converge without the user knowing to clear data. */
        reg.update().catch(() => {});
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") reg.update().catch(() => {});
        });
      })
      .catch(() => {});

    let converged = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (converged) return;
      try {
        if (sessionStorage.getItem("bgSwReload") === BUILD) return;
        sessionStorage.setItem("bgSwReload", BUILD);
      } catch {
        /* Private mode without storage: converge once anyway. */
      }
      converged = true;
      location.reload();
    });
  }

  // The lock button is only meaningful once a passphrase exists.
  const lockButton = document.getElementById("lockBtn");
  if (lockButton) {
    lockButton.hidden = !store.hasEnvelope() && !store.get().profile.onboarded;
    lockButton.addEventListener("click", () => {
      if (store.hasEnvelope()) {
        locked = true;
        render();
      }
    });
  }

  window.__BG = { store, version: SCHEMA_VERSION, seedDemo: loadDemo, clearDemo, go };
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
