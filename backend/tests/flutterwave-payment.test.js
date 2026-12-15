import test from "node:test";
import assert from "node:assert/strict";

import { validateFlutterwaveTransaction } from "../src/controllers/paymentController.js";
import { getFlutterwaveRefund, isValidFlutterwaveWebhook } from "../src/services/flutterwaveService.js";
import { isProviderRefundComplete } from "../src/services/refundService.js";

const payment = {
  reference: "CC-FLW-test-reference",
  providerReference: "CC-FLW-test-reference",
  amount: 1250,
  currency: "NGN",
  providerTransactionId: null,
};
const buyer = { email: "buyer@example.com" };
const transaction = {
  id: 987654,
  tx_ref: "CC-FLW-test-reference",
  amount: 1250,
  currency: "NGN",
  customer: { email: "buyer@example.com" },
};

test("valid Flutterwave transaction matches payment reference, amount, currency, and buyer", () => {
  assert.equal(validateFlutterwaveTransaction({ transaction, payment, buyer }), true);
});

test("Flutterwave verification rejects altered transaction details", () => {
  const mismatches = [
    { ...transaction, tx_ref: "another-reference" },
    { ...transaction, amount: 1249 },
    { ...transaction, currency: "USD" },
    { ...transaction, customer: { email: "other@example.com" } },
    { ...transaction, id: "" },
  ];

  for (const mismatchedTransaction of mismatches) {
    assert.equal(
      validateFlutterwaveTransaction({ transaction: mismatchedTransaction, payment, buyer }),
      false,
    );
  }
});

test("Flutterwave verification rejects transaction IDs that conflict with a stored ID", () => {
  assert.equal(
    validateFlutterwaveTransaction({
      transaction,
      payment: { ...payment, providerTransactionId: "123" },
      buyer,
    }),
    false,
  );
});

test("Flutterwave webhook hash comparison rejects missing or incorrect hashes", () => {
  const originalHash = process.env.FLW_WEBHOOK_SECRET_HASH;
  process.env.FLW_WEBHOOK_SECRET_HASH = "configured-test-hash";
  try {
    assert.equal(isValidFlutterwaveWebhook("configured-test-hash"), true);
    assert.equal(isValidFlutterwaveWebhook("incorrect-test-hash"), false);
    assert.equal(isValidFlutterwaveWebhook(undefined), false);
  } finally {
    if (originalHash === undefined) delete process.env.FLW_WEBHOOK_SECRET_HASH;
    else process.env.FLW_WEBHOOK_SECRET_HASH = originalHash;
  }
});

test("Flutterwave refund initiation is not treated as final settlement", () => {
  assert.equal(isProviderRefundComplete("FLUTTERWAVE", "completed"), false);
  assert.equal(isProviderRefundComplete("FLUTTERWAVE", "processing"), false);
  assert.equal(isProviderRefundComplete("FLUTTERWAVE", "completed-bank-transfer"), true);
  assert.equal(isProviderRefundComplete("PAYSTACK", "completed"), true);
});

test("Flutterwave refund lookup accepts the documented refund response shape", async () => {
  const originalFetch = globalThis.fetch;
  const originalSecretKey = process.env.FLW_SECRET_KEY;
  process.env.FLW_SECRET_KEY = "test-secret";
  globalThis.fetch = async (url, options) => {
    assert.match(url, /\/v3\/refunds\/12345$/);
    assert.equal(options.headers.Authorization, "Bearer test-secret");
    return {
      ok: true,
      json: async () => ({
        id: 12345,
        transaction_id: 987654,
        amount_refunded: 1250,
        status: "completed-mpgs",
      }),
    };
  };
  try {
    const refund = await getFlutterwaveRefund("12345");
    assert.equal(refund.transaction_id, 987654);
    assert.equal(refund.amount_refunded, 1250);
    assert.equal(refund.status, "completed-mpgs");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSecretKey === undefined) delete process.env.FLW_SECRET_KEY;
    else process.env.FLW_SECRET_KEY = originalSecretKey;
  }
});
