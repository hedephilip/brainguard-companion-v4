import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  CAMERA_ERRORS,
  LENSES,
  PRESETS,
  lensFor,
  mapCameraError,
  mirrorPreview,
  otherLens,
  presetFor,
  torchAdvice,
  videoConstraints
} from "../src/domain/capture.js";

test("every preset declares the lens that target actually needs", () => {
  for (const preset of PRESETS) {
    assert.ok(LENSES.includes(preset.lens), `${preset.id} needs a valid lens, got ${preset.lens}`);
  }
});

test("targets you photograph on yourself use the front lens", () => {
  // You cannot photograph your own conjunctiva with a rear camera.
  for (const id of ["eyes", "mouth", "face"]) {
    assert.equal(presetFor(id).lens, "user", `${id} must default to the front lens`);
  }
});

test("targets that need distance or a second person use the rear lens", () => {
  for (const id of ["ears", "skin", "gait"]) {
    assert.equal(presetFor(id).lens, "environment", `${id} must default to the rear lens`);
  }
});

test("lensFor falls back to the rear lens rather than guessing", () => {
  assert.equal(lensFor("eyes"), "user");
  assert.equal(lensFor("gait"), "environment");
  assert.equal(lensFor("not-a-preset"), "environment");
  assert.equal(lensFor(undefined), "environment");
});

test("the lens switch always moves to the other lens", () => {
  assert.equal(otherLens("user"), "environment");
  assert.equal(otherLens("environment"), "user");
  assert.equal(otherLens("nonsense"), "user");
});

test("capture constraints request the chosen lens at a usable size", () => {
  const front = videoConstraints("user");
  assert.equal(front.facingMode, "user");
  assert.equal(front.width.ideal, 1280);
  assert.equal(front.height.ideal, 960);

  const rear = videoConstraints("environment");
  assert.equal(rear.facingMode, "environment");

  // A hard facingMode would throw on single-camera tablets, so it must stay a hint.
  assert.equal(typeof rear.facingMode, "string");
  assert.equal(rear.exact, undefined);
});

test("only the front preview is mirrored, and the capture never is", () => {
  assert.equal(mirrorPreview("user"), true);
  assert.equal(mirrorPreview("environment"), false);
});

test("the flash is never offered from the front lens", () => {
  // Dark scene, a target where flash is normally allowed: still refused.
  const dark = torchAdvice(0.05, "mouth", "user");
  assert.equal(dark.action, "off");
  assert.equal(dark.reason, "front_no_torch");

  // And it stays refused even on the darkest possible frame.
  assert.equal(torchAdvice(0, "mouth", "user").action, "off");
});

test("rear-lens flash behaviour is unchanged by the lens argument", () => {
  assert.equal(torchAdvice(0.1, "mouth", "environment").action, "on");
  assert.equal(torchAdvice(0.1, "eyes", "environment").reason, "target_glare");
  assert.equal(torchAdvice(0.7, "mouth", "environment").reason, "adequate_light");
});

test("the two-argument form still behaves as the rear lens", () => {
  // Existing call sites and older tests must not silently change meaning.
  assert.equal(torchAdvice(0.1, "mouth").action, "on");
  assert.equal(torchAdvice(0.1, "eyes").reason, "target_glare");
});

test("a denied permission is a denied permission, not a mystery", () => {
  const denied = mapCameraError({ name: "NotAllowedError" });
  assert.equal(denied.code, "denied");
  assert.equal(denied.messageKey, "cam_denied");
  assert.equal(denied.canFallback, true);

  const legacy = mapCameraError({ name: "PermissionDeniedError" });
  assert.equal(legacy.code, "denied");
});

test("no camera, busy camera and insecure page are distinguished", () => {
  assert.equal(mapCameraError({ name: "NotFoundError" }).code, "missing");
  assert.equal(mapCameraError({ name: "DevicesNotFoundError" }).code, "missing");
  assert.equal(mapCameraError({ name: "NotReadableError" }).code, "busy");
  assert.equal(mapCameraError({ name: "TrackStartError" }).code, "busy");
  assert.equal(mapCameraError({ name: "SecurityError" }).code, "insecure");
});

test("an over-constrained request asks to be retried without a facing hint", () => {
  for (const name of ["OverconstrainedError", "ConstraintNotSatisfiedError"]) {
    const mapped = mapCameraError({ name });
    assert.equal(mapped.code, "unsupported");
    assert.equal(mapped.retryPlain, true, `${name} must trigger the plain retry`);
    assert.equal(mapped.canFallback, true);
  }
  assert.equal(mapCameraError({ name: "NotAllowedError" }).retryPlain, false);
});

test("an unknown failure still produces a named, recoverable state", () => {
  const mapped = mapCameraError({ name: "SomethingNewError" });
  assert.equal(mapped.code, "failed");
  assert.equal(mapped.messageKey, "cam_failed");
  assert.equal(mapped.canFallback, true);

  assert.equal(mapCameraError(null).code, "failed");
  assert.equal(mapCameraError({}).code, "failed");
});

test("every mapped state has a message the interface can show", () => {
  for (const name of Object.keys(CAMERA_ERRORS)) {
    const mapped = mapCameraError({ name });
    assert.ok(mapped.messageKey.startsWith("cam_"), `${name} needs a cam_ message key`);
  }
});

test("the controller and the view are wired into the shipped build", () => {
  const view = fs.readFileSync("src/ui/views-capture.js", "utf8");
  assert.ok(view.includes('from "./camera.js"'), "the view must use the camera controller");
  assert.ok(view.includes("createCamera"), "the view must construct a controller");
  assert.ok(view.includes("camera.pause()"), "backgrounding must release the camera");

  const sw = fs.readFileSync("sw.js", "utf8");
  assert.ok(sw.includes("./src/ui/camera.js"), "the controller must be precached for offline use");
});

test("the Android host grants only video capture and releases on pause", () => {
  const java = fs.readFileSync("android/src/com/brainguard/companion/MainActivity.java", "utf8");
  assert.ok(java.includes("RESOURCE_VIDEO_CAPTURE"), "only the video resource should be granted");
  assert.ok(java.includes("protected void onPause()"), "the activity must release the camera on pause");
  assert.ok(java.includes("web.resumeTimers()"), "timers must resume with the activity");
  assert.ok(java.includes("pending.deny()"), "a denial must be passed back to the page");
});

test("the manifest declares an optional front camera", () => {
  const manifest = fs.readFileSync("android/AndroidManifest.xml", "utf8");
  assert.ok(manifest.includes("android.hardware.camera.front"), "the front lens must be declared");
  assert.ok(
    /android\.hardware\.camera\.front"\s+android:required="false"/.test(manifest),
    "the front lens must stay optional so rear-only hardware still installs"
  );
});

test("every domain helper the view uses is actually imported", () => {
  // A missing import is invisible to Node tests (the view needs a DOM) and only
  // fails in the browser, which is exactly how `lensFor` slipped through.
  const view = fs.readFileSync("src/ui/views-capture.js", "utf8");
  const block = view.match(/import\s*\{([\s\S]*?)\}\s*from\s*"\.\.\/domain\/capture\.js"/);
  assert.ok(block, "the view must import from the capture domain");
  const imported = block[1].split(",").map((s) => s.trim()).filter(Boolean);
  assert.ok(imported.length > 0, "import list must not be empty");

  for (const name of ["lensFor", "presetFor", "torchAdvice", "assessFrame", "evaluateSign", "escalate", "signsForRegion"]) {
    assert.ok(imported.includes(name), `${name} is used by the view and must be imported`);
  }
});
