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
