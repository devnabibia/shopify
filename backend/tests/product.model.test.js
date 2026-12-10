import test from "node:test";
import assert from "node:assert/strict";
import Product from "../models/product.js";

const validProduct = {
  name: "Test product",
  image: "https://example.com/product.png",
  price: 10,
  size: "M",
  quantity: 2,
};

test("product accepts a non-negative whole-number quantity", () => {
  const error = new Product(validProduct).validateSync();
  assert.equal(error, undefined);
});

test("product rejects a negative quantity", () => {
  const error = new Product({ ...validProduct, quantity: -1 }).validateSync();
  assert.ok(error?.errors.quantity);
});

test("product rejects a fractional quantity", () => {
  const error = new Product({ ...validProduct, quantity: 1.5 }).validateSync();
  assert.ok(error?.errors.quantity);
});

test("product rejects a negative price", () => {
  const error = new Product({ ...validProduct, price: -1 }).validateSync();
  assert.ok(error?.errors.price);
});
