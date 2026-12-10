import crypto from "node:crypto";
import mongoose from "mongoose";
import { ErrorBoundary } from "../../../error/index.js";
import Transaction from "../../../models/transaction.js";
import Product from "../../../models/product.js";
import { User } from "../../../models/auth.js";
import { Paystack } from "../../../services/paystack.js";

const isProduction = process.env.NODE_ENV === "production";
const currency = (process.env.PAYSTACK_CURRENCY || "KES").toUpperCase();
const deliveryCharge = Number(process.env.DELIVERY_CHARGE ?? (isProduction ? Number.NaN : 0));

if (isProduction && (!process.env.PAYSTACK_SECRET_KEY || currency !== "KES" || !Number.isFinite(deliveryCharge) || deliveryCharge < 0)) {
  throw new Error("Production checkout requires PAYSTACK_SECRET_KEY, PAYSTACK_CURRENCY=KES, and a non-negative DELIVERY_CHARGE in KES.");
}

export const getCheckoutConfig = (_req, res) => {
  if (!Number.isFinite(deliveryCharge) || deliveryCharge < 0 || currency !== "KES") {
    return res.status(503).json({ message: "Checkout pricing is temporarily unavailable." });
  }
  return res.status(200).json({ currency, deliveryCharge });
};

const verifyWebhookSignature = (rawBody, headers) => {
  const signingSecret = process.env.PAYSTACK_WEBHOOK_SECRET;
  const modernHeader = headers["paystack-signature"];
  if (signingSecret && modernHeader) {
    const fields = modernHeader.split(",").map((part) => part.trim());
    const timestampField = fields.find((part) => part.startsWith("t="));
    const timestamp = timestampField ? Number(timestampField.slice(2)) : NaN;
    const signatures = fields
      .filter((part) => part.startsWith("v1="))
      .map((part) => part.slice(3).split(":").at(-1));
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isInteger(timestamp) || Math.abs(now - timestamp) > 300) return false;
    const expected = crypto.createHmac("sha512", signingSecret)
      .update(`${timestamp}.`).update(rawBody).digest();
    return signatures.some((signature) => {
      if (!/^[0-9a-f]{128}$/.test(signature)) return false;
      return crypto.timingSafeEqual(expected, Buffer.from(signature, "hex"));
    });
  }

  // Backward compatibility for integrations that have not enabled a webhook signing secret.
  const legacySignature = headers["x-paystack-signature"];
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey || !/^[0-9a-f]{128}$/.test(legacySignature || "")) return false;
  const expected = crypto.createHmac("sha512", secretKey).update(rawBody).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(legacySignature, "hex"));
};

const toMinorUnits = (majorAmount) => Math.round(majorAmount * 100);
const verifyWithPaystack = async (reference) => (await Paystack.transaction.verify({ reference })).data;

const completePaidOrder = async (transaction, payment) => {
  const session = await mongoose.startSession();
  let completedOrder = null;
  try {
    await session.withTransaction(async () => {
      const current = await Transaction.findById(transaction._id).session(session);
      if (!current) return;
      if (current.status === "SUCCESSFUL" || current.status === "PAID_REQUIRES_REVIEW") {
        completedOrder = current;
        return;
      }
      if (!["AWAITING_PAYMENT", "PENDING"].includes(current.status)) {
        current.status = "PAID_REQUIRES_REVIEW";
        current.transactionDate = payment.paid_at ? new Date(payment.paid_at) : new Date();
        current.fees = Number(payment.fees || 0) / 100;
        current.paymentChannel = payment.channel || payment.authorization?.channel;
        await current.save({ session });
        completedOrder = current;
        return;
      }
      const ids = current.products.map((item) => item._id);
      const inventory = await Product.find({ _id: { $in: ids } }).session(session);
      const inventoryById = new Map(inventory.map((item) => [item._id.toString(), item]));
      const unavailable = current.products.some((item) => {
        const product = inventoryById.get(item._id.toString());
        return !product || product.quantity < item.quantity;
      });
      if (unavailable) {
        current.status = "PAID_REQUIRES_REVIEW";
      } else {
        for (const item of current.products) {
          const updated = await Product.updateOne(
            { _id: item._id, quantity: { $gte: item.quantity } },
            { $inc: { quantity: -item.quantity } },
            { session }
          );
          if (updated.modifiedCount !== 1) throw new Error("Inventory changed while completing the order.");
        }
        current.status = "SUCCESSFUL";
      }
      current.transactionDate = payment.paid_at ? new Date(payment.paid_at) : new Date();
      current.fees = Number(payment.fees || 0) / 100;
      current.paymentChannel = payment.channel || payment.authorization?.channel;
      await current.save({ session });
      completedOrder = current;
    });
  } finally {
    await session.endSession();
  }
  return completedOrder || Transaction.findById(transaction._id);
};

