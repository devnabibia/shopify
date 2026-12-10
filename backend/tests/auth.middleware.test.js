import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { Admin } from "../models/auth.js";
import { authenticateRequest, requireAdmin, createToken } from "../controllers/auth/global.js";

process.env.JWT_SECRET = "test-only-secret";

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test("authenticateRequest rejects requests without a bearer token", async () => {
  const res = response();
  let called = false;
  await authenticateRequest({ headers: {} }, res, () => { called = true; });
  assert.equal(res.statusCode, 401);
  assert.equal(called, false);
});

test("authenticateRequest rejects an invalid token", async () => {
  const res = response();
  let called = false;
  await authenticateRequest({ headers: { authorization: "Bearer invalid" } }, res, () => { called = true; });
  assert.equal(res.statusCode, 403);
  assert.equal(called, false);
});

test("createToken creates a verifiable token for the user", () => {
  const token = createToken("customer-123");
  assert.equal(jwt.verify(token, process.env.JWT_SECRET).userId, "customer-123");
});

test("authenticateRequest attaches the verified user and continues", async () => {
  const res = response();
  const req = { headers: { authorization: `Bearer ${createToken("customer-123")}` } };
  let called = false;
  await authenticateRequest(req, res, () => { called = true; });
  assert.equal(req.user.userId, "customer-123");
  assert.equal(called, true);
});

test("requireAdmin allows an active administrator", async () => {
  const original = Admin.findById;
  Admin.findById = () => ({ select: async () => ({ _id: "admin-1", status: "ACTIVE", role: "ADMIN" }) });
  try {
    const req = { user: { userId: "admin-1" } };
    const res = response();
    let called = false;
    await requireAdmin(req, res, () => { called = true; });
    assert.equal(called, true);
    assert.equal(req.admin.role, "ADMIN");
  } finally {
    Admin.findById = original;
  }
});

test("requireAdmin blocks an inactive administrator", async () => {
  const original = Admin.findById;
  Admin.findById = () => ({ select: async () => ({ _id: "admin-1", status: "INACTIVE", role: "ADMIN" }) });
  try {
    const res = response();
    let called = false;
    await requireAdmin({ user: { userId: "admin-1" } }, res, () => { called = true; });
    assert.equal(res.statusCode, 403);
    assert.equal(called, false);
  } finally {
    Admin.findById = original;
  }
});
