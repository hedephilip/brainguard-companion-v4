/* BrainGuard Companion — UI primitives.
 *
 * Small, dependency-free builders that return HTML strings, plus the three
 * behaviours that cannot be expressed as strings: the modal (with a real focus
 * trap), the toast, and the charts.
 *
 * Accessibility is implemented here once rather than per view: every dialog
 * moves focus in, traps Tab, closes on Escape and restores focus on close.
 */

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

export function attr(name, value) {
  if (value === false || value == null) return "";
  if (value === true) return ` ${name}`;
  return ` ${name}="${esc(value)}"`;
}

/* ------------------------------------------------------------------ text */

export function fmtDate(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function fmtTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function fmtDateTime(ts) {
  return `${fmtDate(ts)} · ${fmtTime(ts)}`;
}

export function relDays(ts, now = Date.now()) {
  const days = Math.round((now - ts) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

/* --------------------------------------------------------------- pieces */

export function card({ title, sub, body, actions, id, className }) {
  return `
    <section class="card${className ? " " + className : ""}"${id ? ` id="${esc(id)}"` : ""}>
      ${title ? `<div class="card-head"><div><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ""}</div>${actions || ""}</div>` : ""}
      ${body || ""}
    </section>`;
}

export function pill(text, kind) {
  return `<span class="pill${kind ? " " + kind : ""}">${esc(text)}</span>`;
}

export function banner(kind, html, icon) {
  const glyph = icon || (kind === "danger" ? "alert" : kind === "warn" ? "alert" : "info");
  return `<div class="banner ${kind}"><svg class="ic" aria-hidden="true"><use href="#i-${glyph}"/></svg><div>${html}</div></div>`;
}

export function empty(title, body) {
  return `<div class="empty"><b>${esc(title)}</b>${body ? esc(body) : ""}</div>`;
}

export function bar(ratio, label) {
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  return `<div class="bar" role="img" aria-label="${esc(label || pct + "%")}"><i style="width:${pct}%"></i></div>`;
}

/* ---------------------------------------------------------------- charts */

export function ringSvg(value, { size = 132, label = "", partial = false } = {}) {
  const stroke = 9;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = value == null ? 0 : Math.max(0, Math.min(100, value)) / 100;
  const dash = circumference * pct;
  const colour = value == null ? "var(--line-strong)" : partial ? "var(--warn)" : "var(--accent)";
  return `
    <div class="ring-wrap" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img"
           aria-label="${esc(label)} ${value == null ? "not available" : value + " out of 100"}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="var(--surface-3)" stroke-width="${stroke}"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="${colour}" stroke-width="${stroke}"
                stroke-linecap="round" stroke-dasharray="${dash} ${circumference - dash}"
                transform="rotate(-90 ${size / 2} ${size / 2})"/>
      </svg>
      <div class="ring-label">
        <span class="num">${value == null ? "—" : Math.round(value)}</span>
        <span class="cap">${partial ? "PARTIAL" : "INDEX"}</span>
      </div>
    </div>`;
}

export function radarSvg(domains, labels, { size = 220 } = {}) {
  const entries = Object.keys(domains);
  const count = entries.length;
  if (!count) return "";
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 46;

  const point = (index, ratio) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    return [cx + Math.cos(angle) * radius * ratio, cy + Math.sin(angle) * radius * ratio];
  };

  const rings = [0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const pts = entries.map((_, i) => point(i, ratio).map((n) => n.toFixed(1)).join(",")).join(" ");
      return `<polygon points="${pts}" fill="none" stroke="var(--line)" stroke-width="1"/>`;
    })
    .join("");

  const axes = entries
    .map((_, i) => {
      const [x, y] = point(i, 1);
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--line-soft)" stroke-width="1"/>`;
    })
    .join("");

  const values = entries
    .map((key, i) => {
      const value = domains[key];
      const ratio = value == null ? 0 : Math.max(0.05, Math.min(1, value / 100));
      return point(i, ratio).map((n) => n.toFixed(1)).join(",");
    })
    .join(" ");

  const dots = entries
    .map((key, i) => {
      const value = domains[key];
      if (value == null) return "";
      const ratio = Math.max(0.05, Math.min(1, value / 100));
      const [x, y] = point(i, ratio);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="var(--accent)"/>`;
    })
    .join("");

  const legend = `<ul class="radar-legend">${entries
    .map((key) => {
      const value = domains[key];
      return `<li><span class="dot" aria-hidden="true"></span><span>${esc(labels[key] || key)}</span><span class="val">${
        value == null ? "—" : Math.round(value)
      }</span></li>`;
    })
    .join("")}</ul>`;

  return `
    <div class="radar-wrap">
      <svg viewBox="0 0 ${size} ${size}" role="img"
           aria-label="Domain scores: ${esc(entries.map((k) => `${labels[k] || k} ${domains[k] == null ? "no data" : domains[k]}`).join(", "))}">
        ${rings}${axes}
        <polygon points="${values}" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.6"/>
        ${dots}
      </svg>
      ${legend}
    </div>`;
}

export function sparkSvg(points, { height = 42, colour = "var(--accent)" } = {}) {
  const values = (points || []).map((p) => (typeof p === "number" ? p : p.v)).filter((v) => Number.isFinite(v));
  if (values.length < 2) return `<div class="spark" aria-hidden="true"></div>`;
  const width = 120;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const path = values
    .map((v, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(height - 4 - ((v - min) / span) * (height - 8)).toFixed(1)}`)
    .join(" ");
  return `<svg class="spark" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
      <path d="${path}" fill="none" stroke="${colour}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>`;
}