export const initializePaystackTransaction = async (req, res, next) => {
  try {
    const userId = req.user?.userId;
    const { products } = req.body;
    if (!userId) return res.status(401).json({ message: "Please sign in to checkout." });
    if (!mongoose.Types.ObjectId.isValid(userId)) return res.status(401).json({ message: "Invalid customer session." });
    if (!Array.isArray(products) || products.length === 0 || products.length > 50) {
      return res.status(400).json({ message: "Your cart is empty or contains too many items." });
    }
    if (!Number.isFinite(deliveryCharge) || deliveryCharge < 0) {
      return res.status(500).json({ message: "Checkout pricing is not configured correctly." });
    }
    const quantities = new Map();
    for (const item of products) {
      if (!mongoose.Types.ObjectId.isValid(item?._id) || !Number.isInteger(item?.quantity) || item.quantity < 1 || item.quantity > 100) {
        return res.status(400).json({ message: "One or more cart items are invalid." });
      }
      quantities.set(item._id, (quantities.get(item._id) || 0) + item.quantity);
    }
    const productIds = [...quantities.keys()];
    const databaseProducts = await Product.find({ _id: { $in: productIds } });
    if (databaseProducts.length !== productIds.length) return res.status(400).json({ message: "One or more products are no longer available." });
    let subtotal = 0;
    const orderProducts = [];
    for (const product of databaseProducts) {
      const quantity = quantities.get(product._id.toString());
      if (!Number.isFinite(product.price) || product.price < 0 || product.quantity < quantity) {
        return res.status(409).json({ message: `${product.name} does not have enough stock.` });
      }
      subtotal += product.price * quantity;
      orderProducts.push({ _id: product._id, name: product.name, quantity, price: product.price });
    }
    // Product prices and delivery are in KES; the browser never supplies the amount charged.
    const amount = toMinorUnits(subtotal + deliveryCharge) / 100;
    if (amount < 3) return res.status(400).json({ message: "Paystack requires a minimum payment of KES 3." });
    const customer = await User.findById(userId).select("email");
    if (!customer?.email) return res.status(404).json({ message: "Customer account was not found." });
    const reference = generateReference();
    const transaction = await Transaction.create({
      reference, email: customer.email, amount, currency, products: orderProducts,
      status: "AWAITING_PAYMENT", userId,
    });
    try {
      const clientBaseUrl = process.env.FRONTENDCLIENTURL;
      if (!clientBaseUrl && process.env.NODE_ENV === "production") throw new Error("FRONTENDCLIENTURL is not configured.");
      const paystack = await Paystack.transaction.initialize({
        amount: toMinorUnits(amount), email: transaction.email, reference, currency,
        callback_url: `${clientBaseUrl || "http://localhost:5173"}/cart`,
      });
      return res.status(200).json(paystack.data);
    } catch (error) {
      await Transaction.updateOne({ _id: transaction._id, status: "AWAITING_PAYMENT" }, { $set: { status: "FAILED" } });
      throw error;
    }
  } catch (error) {
    return next(new ErrorBoundary(error?.message || "Unable to initialize payment", 500));
  }
};

export const handlePaystackWebhook = async (req, res, next) => {
  try {
    const rawBody = req.body;
    if ((!process.env.PAYSTACK_SECRET_KEY && !process.env.PAYSTACK_WEBHOOK_SECRET)) {
      return res.status(503).json({ message: "Payment webhook is not configured." });
    }
    if (!Buffer.isBuffer(rawBody)) return res.status(400).json({ message: "Invalid webhook request." });
    if (!verifyWebhookSignature(rawBody, req.headers)) return res.sendStatus(401);
    let event;
    try { event = JSON.parse(rawBody.toString("utf8")); }
    catch { return res.status(400).json({ message: "Invalid webhook payload." }); }
    if (event.event !== "charge.success") return res.sendStatus(200);
    const reference = event.data?.reference;
    if (!reference) return res.sendStatus(400);
    const transaction = await Transaction.findOne({ reference });
    if (!transaction) return res.sendStatus(404);
    const payment = await verifyWithPaystack(reference);
    if (payment.status !== "success" || payment.reference !== reference || payment.currency !== transaction.currency || Number(payment.amount) !== toMinorUnits(transaction.amount)) {
      return res.status(400).json({ message: "Payment details do not match the order." });
    }
    await completePaidOrder(transaction, payment);
    return res.sendStatus(200);
  } catch (error) {
    return next(new ErrorBoundary("Webhook processing error", 500));
  }
};

export const verifyPaystackTransaction = async (req, res, next) => {
  try {
    const { reference } = req.params;
    const userId = req.user?.userId;
    const transaction = await Transaction.findOne({ reference, userId });
    if (!transaction) return res.status(404).json({ status: "failed", message: "Transaction not found." });
    const payment = await verifyWithPaystack(reference);
    if (payment.status === "success" && payment.reference === reference && payment.currency === transaction.currency && Number(payment.amount) === toMinorUnits(transaction.amount)) {
      const completed = await completePaidOrder(transaction, payment);
      if (completed?.status === "PAID_REQUIRES_REVIEW") return res.status(200).json({ status: "review", message: "Payment received; order requires manual review." });
      if (completed?.status !== "SUCCESSFUL") return res.status(409).json({ status: "review", message: "Payment was confirmed but the order could not be completed automatically. Contact support." });
      return res.status(200).json({
        status: "success", message: "Payment successfully completed",
        data: { status: "success", amount: transaction.amount, channel: payment.channel, currency: transaction.currency, fees: Number(payment.fees || 0) / 100, transactionDate: payment.paid_at, email: transaction.email },
      });
    }
    if (payment.status === "pending") return res.status(200).json({ status: "pending", message: "Payment pending" });
    if (["failed", "abandoned"].includes(payment.status)) {
      await Transaction.updateOne({ _id: transaction._id, status: "AWAITING_PAYMENT" }, { $set: { status: "FAILED" } });
      return res.status(200).json({ status: "failed", message: "Payment failed." });
    }
    return res.status(200).json({ status: "pending", message: "Payment is being confirmed." });
  } catch (error) {
    return next(new ErrorBoundary("Unable to verify transaction", 500));
  }
};

const generateReference = () => `SC${Date.now()}${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
