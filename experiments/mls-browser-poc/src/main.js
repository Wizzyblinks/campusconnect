const identity = new URLSearchParams(location.search).get("identity") || "test-client";
const status = document.querySelector("#status");
const fingerprintNode = document.querySelector("#fingerprint");
const epochNode = document.querySelector("#epoch");
const createGroupButton = document.querySelector("#create-group");
document.querySelector("#identity").textContent = identity;

const worker = new Worker(new URL("./client.worker.js", import.meta.url), { type: "module" });
const pending = new Map();
let requestId = 0;

worker.addEventListener("message", ({ data }) => {
  const request = pending.get(data.id);
  if (!request) return;
  pending.delete(data.id);
  if (data.error) request.reject(new Error(data.error));
  else request.resolve(data.value);
});

worker.addEventListener("error", (event) => {
  for (const request of pending.values()) request.reject(new Error(event.message));
  pending.clear();
});

function call(command, ...args) {
  return new Promise((resolve, reject) => {
    const id = ++requestId;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, command, args });
  });
}

function bytes(value) {
  return Uint8Array.from(value);
}

async function postRelay(channel, value) {
  const response = await fetch(`/relay/${encodeURIComponent(channel)}`, {
    method: "POST",
    headers: { "content-type": "application/octet-stream" },
    body: bytes(value),
  });
  if (!response.ok) throw new Error(`Relay rejected packet (${response.status})`);
  return response.json();
}

async function readRelay(channel) {
  const response = await fetch(`/relay/${encodeURIComponent(channel)}`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Relay read failed (${response.status})`);
  const packets = await response.json();
  return packets.map(({ payload }) => Uint8Array.from(atob(payload), (character) => character.charCodeAt(0)));
}

const ready = (async () => {
  await call("initialize", identity);
  const publicKey = await call("public_identity_key");
  const digest = await crypto.subtle.digest("SHA-256", bytes(publicKey));
  const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  fingerprintNode.textContent = fingerprint;
  status.textContent = "MLS client initialized.";
  createGroupButton.disabled = false;
})();

window.mlsPoc = {
  identity,
  ready,
  async createGroup() {
    await ready;
    const groupId = await call("create_group");
    epochNode.textContent = String(await call("current_epoch"));
    return Array.from(groupId);
  },
  async generateKeyPackage() {
    await ready;
    return Array.from(await call("generate_key_package"));
  },
  async addMember(keyPackage) {
    await ready;
    return (await call("add_member", bytes(keyPackage))).map((packet) => Array.from(packet));
  },
  async joinGroup(welcome) {
    await ready;
    await call("join_group", bytes(welcome));
    epochNode.textContent = String(await call("current_epoch"));
  },
  async encryptMessage(plaintext) {
    await ready;
    return Array.from(await call("encrypt_message", plaintext));
  },
  async decryptMessage(ciphertext) {
    await ready;
    return call("decrypt_message", bytes(ciphertext));
  },
  async processCommit(commit) {
    await ready;
    const epoch = await call("process_commit", bytes(commit));
    epochNode.textContent = String(epoch);
    return Number(epoch);
  },
  async refreshEpoch() {
    await ready;
    const commit = await call("refresh_epoch");
    epochNode.textContent = String(await call("current_epoch"));
    return Array.from(commit);
  },
  async removeSecondMember() {
    await ready;
    const commit = await call("remove_second_member");
    epochNode.textContent = String(await call("current_epoch"));
    return Array.from(commit);
  },
  async currentEpoch() {
    await ready;
    return Number(await call("current_epoch"));
  },
  postRelay,
  readRelay,
};

createGroupButton.addEventListener("click", async () => {
  createGroupButton.disabled = true;
  try {
    await window.mlsPoc.createGroup();
    status.textContent = "MLS group created.";
  } catch (error) {
    status.textContent = `Group creation failed: ${error.message}`;
    createGroupButton.disabled = false;
  }
});

window.addEventListener("beforeunload", () => worker.terminate());
