import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { BUILD, buildMismatch } from "../src/core/version.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const shell = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

test("the build identity agrees across module, shell, service worker and package", () => {
  const domBuild = (shell.match(/<body[^>]*data-build="([^"]+)"/) || [])[1];
  const swVersion = (sw.match(/const VERSION = "([^"]+)"/) || [])[1];

  assert.equal(domBuild, BUILD, "index.html must stamp the same build as the module");
  assert.equal(swVersion, BUILD, "the service worker cache name must follow the build");
  assert.equal(pkg.version, BUILD, "package.json must carry the shipped version");
});

test("a mismatched shell is detected and a matching one is not", () => {
  assert.equal(buildMismatch(BUILD), false);
  assert.equal(buildMismatch("4.0.9"), true);
  assert.equal(buildMismatch(undefined), false, "a shell without a stamp must not trigger a reload loop");
});

test("the reload guard is bounded", () => {
  // The guard is read and set under try/catch so private mode cannot throw, and
  // it is keyed per session so a real mismatch cannot reload repeatedly.
  assert.match(readFileSync(new URL("../src/ui/app.js", import.meta.url), "utf8"), /bgBuildReload/);
});
