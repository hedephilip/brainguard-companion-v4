import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { THEMES, nextTheme } from "../src/ui/theme.js";

test("the theme cycle covers every option and returns to the start", () => {
  assert.deepEqual(THEMES, ["system", "light", "dark"]);
  assert.equal(nextTheme("system"), "light");
  assert.equal(nextTheme("light"), "dark");
  assert.equal(nextTheme("dark"), "system");
});

test("an unknown theme falls back to system rather than throwing", () => {
  assert.equal(nextTheme("nonsense"), "system");
  assert.equal(nextTheme(undefined), "system");
});

test("the theme module owns the attribute, so one definition serves both screens", () => {
  const source = fs.readFileSync("src/ui/theme.js", "utf8");
  assert.ok(source.includes('setAttribute("data-theme"'), "theme must set data-theme");
  assert.ok(source.includes("removeAttribute"), "system must clear data-theme");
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

test("every module the settings screen touches is precached for offline use", () => {
  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(sw.includes('"./src/ui/theme.js"'), "theme.js must be in the offline shell");
});
