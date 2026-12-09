import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(js|css|html|webmanifest)$/.test(full)) out.push(full);
  }
  return out;
}

const runtimeFiles = [
  resolve(root, "index.html"),
  resolve(root, "sw.js"),
  resolve(root, "manifest.webmanifest"),
  ...walk(resolve(root, "src"))
];

const withoutComments = (text) =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

test("the runtime makes no network requests", () => {
  const offenders = [];
  for (const file of runtimeFiles) {
    const text = withoutComments(readFileSync(file, "utf8"));
    const hits = text.match(/https?:\/\/[^\s"'`)]+/g) || [];
    // SVGs legitimately declare the namespace; that is not a request.
    const real = hits.filter((url) => !url.startsWith("http://www.w3.org/"));
    if (real.length) offenders.push(`${file}: ${real.join(", ")}`);
  }
  assert.deepEqual(offenders, [], `remote references found:\n${offenders.join("\n")}`);
});

test("no fetch, XHR or beacon calls exist in the runtime", () => {
  const offenders = [];
  for (const file of runtimeFiles) {
    if (!file.endsWith(".js")) continue;
    if (file.endsWith("sw.js")) continue; // the service worker is the HTTP client; it must fetch
    const text = withoutComments(readFileSync(file, "utf8"));
    if (/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|importScripts\s*\(\s*["']https/.test(text)) {
      offenders.push(file);
    }
  }
  assert.deepEqual(offenders, [], `network primitives found: ${offenders.join(", ")}`);
});

test("no placeholders were left behind", () => {
  const offenders = [];
  for (const file of runtimeFiles) {
    const text = readFileSync(file, "utf8");
    if (/\bTODO\b|\bFIXME\b|Lorem ipsum|PLACEHOLDER_[A-Z]/.test(text)) offenders.push(file);
  }
  assert.deepEqual(offenders, [], `placeholders found: ${offenders.join(", ")}`);
});

test("every page has exactly one h1 target and landmark structure", () => {
  const html = readFileSync(resolve(root, "index.html"), "utf8");
  assert.equal((html.match(/<h1/g) || []).length, 1, "exactly one h1 in the shell");
  assert.ok(html.includes('<main id="main"'), "a main landmark exists");
  assert.ok(html.includes('aria-label="Primary"'), "navigation is labelled");
  assert.ok(html.includes('role="status"'), "the toast is announced");
});

test("accessible names exist for icon-only controls", () => {
  const html = readFileSync(resolve(root, "index.html"), "utf8");
  const buttons = [...html.matchAll(/<button[^>]*class="icon-btn[^"]*"[^>]*>/g)].map((m) => m[0]);
  assert.ok(buttons.length >= 3);
  for (const button of buttons) {
    assert.ok(/aria-label="[^"]+"/.test(button), `unlabelled control: ${button}`);
  }
});

test("images carry alt text and the document declares its language", () => {
  const html = readFileSync(resolve(root, "index.html"), "utf8");
  const images = [...html.matchAll(/<img[^>]*>/g)].map((m) => m[0]);
  for (const image of images) assert.ok(/alt="/.test(image), `image without alt: ${image}`);
  assert.match(html, /<html lang="en"/);
  assert.match(html, /<meta name="color-scheme"/);
});

test("the stylesheet defines focus, reduced motion and forced colours", () => {
  const css = readFileSync(resolve(root, "src/styles/app.css"), "utf8");
  assert.ok(css.includes(":focus-visible"));
  assert.ok(css.includes("prefers-reduced-motion"));
  assert.ok(css.includes("forced-colors"));
  assert.ok(!/font-size:\s*(?:[0-9]|1[01])px/.test(css), "no text below 12px in CSS");
});

test("no inline event handlers are used anywhere", () => {
  const offenders = [];
  for (const file of runtimeFiles) {
    if (!file.endsWith(".js") && !file.endsWith(".html")) continue;
    const text = readFileSync(file, "utf8");
    if (/\son(click|change|input|submit)\s*=/.test(text)) offenders.push(file);
  }
  assert.deepEqual(offenders, [], `inline handlers found: ${offenders.join(", ")}`);
});

test("modules do not touch the DOM at import time", () => {
  // A top-level document/localStorage reference would break the Node test run.
  const domainFiles = walk(resolve(root, "src")).filter((f) =>
    /\/(domain|report|core)\//.test(f.replace(/\\/g, "/"))
  );
  for (const file of domainFiles) {
    const text = readFileSync(file, "utf8");
    const topLevelDom = /^(?:const|let|var)\s+\w+\s*=\s*document\./m.test(text);
    assert.equal(topLevelDom, false, `${file} reads the DOM at module scope`);
  }
});

test("the shell ships an error surface and a route announcer", () => {
  const html = readFileSync(resolve(root, "index.html"), "utf8");
  assert.ok(html.includes('id="routeAnnouncer"'), "route changes must be announced");
  assert.ok(html.includes('id="scrim"'), "the drawer needs a dismissible backdrop");
  assert.ok(html.includes('role="status"'), "a polite live region exists");
});

test("busy, toast and skeleton states are styled", () => {
  const css = readFileSync(resolve(root, "src/styles/app.css"), "utf8");
  for (const needle of [".spinner", ".toast.error", ".toast.success", ".skeleton", ".scrim", ".status-line"]) {
    assert.ok(css.includes(needle), `missing style: ${needle}`);
  }
  const components = readFileSync(resolve(root, "src/ui/components.js"), "utf8");
  assert.ok(components.includes("export function setBusy"));
  assert.ok(components.includes('kind === "error" ? "assertive" : "polite"'), "errors must be announced assertively");
});

test("the report screen exposes every PDF option", () => {
  const view = readFileSync(resolve(root, "src/ui/views-more.js"), "utf8");
  for (const option of ["domains", "factors", "flags", "checks", "sensors"]) {
    assert.ok(view.includes(`data-opt="${option}"`) || view.includes(`["${option}"`), `missing PDF option: ${option}`);
  }
  assert.ok(view.includes("buildClinicalReport"), "the view must use the shared builder");
  assert.ok(view.includes("aria-live"), "generation status must be announced");
  assert.ok(view.includes("setBusy"), "generation must show a busy state");
});
test("print and download are rendered from one document model", async () => {
  const view = readFileSync(new URL("../src/ui/views-more.js", import.meta.url), "utf8");
  assert.ok(/clinicalReportModel/.test(view), "the report view must build the printable copy from the model");
  assert.ok(/blocksToHtml\(\s*[\s\S]{0,600}?fingerprint\s*\)/.test(view), "the printed copy must carry the fingerprint");
  assert.ok(/document\.body\.dataset\.print = "doc"/.test(view), "printing must switch the view into document mode");
  assert.ok(!/addEventListener\("click", \(\) => window\.print\(\)\)/.test(view), "print must not dump the interactive DOM to paper");
});

test("the printed document is styled for paper, not for the screen", async () => {
  const css = readFileSync(new URL("../src/styles/print.css", import.meta.url), "utf8");
  assert.ok(/#printDoc\s*\{\s*display: none;/.test(css), "the print document stays hidden on screen");
  assert.ok(/body\[data-print="doc"\] \.report-view > \*/.test(css), "the interactive view is hidden while printing");
  assert.ok(/\.pd-table/.test(css), "printed tables need their own rules");
});
test("legend colour and motion layer are defined with accessibility escapes", () => {
  const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");

  // Red accent on the domain labels, per theme, with a high-contrast variant
  // that is darker on light surfaces rather than lighter.
  assert.match(css, /--legend-ink:\s*#b3122a/, "standard red must be defined");
  assert.match(css, /html\[data-theme="dark"\][\s\S]{0,120}--legend-ink:\s*#ff6b6b/, "dark theme red");
  assert.match(
    css,
    /html\[data-contrast="high"\]\s*\{[\s\S]{0,120}--legend-ink:\s*#8d0d21/,
    "high contrast on light must use the darker red"
  );
  assert.match(
    css,
    /html\[data-contrast="high"\]\[data-theme="dark"\][\s\S]{0,140}--legend-ink:\s*#ff9a9a/,
    "high contrast on dark must use the lighter red"
  );

  // The legend must be able to shrink instead of overflowing its card.
  assert.match(css, /\.radar-legend\s*\{[\s\S]{0,200}grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(css, /\.radar-legend li\s*\{[\s\S]{0,120}min-width:\s*0/);

  // Motion layer plus both reduced-motion escapes.
  assert.match(css, /@keyframes bg-rise/);
  assert.match(css, /main > section,[\s\S]{0,80}animation:\s*bg-rise/);
  assert.match(css, /html\[data-motion="reduced"\]/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});
