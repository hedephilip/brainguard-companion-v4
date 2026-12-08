/* BrainGuard Companion — encryption at rest.
 *
 * A passphrase, when the user sets one, derives an AES-GCM key via PBKDF2-SHA256.
 * The passphrase itself is never stored and never leaves the device: there is no
 * recovery path by design, and the UI says so before the user commits.
 *
 * Envelope shape (JSON, base64 fields):
 *   { v: 1, kdf: "PBKDF2-SHA256", iterations: 310000, salt, iv, ct }
 *
 * The iteration count is stored with the envelope so a future increase stays
 * backwards compatible with data already on a device.
 */

const SUBTLE = globalThis.crypto && globalThis.crypto.subtle;
const DEFAULT_ITERATIONS = 310000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export function cryptoAvailable() {
  return Boolean(SUBTLE);
}

export function randomBytes(length) {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export function toBase64(bytes) {
  let binary = "";
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += 1) binary += String.fromCharCode(view[i]);
  if (typeof btoa === "function") return btoa(binary);
  return Buffer.from(binary, "binary").toString("base64");
}

export function fromBase64(text) {
  if (typeof atob === "function") {
    const binary = atob(text);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  }
  const buffer = Buffer.from(text, "base64");
  return new Uint8Array(buffer);
}

export function toHex(bytes) {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function fromHex(hex) {
  const clean = String(hex).replace(/[^0-9a-f]/gi, "");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

export async function deriveKey(passphrase, salt, iterations = DEFAULT_ITERATIONS) {
  if (!SUBTLE) throw new Error("WebCrypto unavailable");
  const material = await SUBTLE.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return SUBTLE.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptJSON(value, passphrase, iterations = DEFAULT_ITERATIONS) {
  if (!SUBTLE) throw new Error("WebCrypto unavailable");
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = await deriveKey(passphrase, salt, iterations);
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const ct = await SUBTLE.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return {
    v: 1,
    kdf: "PBKDF2-SHA256",
    iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ct: toBase64(ct)
  };
}

export async function decryptJSON(envelope, passphrase) {
  if (!SUBTLE) throw new Error("WebCrypto unavailable");
  if (!envelope || envelope.v !== 1) throw new Error("Unsupported envelope");
  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const key = await deriveKey(passphrase, salt, envelope.iterations || DEFAULT_ITERATIONS);
  let plain;
  try {
    plain = await SUBTLE.decrypt({ name: "AES-GCM", iv }, key, fromBase64(envelope.ct));
  } catch (error) {
    throw new Error("WRONG_PASSPHRASE");
  }
  return JSON.parse(new TextDecoder().decode(plain));
}

export async function sha256Hex(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  if (!SUBTLE) return "unavailable";
  const digest = await SUBTLE.digest("SHA-256", bytes);
  return toHex(digest);
}

/* A short, human-checkable fingerprint of the exported payload. Printed in the
 * report footer so a clinician can confirm two copies are identical. */
export async function shortFingerprint(input) {
  const hex = await sha256Hex(input);
  if (hex === "unavailable") return "—";
  return hex.slice(0, 4) + "-" + hex.slice(4, 8) + "-" + hex.slice(8, 12);
}
