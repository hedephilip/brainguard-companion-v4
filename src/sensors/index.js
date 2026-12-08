/* BrainGuard Companion — measured check-ins.
 *
 * Four browser-native measurements with no model download and no network use:
 * finger tapping, voice, standing balance and choice reaction time.
 *
 * The face/eye test from the previous build is deliberately absent. It was the
 * only component that fetched anything from a CDN, it could not run offline, and
 * it was the weakest measurement in the battery.
 *
 * Every test separates "did we acquire a clean signal" (the quality gate) from
 * "what does the number mean" (which this app does not claim to know). A test
 * that fails its gate refuses to save rather than storing noise.
 */

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/* --------------------------------------------------------------- tapping */

export function summariseTaps(timestamps) {
  const taps = (timestamps || []).slice().sort((a, b) => a - b);
  if (taps.length < 3) return { ok: false, reason: "too_few_taps", metrics: {} };

  const gaps = [];
  for (let i = 1; i < taps.length; i += 1) gaps.push(taps[i] - taps[i - 1]);
  const span = (taps[taps.length - 1] - taps[0]) / 1000 || 1;
  const rate = taps.length / span;

  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const variance = gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 1;

  const half = Math.floor(gaps.length / 2);
  const first = gaps.slice(0, half).reduce((a, b) => a + b, 0) / Math.max(1, half);
  const second = gaps.slice(half).reduce((a, b) => a + b, 0) / Math.max(1, gaps.length - half);
  const fatigue = first > 0 ? (second - first) / first : 0;

  const ok = taps.length >= 15 && cv <= 0.85;
  return {
    ok,
    reason: ok ? "" : taps.length < 15 ? "too_few_taps" : "too_variable",
    metrics: {
      tapRate: Number(rate.toFixed(2)),
      tapCv: Number((cv * 100).toFixed(1)),
      tapFatigue: Number((fatigue * 100).toFixed(1)),
      tapCount: taps.length
    }
  };
}

/* ------------------------------------------------------------------ voice */

/* Autocorrelation pitch estimate for one frame. Returns Hz, or 0 for unvoiced. */
export function pitchFromFrame(frame, sampleRate) {
  const size = frame.length;
  let energy = 0;
  for (let i = 0; i < size; i += 1) energy += frame[i] * frame[i];
  const rms = Math.sqrt(energy / size);
  if (rms < 0.01) return 0;

  const minLag = Math.floor(sampleRate / 400); // 400 Hz ceiling
  const maxLag = Math.floor(sampleRate / 70); // 70 Hz floor
  let bestLag = 0;
  let bestScore = 0;

  for (let lag = minLag; lag <= Math.min(maxLag, size - 1); lag += 1) {
    let sum = 0;
    for (let i = 0; i < size - lag; i += 1) sum += frame[i] * frame[i + lag];
    const score = sum / (size - lag);
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  if (!bestLag || bestScore < 0.15 * rms * rms) return 0;
  return sampleRate / bestLag;
}

export function summariseVoice(frames, sampleRate, durationMs) {
  if (!frames || !frames.length) return { ok: false, reason: "no_audio", metrics: {} };

  const pitches = [];
  const levels = [];
  for (const frame of frames) {
    let energy = 0;
    for (let i = 0; i < frame.length; i += 1) energy += frame[i] * frame[i];
    levels.push(Math.sqrt(energy / frame.length));
    const hz = pitchFromFrame(frame, sampleRate);
    if (hz > 0) pitches.push(hz);
  }

  levels.sort((a, b) => a - b);
  const p90 = levels[Math.floor(levels.length * 0.9)] || 0;
  const voicedRatio = pitches.length / frames.length;

  // Pause ratio: share of frames whose level is under a quarter of the p90.
  const threshold = p90 * 0.25;
  const quiet = levels.filter((l) => l < threshold).length;
  const pauseRatio = quiet / levels.length;

  let f0Sd = 0;
  if (pitches.length > 2) {
    const semis = pitches.map((hz) => 12 * Math.log2(hz / 100));
    const mean = semis.reduce((a, b) => a + b, 0) / semis.length;
    const variance = semis.reduce((a, b) => a + (b - mean) ** 2, 0) / semis.length;
    f0Sd = Math.sqrt(variance);
  }

  const seconds = (durationMs || 0) / 1000 || 1;
  const speechRate = pitches.length / seconds;
  const ok = p90 > 0.02 && voicedRatio > 0.25 && pitches.length >= 5;

  return {
    ok,
    reason: ok ? "" : p90 <= 0.02 ? "too_quiet" : voicedRatio <= 0.25 ? "not_voiced" : "too_short",
    metrics: {
      speechRate: Number(speechRate.toFixed(2)),
      f0Sd: Number(f0Sd.toFixed(2)),
      pauseRatio: Number((pauseRatio * 100).toFixed(1))
    }
  };
}

/* ------------------------------------------------------------------- sway */

export function swayStats(samples) {
  const rows = (samples || []).filter((s) => Number.isFinite(s.x) && Number.isFinite(s.y));
  if (rows.length < 30) return { ok: false, reason: "too_few_samples", metrics: {} };

  const magnitude = rows.map((s) => Math.sqrt(s.x * s.x + s.y * s.y));
  const rms = Math.sqrt(magnitude.reduce((a, b) => a + b * b, 0) / magnitude.length);

  let path = 0;
  let jerk = 0;
  for (let i = 1; i < rows.length; i += 1) {
    const dx = rows[i].x - rows[i - 1].x;
    const dy = rows[i].y - rows[i - 1].y;
    const step = Math.sqrt(dx * dx + dy * dy);
    path += step;
    if (i > 1) {
      const prevDx = rows[i - 1].x - rows[i - 2].x;
      const prevDy = rows[i - 1].y - rows[i - 2].y;
      jerk += Math.abs(step - Math.sqrt(prevDx * prevDx + prevDy * prevDy));
    }
  }

  // DeviceMotionEvent reports in m/s^2; normalise to milli-g for readability.
  const toMg = (value) => Number(((value / 9.80665) * 1000).toFixed(1));
  const ok = rows.length > 150 && rms < 4.0; // < 4 m/s^2 keeps gross movement out

  return {
    ok,
    reason: ok ? "" : rows.length <= 150 ? "too_few_samples" : "too_much_movement",
    metrics: {
      swayRms: toMg(rms),
      swayPath: toMg(path),
      swayJerk: toMg(jerk)
    }
  };
}

/* --------------------------------------------------------------- reaction */

export function reactionStats(trials) {
  const valid = (trials || []).map((t) => t.rt).filter((rt) => Number.isFinite(rt) && rt > 120 && rt < 2000);
  const errors = (trials || []).filter((t) => t.error).length;
  if (valid.length < 5) return { ok: false, reason: "too_few_trials", metrics: {} };

  const sorted = valid.slice().sort((a, b) => a - b);
  const medianRt = sorted[Math.floor(sorted.length / 2)];
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  const variance = valid.reduce((a, b) => a + (b - mean) ** 2, 0) / valid.length;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 1;
  const ok = valid.length >= 5 && errors <= 3;

  return {
    ok,
    reason: ok ? "" : "too_many_errors",
    metrics: {
      rtMedian: Math.round(medianRt),
      rtCv: Number((cv * 100).toFixed(1)),
      rtErrors: errors
    }
  };
}

/* ------------------------------------------------------- live measurement */

export function startTap({ durationMs = 20000, onTick, onDone, onError } = {}) {
  const stamps = [];
  const started = now();
  let timer = null;

  function tick() {
    const elapsed = now() - started;
    if (onTick) onTick({ elapsed, remaining: Math.max(0, durationMs - elapsed), taps: stamps.length });
    if (elapsed >= durationMs) finish();
  }

  function finish() {
    clearInterval(timer);
    const result = summariseTaps(stamps);
    if (onDone) onDone(result);
  }

  function tap() {
    if (now() - started <= durationMs) stamps.push(now() - started);
  }

  timer = setInterval(tick, 100);
  return { tap, stop: finish };
}

export async function startVoice({ durationMs = 10000, onTick, onDone, onError } = {}) {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    if (onError) onError("microphone_denied");
    return { stop() {} };
  }

  const context = new (window.AudioContext || window.webkitAudioContext)();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);

  const frames = [];
  const started = now();
  let timer = null;

  function capture() {
    const buffer = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(buffer);
    frames.push(buffer);
    const elapsed = now() - started;
    if (onTick) onTick({ elapsed, remaining: Math.max(0, durationMs - elapsed) });
    if (elapsed >= durationMs) finish();
  }

  function cleanup() {
    clearInterval(timer);
    stream.getTracks().forEach((track) => track.stop());
    context.close().catch(() => {});
  }

  function finish() {
    cleanup();
    const result = summariseVoice(frames, context.sampleRate, durationMs);
    if (onDone) onDone(result);
  }

  timer = setInterval(capture, 100);
  return {
    stop() {
      cleanup();
      if (onDone) onDone(summariseVoice(frames, context.sampleRate, now() - started));
    }
  };
}

