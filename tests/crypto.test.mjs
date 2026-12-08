import test from "node:test";
import assert from "node:assert/strict";

import {
  encryptJSON,
  decryptJSON,
  shortFingerprint,
  sha256Hex,
  toBase64,
  fromBase64,
  cryptoAvailable
} from "../src/core/crypto.js";

const ITERATIONS = 1000; // keep the suite fast; production default is 310000

test("webcrypto is available in this runtime", () => {
  assert.equal(cryptoAvailable(), true);
});

test("an encrypted document round-trips", async () => {
  const payload = { hello: "world", n: 42, nested: { a: [1, 2, 3] } };
  const envelope = await encryptJSON(payload, "correct horse battery staple", ITERATIONS);
  assert.equal(envelope.v, 1);
  assert.equal(envelope.kdf, "PBKDF2-SHA256");
  assert.equal(envelope.iterations, ITERATIONS);

  const restored = await decryptJSON(envelope, "correct horse battery staple");
  assert.deepEqual(restored, payload);
});

test("the wrong passphrase fails loudly", async () => {
  const envelope = await encryptJSON({ secret: true }, "passphrase-one", ITERATIONS);
  await assert.rejects(() => decryptJSON(envelope, "passphrase-two"), /WRONG_PASSPHRASE/);
});

test("each encryption uses a fresh salt and iv", async () => {
  const a = await encryptJSON({ x: 1 }, "same-passphrase", ITERATIONS);
  const b = await encryptJSON({ x: 1 }, "same-passphrase", ITERATIONS);
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.ct, b.ct, "identical plaintext must not produce identical ciphertext");
});

test("base64 helpers round-trip binary data", () => {
  const bytes = new Uint8Array([0, 1, 2, 250, 251, 255]);
  assert.deepEqual(Array.from(fromBase64(toBase64(bytes))), Array.from(bytes));
});

test("fingerprints are short, stable and input-sensitive", async () => {
  const a = await shortFingerprint("payload-a");
  const b = await shortFingerprint("payload-a");
  const c = await shortFingerprint("payload-b");
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$/);
});

test("sha256 returns 64 hex characters", async () => {
  const digest = await sha256Hex("brainguard");
  assert.equal(digest.length, 64);
  assert.match(digest, /^[0-9a-f]+$/);
});
