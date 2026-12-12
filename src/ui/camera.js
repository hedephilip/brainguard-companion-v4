/* BrainGuard Companion — camera controller.
 *
 * One place that owns the camera: which lens, whether a stream is live, how a
 * failure is described, and when tracks are released. The view asks for a
 * snapshot and renders; it never touches getUserMedia directly.
 *
 * Two rules this module exists to enforce:
 *
 *   1. Tracks are always released. A camera left running behind a hidden route
 *      is a battery drain and, on Android, a lens the next screen cannot open.
 *   2. A failure is always named. "Something went wrong" tells a person nothing
 *      about whether to change a setting, move, or plug in a different device.
 *
 * The front lens is the default for self-examination (eyes, mouth, face) because
 * you cannot photograph your own conjunctiva with a rear camera. It is also the
 * lens with no flash, which `torchAdvice()` already accounts for.
 */

import { lensFor, mapCameraError, mirrorPreview, otherLens, videoConstraints } from "../domain/capture.js";

const SAMPLE_MS = 250;

/* Retry once without a facing hint. Tablets and some Android builds expose a
 * single camera and throw OverconstrainedError rather than falling back. */
function plainConstraints() {
  return { width: { ideal: 1280 }, height: { ideal: 960 } };
}

export function createCamera(options) {
  const opts = options || {};
  const sample = opts.sample;
  const onState = opts.onState || function () {};
  const onFrame = opts.onFrame || function () {};

  let video = null;
  let stream = null;
  let lens = "environment";
  let state = "idle";
  let timer = null;
  let torchOn = false;
  let torchSupported = false;
  let disposed = false;

  function setState(next, detail) {
    state = next;
    onState(next, detail || {});
  }

  function stopTracks() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    torchOn = false;
    torchSupported = false;
    if (video) video.srcObject = null;
    if (opts.onTorch) opts.onTorch(false);
  }

  function loop() {
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      if (disposed || state !== "live" || !video || !video.videoWidth) return;
      const metrics = sample(video);
      onFrame(metrics);
    }, SAMPLE_MS);
  }

  async function open(targetLens) {
    lens = targetLens;

    if (disposed) return { ok: false, code: "disposed" };

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setState("unsupported", { messageKey: "cam_unsupported" });
      return { ok: false, code: "unsupported" };
    }

    setState("starting");

    let media = null;
    try {
      media = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints(lens),
        audio: false
      });
    } catch (error) {
      const mapped = mapCameraError(error);
      if (mapped.retryPlain) {
        try {
          media = await navigator.mediaDevices.getUserMedia({ video: plainConstraints(), audio: false });
        } catch (retryError) {
          const second = mapCameraError(retryError);
          setState(second.code, { messageKey: second.messageKey, name: second.name });
          return { ok: false, code: second.code };
        }
      } else {
        setState(mapped.code, { messageKey: mapped.messageKey, name: mapped.name });
        return { ok: false, code: mapped.code };
      }
    }

    stream = media;

    if (video) {
      video.srcObject = media;
      /* Autoplay is allowed because the element is muted and this runs from a
       * user gesture; a rejected play() must not leave a black viewfinder. */
      try {
        await video.play();
      } catch (ignored) {
        /* The stream is attached and will render on the next tick. */
      }
    }

    const track = stream.getVideoTracks()[0];
    const settings = track && track.getSettings ? track.getSettings() : {};
    /* Report the lens the device actually opened, not the one that was asked
     * for. On single-camera hardware those differ, and the UI must not lie. */
    const actual = settings.facingMode === "user" || settings.facingMode === "environment" ? settings.facingMode : lens;
    if (actual !== lens) lens = actual;

    torchSupported =
      lens === "environment" && Boolean(track && track.getCapabilities && track.getCapabilities().torch);

    setState("live", { lens: lens, mirrored: mirrorPreview(lens), torchSupported: torchSupported });
    loop();
    return { ok: true, lens: lens };
  }

  return {
    attach(videoEl) {
      video = videoEl;
      if (video) video.classList.toggle("is-mirrored", mirrorPreview(lens));
    },

    get state() {
      return state;
    },

    get lens() {
      return lens;
    },

    get stream() {
      return stream;
    },

    get torchSupported() {
      return torchSupported;
    },

    get torchOn() {
      return torchOn;
    },

    isLive() {
      return state === "live" && Boolean(stream);
    },

    /* Start for a preset: eyes, mouth and face default to the front lens. */
    async start(presetId) {
      return open(lensFor(presetId));
    },

    async switchLens() {
      const next = otherLens(lens);
      stopTracks();
      return open(next);
    },

    stop() {
      stopTracks();
      if (state !== "denied" && state !== "missing" && state !== "unsupported") setState("idle");
    },

    /* Called when the page is hidden. Keeps the last state so the view can show
     * "paused" rather than pretending the camera was never granted. */
    pause() {
      stopTracks();
      if (state === "live" || state === "starting") setState("paused");
    },

    async resume(presetId) {
      if (state === "paused") return open(lensFor(presetId));
      return { ok: false, code: "not_paused" };
    },

    async setTorch(on) {
      try {
        const track = stream && stream.getVideoTracks()[0];
        if (!track || !torchSupported) return false;
        await track.applyConstraints({ advanced: [{ torch: Boolean(on) }] });
        torchOn = Boolean(on);
        if (opts.onTorch) opts.onTorch(torchOn);
        return true;
      } catch (ignored) {
        torchOn = false;
        if (opts.onTorch) opts.onTorch(false);
        return false;
      }
    },

    /* The stored frame is never mirrored, even when the preview is: text and the
     * side of a lesion must stay truthful in the record a clinician reads. */
    snapshot() {
      if (!video || !video.videoWidth) return null;
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1024 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.7);
    },

    dispose() {
      disposed = true;
      stopTracks();
      state = "idle";
    }
  };
}
