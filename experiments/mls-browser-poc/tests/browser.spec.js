import { expect, test } from "@playwright/test";

async function openClient(browser, identity) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/?identity=${encodeURIComponent(identity)}`);
  await page.evaluate(() => window.mlsPoc.ready);
  return { context, page };
}

async function readLatest(page, channel) {
  return page.evaluate(async (name) => {
    const packets = await window.mlsPoc.readRelay(name);
    return Array.from(packets.at(-1) ?? []);
  }, channel);
}

test("isolated clients exchange MLS messages, reject tampering and advance membership epochs", async ({ browser }, testInfo) => {
  const alice = await openClient(browser, "poc-alice");
  const bob = await openClient(browser, "poc-bob");
  const charlie = await openClient(browser, "poc-charlie");
  const contexts = [alice.context, bob.context, charlie.context];

  try {
    await test.step("browser clients use Web Crypto and distinct identity keys", async () => {
      const browserCrypto = await alice.page.evaluate(() => Boolean(crypto.subtle));
      expect(browserCrypto).toBe(true);
      expect(await alice.page.evaluate(() => typeof indexedDB !== "undefined")).toBe(true);

      const [aliceFingerprint, bobFingerprint, charlieFingerprint] = await Promise.all(
        [alice, bob, charlie].map(({ page }) => page.locator("#fingerprint").innerText()),
      );
      expect(new Set([aliceFingerprint, bobFingerprint, charlieFingerprint]).size).toBe(3);
    });

    const groupId = await alice.page.evaluate(() => window.mlsPoc.createGroup());
    const room = groupId.map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const keyPackage = await bob.page.evaluate(() => window.mlsPoc.generateKeyPackage());

    await bob.page.evaluate(
      ({ channel, packet }) => window.mlsPoc.postRelay(channel, packet),
      { channel: `${room}:key-package`, packet: keyPackage },
    );
    const relayedKeyPackage = await readLatest(alice.page, `${room}:key-package`);
    const [addCommit, welcome] = await alice.page.evaluate(
      (packet) => window.mlsPoc.addMember(packet),
      relayedKeyPackage,
    );
    await alice.page.evaluate(
      ({ channel, packet }) => window.mlsPoc.postRelay(channel, packet),
      { channel: `${room}:add-commit`, packet: addCommit },
    );
    await alice.page.evaluate(
      ({ channel, packet }) => window.mlsPoc.postRelay(channel, packet),
      { channel: `${room}:welcome:bob`, packet: welcome },
    );
    const relayedWelcome = await readLatest(alice.page, `${room}:welcome:bob`);
    await bob.page.evaluate((packet) => window.mlsPoc.joinGroup(packet), relayedWelcome);

    await test.step("a third independent client cannot join with Bob's Welcome", async () => {
      const rejection = await charlie.page.evaluate(async (packet) => {
        try {
          await window.mlsPoc.joinGroup(packet);
          return "";
        } catch (error) {
          return error.message;
        }
      }, relayedWelcome);
      expect(rejection).not.toBe("");
    });

    const beforeRefresh = await alice.page.evaluate(() => window.mlsPoc.currentEpoch());
    expect(await bob.page.evaluate(() => window.mlsPoc.currentEpoch())).toBe(beforeRefresh);

    const plaintext = "MLS browser test only; no real user content";
    const { ciphertext, encryptionMs } = await alice.page.evaluate(
      async (message) => {
        const start = performance.now();
        const ciphertext = await window.mlsPoc.encryptMessage(message);
        return { ciphertext, encryptionMs: performance.now() - start };
      },
      plaintext,
    );
    const messageChannel = `${room}:application`;
    await alice.page.evaluate(
      ({ channel, packet }) => window.mlsPoc.postRelay(channel, packet),
      { channel: messageChannel, packet: ciphertext },
    );
    const serverPacket = await readLatest(bob.page, messageChannel);
    const relayText = new TextDecoder().decode(Uint8Array.from(serverPacket));
    expect(relayText).not.toContain(plaintext);

    await test.step("tampered ciphertext is rejected without consuming the valid message", async () => {
      const tampered = [...serverPacket];
      tampered[tampered.length - 1] ^= 0x01;
      const rejected = await bob.page.evaluate(async (packet) => {
        try {
          await window.mlsPoc.decryptMessage(packet);
          return false;
        } catch {
          return true;
        }
      }, tampered);
      expect(rejected).toBe(true);
    });

    const { decrypted, decryptionMs } = await bob.page.evaluate(
      async (packet) => {
        const start = performance.now();
        const decrypted = await window.mlsPoc.decryptMessage(packet);
        return { decrypted, decryptionMs: performance.now() - start };
      },
      serverPacket,
    );
    expect(decrypted).toBe(plaintext);
    console.log(
      `${testInfo.project.name}: one MLS application message encrypt ${encryptionMs.toFixed(2)} ms, ` +
      `decrypt ${decryptionMs.toFixed(2)} ms; persistence is not implemented`,
    );

    await test.step("duplicate MLS application message is rejected", async () => {
      const replayRejected = await bob.page.evaluate(async (packet) => {
        try {
          await window.mlsPoc.decryptMessage(packet);
          return false;
        } catch {
          return true;
        }
      }, serverPacket);
      expect(replayRejected).toBe(true);
    });

    await test.step("a member's fresh update-path commit advances the epoch", async () => {
      const bobCommit = await bob.page.evaluate(() => window.mlsPoc.refreshEpoch());
      await bob.page.evaluate(
        ({ channel, packet }) => window.mlsPoc.postRelay(channel, packet),
        { channel: `${room}:member-refresh`, packet: bobCommit },
      );
      const relayedCommit = await readLatest(alice.page, `${room}:member-refresh`);
      const afterRefresh = await alice.page.evaluate(
        (packet) => window.mlsPoc.processCommit(packet),
        relayedCommit,
      );
      expect(afterRefresh).toBe(beforeRefresh + 1);
      expect(await bob.page.evaluate(() => window.mlsPoc.currentEpoch())).toBe(afterRefresh);

      const nextPlaintext = "message after MLS update-path commit";
      const nextCiphertext = await alice.page.evaluate(
        (message) => window.mlsPoc.encryptMessage(message),
        nextPlaintext,
      );
      expect(await bob.page.evaluate(
        (packet) => window.mlsPoc.decryptMessage(packet),
        nextCiphertext,
      )).toBe(nextPlaintext);
    });

    const beforeRemoval = await alice.page.evaluate(() => window.mlsPoc.currentEpoch());
    const removalCommit = await alice.page.evaluate(() => window.mlsPoc.removeSecondMember());
    await alice.page.evaluate(
      ({ channel, packet }) => window.mlsPoc.postRelay(channel, packet),
      { channel: `${room}:remove-bob`, packet: removalCommit },
    );
    const relayedRemoval = await readLatest(bob.page, `${room}:remove-bob`);

    await test.step("removed member cannot process the removal commit or later epoch", async () => {
      const removalRejected = await bob.page.evaluate(async (packet) => {
        try {
          await window.mlsPoc.processCommit(packet);
          return false;
        } catch {
          return true;
        }
      }, relayedRemoval);
      expect(removalRejected).toBe(true);
      expect(await alice.page.evaluate(() => window.mlsPoc.currentEpoch())).toBe(beforeRemoval + 1);

      const postRemoval = await alice.page.evaluate(() => window.mlsPoc.encryptMessage("new epoch only"));
      const futureRejected = await bob.page.evaluate(async (packet) => {
        try {
          await window.mlsPoc.decryptMessage(packet);
          return false;
        } catch {
          return true;
        }
      }, postRemoval);
      expect(futureRejected).toBe(true);
    });

    await test.step("reload does not silently restore in-memory MLS state", async () => {
      const previousFingerprint = await bob.page.locator("#fingerprint").innerText();
      await bob.page.reload();
      await bob.page.evaluate(() => window.mlsPoc.ready);
      const newFingerprint = await bob.page.locator("#fingerprint").innerText();
      expect(newFingerprint).not.toBe(previousFingerprint);

      const groupStateMissing = await bob.page.evaluate(async () => {
        try {
          await window.mlsPoc.currentEpoch();
          return false;
        } catch {
          return true;
        }
      });
      expect(groupStateMissing).toBe(true);
    });
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
