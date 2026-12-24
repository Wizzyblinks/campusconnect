import nacl from "tweetnacl";
import naclUtil from "tweetnacl-util";

const DB_NAME = "campus-connect-e2ee";
const STORE_NAME = "device-keys";
const TRUST_STORE_NAME = "trusted-device-keys";
const KEY_ID = "current-device";
const MAX_ENCRYPTED_ATTACHMENT_SIZE = 10 * 1024 * 1024;

const openKeyDatabase = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 2);
  request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains(STORE_NAME)) {
      request.result.createObjectStore(STORE_NAME);
    }
    if (!request.result.objectStoreNames.contains(TRUST_STORE_NAME)) {
      request.result.createObjectStore(TRUST_STORE_NAME);
    }
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const getStoredValue = async (storeName, key) => {
  const database = await openKeyDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readonly");
    const request = transaction.objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
};

const storeValue = async (storeName, key, value) => {
  const database = await openKeyDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).put(value, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
};

const encodeFingerprint = (bytes) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()
    .match(/.{1,4}/g)
    .join(" ");

export const getMessagingDeviceFingerprint = async (publicKey) => {
  const keyBytes = naclUtil.decodeBase64(publicKey);
  if (keyBytes.length !== nacl.box.publicKeyLength || !globalThis.crypto?.subtle) {
    throw new Error("A secure fingerprint could not be calculated in this browser.");
  }
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", keyBytes));
  return encodeFingerprint(digest);
};

const trustedKeyRecordId = (userId, deviceId) => `${userId}:${deviceId}`;

export const compareDeviceKeyTrust = (record, publicKey) => {
  if (!record) return "unverified";
  return record.publicKey === publicKey ? "verified" : "changed";
};

export const getPeerDeviceSendBlockReason = (devices) => {
  if (!Array.isArray(devices) || devices.length === 0) {
    return "Your contact has no active encryption device registered.";
  }
  if (devices.some((device) => device.trustStatus === "changed")) {
    return "A contact device key changed after verification. Review its fingerprint before sending.";
  }
  if (devices.some((device) => device.trustStatus !== "verified")) {
    return "Verify each contact device fingerprint through a separate trusted channel before sending.";
  }
  return null;
};

export const inspectPeerDeviceKeys = async (devices, currentUserId) =>
  Promise.all(
    devices
      .filter((device) => String(device.userId) !== String(currentUserId))
      .map(async (device) => {
        const key = trustedKeyRecordId(device.userId, device.deviceId);
        const record = await getStoredValue(TRUST_STORE_NAME, key);
        const fingerprint = await getMessagingDeviceFingerprint(device.publicKey);
        return {
          ...device,
          fingerprint,
          trustStatus: compareDeviceKeyTrust(record, device.publicKey),
        };
      }),
  );

export const verifyPeerDeviceKey = async ({ userId, deviceId, publicKey }) => {
  const fingerprint = await getMessagingDeviceFingerprint(publicKey);
  await storeValue(
    TRUST_STORE_NAME,
    trustedKeyRecordId(userId, deviceId),
    { publicKey, verifiedAt: new Date().toISOString() },
  );
  return fingerprint;
};

export const getOrCreateMessagingDevice = async () => {
  const stored = await getStoredValue(STORE_NAME, KEY_ID);
  if (stored?.deviceId && Array.isArray(stored.secretKey)) {
    return {
      deviceId: stored.deviceId,
      secretKey: Uint8Array.from(stored.secretKey),
      publicKey: naclUtil.encodeBase64(nacl.box.keyPair.fromSecretKey(Uint8Array.from(stored.secretKey)).publicKey),
    };
  }
  const keyPair = nacl.box.keyPair();
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error("Secure random generation is unavailable in this browser.");
  }
  const randomId = new Uint8Array(16);
  globalThis.crypto.getRandomValues(randomId);
  const deviceId = Array.from(randomId, (byte) => byte.toString(16).padStart(2, "0")).join("");
  await storeValue(STORE_NAME, KEY_ID, {
    deviceId,
    secretKey: Array.from(keyPair.secretKey),
  });
  return {
    deviceId,
    secretKey: keyPair.secretKey,
    publicKey: naclUtil.encodeBase64(keyPair.publicKey),
  };
};