export function startSway({ durationMs = 20000, onTick, onDone, onError } = {}) {
  const samples = [];
  const started = now();

  function handler(event) {
    const acc = event.acceleration || event.accelerationIncludingGravity;
    if (!acc || acc.x == null) return;
    samples.push({ x: acc.x, y: acc.y, z: acc.z, t: now() - started });
  }

  window.addEventListener("devicemotion", handler);

  const timer = setInterval(() => {
    const elapsed = now() - started;
    if (onTick) onTick({ elapsed, remaining: Math.max(0, durationMs - elapsed) });
    if (elapsed >= durationMs) finish();
  }, 100);

  function finish() {
    clearInterval(timer);
    window.removeEventListener("devicemotion", handler);
    if (!samples.length) {
      if (onError) onError("no_motion_events");
      return;
    }
    if (onDone) onDone(swayStats(samples));
  }

  return {
    stop() {
      clearInterval(timer);
      window.removeEventListener("devicemotion", handler);
      if (onDone) onDone(swayStats(samples));
    }
  };
}

export function startReaction({ trials = 12, onTrial, onDone, onError } = {}) {
  const results = [];
  let index = 0;
  let armedAt = 0;
  let waiting = false;
  let timeout = null;
  let stopped = false;

  function next() {
    if (stopped) return;
    if (index >= trials) {
      finish();
      return;
    }
    waiting = true;
    if (onTrial) onTrial({ phase: "wait", trial: index + 1, total: trials });
    const delay = 700 + Math.random() * 1300;
    timeout = setTimeout(() => {
      if (stopped) return;
      waiting = false;
      armedAt = now();
      if (onTrial) onTrial({ phase: "go", trial: index + 1, total: trials });
    }, delay);
  }

  function press() {
    if (stopped) return;
    if (waiting) {
      results.push({ error: true, rt: null });
      clearTimeout(timeout);
      next();
      return;
    }
    const rt = now() - armedAt;
    results.push({ error: false, rt });
    index += 1;
    next();
  }

  function finish() {
    clearTimeout(timeout);
    const summary = reactionStats(results);
    if (onDone) onDone(summary);
  }

  next();
  return {
    press,
    stop() {
      stopped = true;
      clearTimeout(timeout);
    }
  };
}
