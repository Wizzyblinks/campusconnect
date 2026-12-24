import assert from "node:assert/strict";
import test from "node:test";
import nacl from "tweetnacl";
import naclUtil from "tweetnacl-util";
import mongoose from "mongoose";
import DirectMessage from "../src/models/DirectMessage.js";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

test("VibeCheck and account access have no age-based eligibility", async () => {
  const testDir = path.dirname(fileURLToPath(import.meta.url));
  const sources = await Promise.all([
    readFile(path.join(testDir, "../src/controllers/matchingController.js"), "utf8"),
    readFile(path.join(testDir, "../src/controllers/profileController.js"), "utf8"),
    readFile(path.join(testDir, "../src/models/User.js"), "utf8"),
  ]);
  const combined = sources.join("\n");
  assert.doesNotMatch(combined, /dateOfBirth|isAdult|18 or older|adult profile|age >=/i);
});

test("encrypted payload can be opened only by the intended device", () => {
  const sender = nacl.box.keyPair();
  const recipient = nacl.box.keyPair();
  const messageKey = nacl.randomBytes(nacl.secretbox.keyLength);
  const ciphertextNonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const ciphertext = nacl.secretbox(naclUtil.decodeUTF8("private student message"), ciphertextNonce, messageKey);
  const envelopeNonce = nacl.randomBytes(nacl.box.nonceLength);
  const envelope = nacl.box(messageKey, envelopeNonce, recipient.publicKey, sender.secretKey);

  const openedKey = nacl.box.open(envelope, envelopeNonce, sender.publicKey, recipient.secretKey);
  assert.ok(openedKey);
  assert.deepEqual(openedKey, messageKey);

  const plaintext = nacl.secretbox.open(ciphertext, ciphertextNonce, openedKey);
  assert.equal(naclUtil.encodeUTF8(plaintext), "private student message");

  const wrongRecipient = nacl.box.keyPair();
  assert.equal(nacl.box.open(envelope, envelopeNonce, sender.publicKey, wrongRecipient.secretKey), null);
});

test("encrypted attachment payload never persists plaintext attachment bytes", () => {
  const recipient = nacl.box.keyPair();
  const original = Uint8Array.from([0, 1, 2, 3, 4, 255]);
  const key = nacl.randomBytes(nacl.secretbox.keyLength);
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const ciphertext = nacl.secretbox(original, nonce, key);

  assert.notDeepEqual(Buffer.from(ciphertext), Buffer.from(original));
  assert.equal(nacl.secretbox.open(ciphertext, nonce, nacl.randomBytes(nacl.secretbox.keyLength)), null);
});

test("new message documents cannot persist plaintext and legacy document validation remains compatible", async () => {
  const message = new DirectMessage({
    conversation: new mongoose.Types.ObjectId(),
    sender: new mongoose.Types.ObjectId(),
    receiver: new mongoose.Types.ObjectId(),
    message: "plaintext must not be stored for a new message",
    encrypted: false,
  });

  await assert.rejects(message.validate(), /New direct messages must be encrypted/);
  const legacyRecord = new DirectMessage({
    conversation: new mongoose.Types.ObjectId(),
    sender: new mongoose.Types.ObjectId(),
    receiver: new mongoose.Types.ObjectId(),
    message: "preserved pre-encryption history",
    encrypted: false,
    legacyPlaintext: true,
  });
  legacyRecord.$isNew = false;
  await assert.doesNotReject(legacyRecord.validate());
});
