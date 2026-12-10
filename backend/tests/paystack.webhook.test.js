import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

process.env.PAYSTACK_SECRET_KEY = "test-paystack-secret";
process.env.PAYSTACK_WEBHOOK_SECRET = "whsec_test-webhook-secret";
const { handlePaystackWebhook, verifyPaystackTransaction } = await import("../controllers/services/payment/paystack.js");
const mongoose = (await import("mongoose")).default;
const Transaction = (await import("../models/transaction.js")).default;
const { Paystack } = await import("../services/paystack.js");

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
  sendStatus(code) { this.statusCode = code; return this; },
});

const signatureFor = (body) =>
  crypto.createHmac("sha512", process.env.PAYSTACK_SECRET_KEY).update(body).digest("hex");

const modernSignatureFor = (body, timestamp = Math.floor(Date.now() / 1000)) => {
  const signature = crypto.createHmac("sha512", process.env.PAYSTACK_WEBHOOK_SECRET)
    .update(`${timestamp}.`).update(body).digest("hex");
  return `t=${timestamp},v1=whk_test:${signature}`;
};

test("Paystack webhook accepts the timestamped signing-secret header", async () => {
  const body = Buffer.from(JSON.stringify({ event: "transfer.success" }));
  const res = response();
  await handlePaystackWebhook(
    { headers: { "paystack-signature": modernSignatureFor(body) }, body },
    res,
    (error) => { throw error; }
  );
  assert.equal(res.statusCode, 200);
});

test("Paystack webhook rejects stale timestamped signatures", async () => {
  const body = Buffer.from(JSON.stringify({ event: "transfer.success" }));
  const staleTimestamp = Math.floor(Date.now() / 1000) - 301;
  const res = response();
  await handlePaystackWebhook(
    { headers: { "paystack-signature": modernSignatureFor(body, staleTimestamp) }, body },
    res,
    (error) => { throw error; }
  );
  assert.equal(res.statusCode, 401);
});

test("Paystack webhook rejects a missing signature", async () => {
  const res = response();
  await handlePaystackWebhook({ headers: {}, body: Buffer.from("{}") }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 400);
});

test("Paystack webhook rejects an invalid signature", async () => {
  const body = Buffer.from(JSON.stringify({ event: "charge.success" }));
  const res = response();
  await handlePaystackWebhook({ headers: { "x-paystack-signature": "invalid" }, body }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 401);
});

test("Paystack webhook rejects malformed JSON even with a valid signature", async () => {
  const body = Buffer.from("{not-json");
  const res = response();
  await handlePaystackWebhook({ headers: { "x-paystack-signature": signatureFor(body) }, body }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 400);
});

test("Paystack webhook acknowledges unrelated events without processing payment", async () => {
  const body = Buffer.from(JSON.stringify({ event: "transfer.success" }));
  const res = response();
  await handlePaystackWebhook({ headers: { "x-paystack-signature": signatureFor(body) }, body }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 200);
});

test("verified payment for a previously failed order is sent to manual review", async () => {
  const originals = {
    findOne: Transaction.findOne,
    findById: Transaction.findById,
    startSession: mongoose.startSession,
    verify: Paystack.transaction.verify,
  };
  const current = {
    _id: "order-1",
    reference: "ref-1",
    userId: "customer-1",
    amount: 125,
    currency: "KES",
    status: "FAILED",
    products: [],
    save: async () => { current.saved = true; },
  };
  Transaction.findOne = async () => current;
  Transaction.findById = () => ({ session: async () => current });
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  });
  Paystack.transaction.verify = async () => ({
    data: {
      status: "success",
      reference: "ref-1",
      currency: "KES",
      amount: 12500,
      paid_at: "2026-12-10T12:00:00.000Z",
      fees: 200,
      channel: "card",
    },
  });
  try {
    const res = response();
    await verifyPaystackTransaction(
      { params: { reference: "ref-1" }, user: { userId: "customer-1" } },
      res,
      (error) => { throw error; }
    );
    assert.equal(current.status, "PAID_REQUIRES_REVIEW");
    assert.equal(current.saved, true);
    assert.equal(res.body.status, "review");
  } finally {
    Transaction.findOne = originals.findOne;
    Transaction.findById = originals.findById;
    mongoose.startSession = originals.startSession;
    Paystack.transaction.verify = originals.verify;
  }
});

test("duplicate verification of an already successful order remains successful", async () => {
  const originals = {
    findOne: Transaction.findOne,
    findById: Transaction.findById,
    startSession: mongoose.startSession,
    verify: Paystack.transaction.verify,
  };
  const current = {
    _id: "order-2",
    reference: "ref-2",
    userId: "customer-2",
    amount: 125,
    currency: "KES",
    status: "SUCCESSFUL",
    products: [],
  };
  Transaction.findOne = async () => current;
  Transaction.findById = () => ({ session: async () => current });
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {},
  });
  Paystack.transaction.verify = async () => ({
    data: {
      status: "success",
      reference: "ref-2",
      currency: "KES",
      amount: 12500,
    },
  });
  try {
    const res = response();
    await verifyPaystackTransaction(
      { params: { reference: "ref-2" }, user: { userId: "customer-2" } },
      res,
      (error) => { throw error; }
    );
    assert.equal(current.status, "SUCCESSFUL");
    assert.equal(res.body.status, "success");
  } finally {
    Transaction.findOne = originals.findOne;
    Transaction.findById = originals.findById;
    mongoose.startSession = originals.startSession;
    Paystack.transaction.verify = originals.verify;
  }
});