/* ----------------------------------------------------------------- modal */

let modalStack = [];

export function modal({ title, body, actions = [], onMount, closeLabel = "Close" }) {
  const root = document.getElementById("modalRoot");
  const previouslyFocused = document.activeElement;
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";

  const actionHtml = actions
    .map(
      (action, index) =>
        `<button class="btn${action.primary ? "" : " ghost"}" type="button" data-action="${index}">${esc(action.label)}</button>`
    )
    .join("");

  backdrop.innerHTML = `
    <div class="modal modal-shell" role="dialog" aria-modal="true" aria-labelledby="modalTitle" tabindex="-1">
      <button class="icon-btn modal-close" type="button" aria-label="${esc(closeLabel)}" data-close="1">
        <svg class="ic" aria-hidden="true"><use href="#i-close"/></svg>
      </button>
      <h2 id="modalTitle">${esc(title || "")}</h2>
      <div class="modal-body">${body || ""}</div>
      ${actionHtml ? `<div class="modal-actions">${actionHtml}</div>` : ""}
    </div>`;

  root.appendChild(backdrop);
  const dialog = backdrop.querySelector(".modal");
  const handle = { close };

  function focusables() {
    return Array.from(
      dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
    ).filter((node) => !node.disabled && node.offsetParent !== null);
  }

  function onKeydown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const items = focusables();
    if (!items.length) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function close() {
    document.removeEventListener("keydown", onKeydown, true);
    backdrop.remove();
    modalStack = modalStack.filter((m) => m !== handle);
    document.body.classList.toggle("modal-open", modalStack.length > 0);
    if (previouslyFocused && typeof previouslyFocused.focus === "function") {
      previouslyFocused.focus();
    }
  }

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) close();
  });
  backdrop.querySelector("[data-close]").addEventListener("click", close);
  actions.forEach((action, index) => {
    const button = backdrop.querySelector(`[data-action="${index}"]`);
    if (!button) return;
    button.addEventListener("click", () => {
      const keepOpen = action.onClick ? action.onClick(dialog) === false : false;
      if (!keepOpen) close();
    });
  });

  document.addEventListener("keydown", onKeydown, true);
  modalStack.push(handle);
  document.body.classList.add("modal-open");

  const firstField = dialog.querySelector("input, select, textarea");

  /* Focusing a field scrolls it into view, which opened this dialog already
   * scrolled to the last question — the intro copy and the first fields were
   * off-screen. Focus without scrolling, then pin the body to the top. */
  (firstField || dialog).focus({ preventScroll: true });
  const bodyEl = dialog.querySelector(".modal-body");
  if (bodyEl) bodyEl.scrollTop = 0;
  if (onMount) onMount(dialog);

  return handle;
}

/* ----------------------------------------------------------------- toast */

let toastTimer = null;

/* kind: "info" | "success" | "error". Errors are announced assertively and stay
 * on screen longer, because a failure the user misses is worse than a slow one. */
export function toast(message, kind = "info") {
  const node = document.getElementById("toast");
  if (!node) return;
  node.textContent = message;
  node.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
  node.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.className = "toast";
  }, kind === "error" ? 5000 : 2600);
}

/* Puts a button into a real busy state: disabled, aria-busy, and a spinner that
 * replaces the label without collapsing the button width. */
export function setBusy(button, busy, label) {
  if (!button) return;
  if (busy) {
    if (!button.dataset.idleLabel) button.dataset.idleLabel = button.innerHTML;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${esc(label || "Working")}</span>`;
  } else {
    button.disabled = false;
    button.removeAttribute("aria-busy");
    if (button.dataset.idleLabel) {
      button.innerHTML = button.dataset.idleLabel;
      delete button.dataset.idleLabel;
    }
  }
}

export function skeleton(lines = 3) {
  return `<div class="skeleton" aria-hidden="true">${Array.from({ length: lines })
    .map((_, i) => `<span style="width:${[92, 78, 61][i % 3]}%"></span>`)
    .join("")}</div>`;
}

/* A persistent inline status line for long actions (PDF generation), announced
 * politely so it does not interrupt a screen reader mid-sentence. */
export function statusLine(id, text, kind = "info") {
  return `<p class="status-line ${kind}" id="${esc(id)}" role="status" aria-live="polite">${esc(text)}</p>`;
}

/* -------------------------------------------------------------- confirm */

export function confirmDialog({ title, body, okLabel = "Delete", onOk, danger = true }) {
  return modal({
    title,
    body: `<p>${esc(body)}</p>`,
    actions: [
      { label: "Cancel" },
      {
        label: okLabel,
        primary: !danger,
        onClick: () => {
          if (onOk) onOk();
        }
      }
    ]
  });
}
