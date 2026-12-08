import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname, posix } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sw = readFileSync(resolve(root, "sw.js"), "utf8");

function assetList() {
  const block = sw.slice(sw.indexOf("const ASSETS = ["), sw.indexOf("];", sw.indexOf("const ASSETS = [")));
  return [...block.matchAll(/"\.\/([^"]*)"/g)].map((m) => m[1]).filter(Boolean);
}

test("every asset the service worker caches exists on disk", () => {
  const assets = assetList();
  assert.ok(assets.length >= 20, "the shell should cache the whole app");
  const missing = assets.filter((asset) => !existsSync(resolve(root, asset)));
  assert.deepEqual(missing, [], `missing from disk: ${missing.join(", ")}`);
});

test("every module imported by the shell is cached", () => {
  const assets = new Set(assetList());
  const entry = readFileSync(resolve(root, "src/ui/app.js"), "utf8");
  const imports = [...entry.matchAll(/from\s+"(\.[^"]+)"/g)].map((m) => m[1]);

  // Imports are relative to src/ui, so resolve them the same way a browser would.
  const resolved = imports.map((path) => posix.normalize(posix.join("src/ui", path)));

  const missing = resolved.filter((path) => !assets.has(path));
  assert.deepEqual(missing, [], `not cached: ${missing.join(", ")}`);
});

test("the cache name is versioned so a deploy invalidates the old shell", () => {
  assert.match(sw, /const VERSION = "\d+\.\d+\.\d+"/);
});

test("the service worker makes no cross-origin requests", () => {
  const withoutComments = sw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.ok(!/https?:\/\//.test(withoutComments), "the shell must not reference a remote origin");
  assert.ok(withoutComments.includes("url.origin !== self.location.origin"));
});

test("the manifest points at files that exist", () => {
  const manifest = JSON.parse(readFileSync(resolve(root, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./");
  for (const icon of manifest.icons) {
    assert.ok(existsSync(resolve(root, icon.src)), `missing icon ${icon.src}`);
    assert.equal(icon.type, "image/svg+xml");
  }
});

test("index.html loads only local assets and declares a language", () => {
  const html = readFileSync(resolve(root, "index.html"), "utf8");
  assert.match(html, /<html lang="en"/);
  assert.ok(!/https?:\/\//.test(html), "no remote assets in the shell");
  assert.ok(html.includes('type="module"'));
  assert.ok(html.includes('rel="manifest"'));
  assert.ok(html.includes("skip-link"), "a skip link is not optional");
});
