import test from "node:test";
import assert from "node:assert/strict";

import {
  summariseTaps,
  summariseVoice,
  swayStats,
  reactionStats,
  pitchFromFrame
} from "../src/sensors/index.js";

test("too few taps is refused rather than scored", () => {
  const result = summariseTaps([0, 200, 400]);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "too_few_taps");
});

test("a steady tap series produces a plausible rate", () => {
  const stamps = Array.from({ length: 40 }, (_, i) => i * 250); // 4 taps per second
  const result = summariseTaps(stamps);
  assert.equal(result.ok, true);
  assert.ok(result.metrics.tapRate > 3.4 && result.metrics.tapRate < 4.6);
  assert.ok(result.metrics.tapCv < 10);
});

test("an erratic series fails the variability gate", () => {
  const stamps = [0, 50, 900, 950, 2000, 2050, 3000, 3050, 4200, 4250, 5400, 5450, 6600, 6650, 7800, 7850];
  const result = summariseTaps(stamps);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "too_variable");
});

test("fatigue drift is reported separately from rate", () => {
  const even = Array.from({ length: 30 }, (_, i) => i * 200);
  const slowing = even.map((t, i) => (i < 15 ? t : t + (i - 15) * 40));
  const a = summariseTaps(even);
  const b = summariseTaps(slowing);
  assert.ok(Math.abs(a.metrics.tapFatigue) < 5);
  assert.ok(b.metrics.tapFatigue > a.metrics.tapFatigue);
});

test("pitch detection finds a 120 Hz tone", () => {
  const sampleRate = 16000;
  const frame = new Float32Array(1024);
  for (let i = 0; i < frame.length; i += 1) {
    frame[i] = 0.5 * Math.sin((2 * Math.PI * 120 * i) / sampleRate);
  }
  const hz = pitchFromFrame(frame, sampleRate);
  assert.ok(hz > 110 && hz < 130, `expected ~120 Hz, got ${hz}`);
});

test("silence is not voiced", () => {
  const silence = new Float32Array(1024);
  assert.equal(pitchFromFrame(silence, 16000), 0);
});

test("an empty audio capture is refused", () => {
  const result = summariseVoice([], 16000, 10000);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "no_audio");
});

test("voiced frames produce a speech rate and pitch spread", () => {
  const sampleRate = 16000;
  const frames = [];
  for (let f = 0; f < 60; f += 1) {
    const frame = new Float32Array(1024);
    const hz = 150 + (f % 5) * 6;
    for (let i = 0; i < frame.length; i += 1) {
      frame[i] = 0.4 * Math.sin((2 * Math.PI * hz * i) / sampleRate);
    }
    frames.push(frame);
  }
  const result = summariseVoice(frames, sampleRate, 6000);
  assert.equal(result.ok, true);
  assert.ok(result.metrics.speechRate > 0);
  assert.ok(result.metrics.f0Sd >= 0);
});

test("sway needs enough samples and rejects gross movement", () => {
  assert.equal(swayStats([]).reason, "too_few_samples");

  const still = Array.from({ length: 200 }, (_, i) => ({
    x: Math.sin(i / 12) * 0.08,
    y: Math.cos(i / 14) * 0.08
  }));
  const good = swayStats(still);
  assert.equal(good.ok, true);
  assert.ok(good.metrics.swayRms > 0);

  const walking = Array.from({ length: 200 }, (_, i) => ({ x: Math.sin(i) * 8, y: Math.cos(i) * 8 }));
  const bad = swayStats(walking);
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, "too_much_movement");
});

test("reaction time needs five valid trials", () => {
  assert.equal(reactionStats([{ rt: 300 }, { rt: 310 }]).ok, false);
});

test("reaction statistics ignore impossible trials and count errors", () => {
  const trials = [
    { rt: 280 }, { rt: 300 }, { rt: 320 }, { rt: 310 }, { rt: 290 }, { rt: 305 },
    { rt: 50 }, // anticipatory, discarded
    { error: true, rt: null }
  ];
  const result = reactionStats(trials);
  assert.equal(result.ok, true);
  assert.ok(result.metrics.rtMedian >= 280 && result.metrics.rtMedian <= 320);
  assert.equal(result.metrics.rtErrors, 1);
});

test("too many errors fails the run", () => {
  const trials = [
    { rt: 300 }, { rt: 310 }, { rt: 320 }, { rt: 330 }, { rt: 340 },
    { error: true }, { error: true }, { error: true }, { error: true }
  ];
  const result = reactionStats(trials);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "too_many_errors");
});
