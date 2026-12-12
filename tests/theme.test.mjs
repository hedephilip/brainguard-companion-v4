import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { THEMES, DEFAULT_THEME, normalizeTheme, nextTheme } from "../src/ui/theme.js";

test("light is the default so a dark-mode phone cannot invert the clinical UI", () => {
  assert.equal(DEFAULT_THEME, "light");
  assert.equal(normalizeTheme(undefined), "light");
  assert.equal(normalizeTheme("nonsense"), "light");
});

test("the retired system value migrates to light instead of leaving no option selected", () => {
  assert.equal(normalizeTheme("system"), "light");

  const storage = fs.readFileSync("src/core/storage.js", "utf8");
  assert.ok(storage.includes('theme: "light"'), "new documents must start light");
  assert.ok(storage.includes('=== "system"'), "old documents must be migrated on load");
});

test("the theme cycle covers every option and returns to the start", () => {
  assert.deepEqual(THEMES, ["light", "dark"]);
  assert.equal(nextTheme("light"), "dark");
  assert.equal(nextTheme("dark"), "light");
  assert.equal(nextTheme("system"), "dark");
});

test("the theme module owns the attribute, so one definition serves both screens", () => {
  const source = fs.readFileSync("src/ui/theme.js", "utf8");
  assert.ok(source.includes('setAttribute("data-theme"'), "theme must set data-theme");
  assert.ok(!source.includes("document.body"), "theme applies to the document element");
});

test("the settings screen exposes a real theme control, not only the drawer shortcut", () => {
  const settings = fs.readFileSync("src/ui/views-settings.js", "utf8");
  assert.ok(settings.includes('name: "theme"'), "Display must offer a theme choice");
  assert.ok(settings.includes('value: "dark"'), "dark must be selectable");
  assert.ok(settings.includes("applyTheme(raw)"), "choosing a theme must apply immediately");
  assert.ok(settings.includes("setProfile({ theme: raw })"), "the theme must persist on the profile");
});

test("resetting accessibility settings does not silently change the theme", () => {
  const settings = fs.readFileSync("src/ui/views-settings.js", "utf8");
  const block = settings.slice(settings.indexOf("const reset = root.querySelector"));
  assert.ok(block.includes('if (name === "theme") return;'), "reset must skip the theme field");
});

test("the app can pull a newer build instead of looking broken", () => {
  const app = fs.readFileSync("src/ui/app.js", "utf8");
  assert.ok(app.includes("reg.update()"), "the worker must be refreshed on launch and on return");
  assert.ok(app.includes("controllerchange"), "a new worker must converge the page");
  assert.ok(
    app.includes('location.hostname === "127.0.0.1"'),
    "the Android shell serves over loopback and must be treated as a secure context"
  );

  const settings = fs.readFileSync("src/ui/views-settings.js", "utf8");
  assert.ok(settings.includes("checkUpdate"), "Display must offer a manual update check");
});

test("every module the app loads is precached for offline use", () => {
  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(sw.includes('"./src/ui/theme.js"'), "theme.js must be in the offline shell");
  assert.ok(sw.includes('"./src/styles/skin-reference.css"'), "the skin must be in the offline shell");
});

test("the reference skin is loaded after the base sheet and keeps the navy brand", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const app = html.indexOf("src/styles/app.css");
  const skin = html.indexOf("src/styles/skin-reference.css");
  assert.ok(app > 0 && skin > app, "the skin must override the base sheet");

  const tokens = fs.readFileSync("src/styles/tokens.css", "utf8");
  assert.ok(tokens.includes("--brand: #0b2545"), "the navy header token must exist");
  assert.ok(!tokens.includes("prefers-color-scheme"), "the OS must not override the light design");
});
