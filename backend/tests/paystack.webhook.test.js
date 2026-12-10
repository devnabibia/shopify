import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

process.env.PAYSTACK_SECRET_KEY = "test-paystack-secret";
const { handlePaystackWebhook } = await import("../controllers/services/payment/paystack.js");

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
  sendStatus(code) { this.statusCode = code; return this; },
});

const signatureFor = (body) =>
  crypto.createHmac("sha512", process.env.PAYSTACK_SECRET_KEY).update(body).digest("hex");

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
