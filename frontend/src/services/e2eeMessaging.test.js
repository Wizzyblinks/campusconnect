import assert from "node:assert/strict";
import test from "node:test";
import nacl from "tweetnacl";
import naclUtil from "tweetnacl-util";
import {
  compareDeviceKeyTrust,
  decryptAttachmentPayload,
  decryptMessagePayload,
  encryptAttachment,
  encryptMessagePayload,
  getMessagingDeviceFingerprint,
  getPeerDeviceSendBlockReason,
} from "./e2eeMessaging.js";

test("message payload encrypts and decrypts only for the matching device", () => {
  const recipient = nacl.box.keyPair();
  const device = {
    userId: "recipient-user",
    deviceId: "recipient-device",
    publicKey: naclUtil.encodeBase64(recipient.publicKey),
  };
  const payload = encryptMessagePayload({
    plaintext: "Campus Connect is private",
    devices: [device],
  });

  assert.equal(
    decryptMessagePayload({
      payload,
      userId: device.userId,
      deviceId: device.deviceId,
      secretKey: recipient.secretKey,
    }),
    "Campus Connect is private",
  );
  assert.equal(
    decryptMessagePayload({
      payload,
      userId: device.userId,
      deviceId: "another-device",
      secretKey: nacl.box.keyPair().secretKey,
    }),
    null,
  );
});

test("attachment bytes and filename metadata are encrypted and recoverable only by the recipient", async () => {
  const recipient = nacl.box.keyPair();
  const device = {
    userId: "recipient-user",
    deviceId: "recipient-device",
    publicKey: naclUtil.encodeBase64(recipient.publicKey),
  };
  const file = {
    name: "private-name.png",
    type: "image/png",
    size: 4,
    arrayBuffer: async () => Uint8Array.from([1, 2, 3, 4]).buffer,
  };
  const encrypted = await encryptAttachment({ file, devices: [device] });
  const ciphertext = new Uint8Array(await encrypted.encryptedBlob.arrayBuffer());
  const opened = decryptAttachmentPayload({
    payload: encrypted.encryptedPayload,
    ciphertext,
    userId: device.userId,
    deviceId: device.deviceId,
    secretKey: recipient.secretKey,
  });

  assert.ok(opened);
  assert.deepEqual(Array.from(opened.bytes), [1, 2, 3, 4]);
  assert.deepEqual(opened.metadata, {
    name: "private-name.png",
    type: "image/png",
    size: 4,
  });
  assert.equal(encrypted.encryptedBlob.type, "application/octet-stream");
  assert.equal(
    decryptAttachmentPayload({
      payload: encrypted.encryptedPayload,
      ciphertext,
      userId: device.userId,
      deviceId: "wrong-device",
      secretKey: nacl.box.keyPair().secretKey,
    }),
    null,
  );
});

test("device fingerprints match a fixed SHA-256 vector and key changes are detectable", async () => {
  assert.equal(
    await getMessagingDeviceFingerprint("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8="),
    "630D CD29 66C4 3366 9112 5448 BBB2 5B4F F412 A49C 732D B2C8 ABC1 B858 1BD7 10DD",
  );
  assert.equal(compareDeviceKeyTrust(null, "old-key"), "unverified");
  assert.equal(compareDeviceKeyTrust({ publicKey: "old-key" }, "old-key"), "verified");
  assert.equal(compareDeviceKeyTrust({ publicKey: "old-key" }, "new-key"), "changed");
  assert.match(
    getPeerDeviceSendBlockReason([{ trustStatus: "changed" }]),
    /key changed/i,
  );
  assert.match(
    getPeerDeviceSendBlockReason([{ trustStatus: "unverified" }]),
    /verify each contact device/i,
  );
  assert.equal(getPeerDeviceSendBlockReason([{ trustStatus: "verified" }]), null);
  assert.match(getPeerDeviceSendBlockReason([]), /no active encryption device/i);
});

test("X25519 primitive matches the RFC 7748 test vector", () => {
  const fromHex = (value) => Uint8Array.from(
    value.match(/.{2}/g),
    (byte) => Number.parseInt(byte, 16),
  );
  const sharedSecret = nacl.scalarMult(
    fromHex("a546e36bf0527c9d3b16154b82465edd62144c0ac1fc5a18506a2244ba449ac4"),
    fromHex("e6db6867583030db3594c1a424b15f7c726624ec26b3353b10a903a6d0ab1c4c"),
  );
  const actual = Array.from(sharedSecret, (byte) => byte.toString(16).padStart(2, "0")).join("");

  assert.equal(actual, "c3da55379de9c6908e94ea4df28d084f32eccf03491c71f754b4075577a28552");
});

test("static recipient keys allow a compromised device to open previously captured messages", () => {
  const recipient = nacl.box.keyPair();
  const device = {
    userId: "recipient-user",
    deviceId: "recipient-device",
    publicKey: naclUtil.encodeBase64(recipient.publicKey),
  };
  const captured = encryptMessagePayload({
    plaintext: "message captured before device compromise",
    devices: [device],
  });

  assert.equal(
    decryptMessagePayload({
      payload: captured,
      userId: device.userId,
      deviceId: device.deviceId,
      secretKey: recipient.secretKey,
    }),
    "message captured before device compromise",
  );
});