export const encryptMessagePayload = ({ plaintext, devices }) => {
  if (!Array.isArray(devices) || devices.length === 0) {
    throw new Error("This conversation does not have encryption keys on every device.");
  }
  const messageKey = nacl.randomBytes(nacl.secretbox.keyLength);
  const ciphertextNonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const plaintextBytes = plaintext instanceof Uint8Array
    ? plaintext
    : naclUtil.decodeUTF8(String(plaintext || ""));
  const ciphertext = nacl.secretbox(plaintextBytes, ciphertextNonce, messageKey);
  const keyEnvelopes = [];

  for (const device of devices) {
    const recipientPublicKey = naclUtil.decodeBase64(device.publicKey);
    if (recipientPublicKey.length !== nacl.box.publicKeyLength) continue;
    const ephemeral = nacl.box.keyPair();
    const envelopeNonce = nacl.randomBytes(nacl.box.nonceLength);
    const envelope = nacl.box(messageKey, envelopeNonce, recipientPublicKey, ephemeral.secretKey);
    if (!envelope) continue;
    keyEnvelopes.push({
      userId: String(device.userId),
      deviceId: device.deviceId,
      ephemeralPublicKey: naclUtil.encodeBase64(ephemeral.publicKey),
      nonce: naclUtil.encodeBase64(envelopeNonce),
      ciphertext: naclUtil.encodeBase64(envelope),
    });
  }

  if (keyEnvelopes.length === 0) {
    throw new Error("No usable encryption keys are available.");
  }
  return {
    algorithm: "nacl-secretbox-x25519-xsalsa20-poly1305",
    ciphertext: naclUtil.encodeBase64(ciphertext),
    nonce: naclUtil.encodeBase64(ciphertextNonce),
    keyEnvelopes,
  };
};

export const decryptMessagePayload = ({ payload, userId, deviceId, secretKey }) => {
  if (!payload || payload.algorithm !== "nacl-secretbox-x25519-xsalsa20-poly1305") {
    return null;
  }
  const envelope = payload.keyEnvelopes?.find((item) =>
    item.deviceId === deviceId && (!item.userId || String(item.userId) === String(userId)),
  );
  if (!envelope) return null;
  try {
    const ephemeralPublicKey = naclUtil.decodeBase64(envelope.ephemeralPublicKey);
    const envelopeNonce = naclUtil.decodeBase64(envelope.nonce);
    const envelopeCiphertext = naclUtil.decodeBase64(envelope.ciphertext);
    const messageKey = nacl.box.open(envelopeCiphertext, envelopeNonce, ephemeralPublicKey, secretKey);
    if (!messageKey) return null;
    const ciphertext = naclUtil.decodeBase64(payload.ciphertext);
    const nonce = naclUtil.decodeBase64(payload.nonce);
    const plaintext = nacl.secretbox.open(ciphertext, nonce, messageKey);
    return plaintext ? naclUtil.encodeUTF8(plaintext) : null;
  } catch {
    return null;
  }
};

export const decryptAttachmentPayload = ({ payload, userId, ciphertext, deviceId, secretKey }) => {
  if (!payload || payload.algorithm !== "nacl-secretbox-x25519-xsalsa20-poly1305") {
    return null;
  }
  const envelope = payload.keyEnvelopes?.find((item) =>
    item.deviceId === deviceId && (!item.userId || String(item.userId) === String(userId)),
  );
  if (!envelope) return null;
  try {
    const ephemeralPublicKey = naclUtil.decodeBase64(envelope.ephemeralPublicKey);
    const envelopeNonce = naclUtil.decodeBase64(envelope.nonce);
    const envelopeCiphertext = naclUtil.decodeBase64(envelope.ciphertext);
    const messageKey = nacl.box.open(envelopeCiphertext, envelopeNonce, ephemeralPublicKey, secretKey);
    if (!messageKey) return null;
    const nonce = naclUtil.decodeBase64(payload.nonce);
    const plaintext = nacl.secretbox.open(ciphertext, nonce, messageKey);
    if (!plaintext || plaintext.length < 4) return null;
    const metadataLength = new DataView(
      plaintext.buffer,
      plaintext.byteOffset,
      plaintext.byteLength,
    ).getUint32(0);
    if (metadataLength > plaintext.length - 4) return null;
    const metadata = JSON.parse(
      naclUtil.encodeUTF8(plaintext.subarray(4, 4 + metadataLength)),
    );
    if (
      typeof metadata.name !== "string" ||
      typeof metadata.type !== "string" ||
      !Number.isSafeInteger(metadata.size) ||
      metadata.size !== plaintext.length - 4 - metadataLength
    ) return null;
    return {
      bytes: plaintext.subarray(4 + metadataLength),
      metadata,
    };
  } catch {
    return null;
  }
};

export const encryptAttachment = async ({ file, devices }) => {
  const fileBytes = new Uint8Array(await file.arrayBuffer());
  const metadataBytes = naclUtil.decodeUTF8(JSON.stringify({
    name: file.name,
    type: file.type,
    size: fileBytes.length,
  }));
  const plaintext = new Uint8Array(4 + metadataBytes.length + fileBytes.length);
  new DataView(plaintext.buffer).setUint32(0, metadataBytes.length);
  plaintext.set(metadataBytes, 4);
  plaintext.set(fileBytes, 4 + metadataBytes.length);
  if (plaintext.length + nacl.secretbox.overheadLength > MAX_ENCRYPTED_ATTACHMENT_SIZE) {
    throw new Error("This attachment is too large to encrypt and upload.");
  }
  const payload = encryptMessagePayload({
    plaintext: plaintext,
    devices,
  });
  const ciphertextBytes = naclUtil.decodeBase64(payload.ciphertext);
  return {
    encryptedPayload: payload,
    encryptedBlob: new Blob([ciphertextBytes], { type: "application/octet-stream" }),
  };
};
