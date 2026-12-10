import "dotenv/config";
import express from "express";
import cors from "cors";
import session from "express-session";
import swaggerUi from "swagger-ui-express";
import mongoose from "mongoose";

import { connectDatabase } from "./config/db.js";
import router, { getProductDetails, getProducts } from "./routes/product.js";
import newsLetterRouter from "./routes/newsletter.js";
import reviewRouter from "./routes/review.js";
import clientAuthRouter from "./routes/auth/client.js";
import adminAuthRouter from "./routes/auth/admin.js";
import paymentRouter from "./routes/payment.js";
import transactionRouter from "./routes/transaction.js";
import orderRouter from "./routes/order.js";
import { authenticateRequest, requireAdmin } from "./controllers/auth/global.js";
import { getCheckoutConfig, handlePaystackWebhook } from "./controllers/services/payment/paystack.js";
import swaggerDocument from "./swagger-output.json" with { type: "json" };

const app = express();
const isProduction = process.env.NODE_ENV === "production";
const sessionSecret = process.env.SESSION_SECRET || process.env.COOKIE_SEESION;

if (isProduction && !sessionSecret) {
  throw new Error("SESSION_SECRET must be configured in production.");
}

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  process.env.FRONTENDCLIENTURL,
  process.env.FRONTENDADMINURL,
]
  .filter(Boolean)
  .flatMap((origin) => origin.split(",").map((value) => value.trim()));

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("Origin is not allowed by CORS"));
    },
    credentials: true,
  })
);

app.use(
  session({
    secret: sessionSecret || "shopco-local-development-session-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: isProduction,
      httpOnly: true,
      sameSite: isProduction ? "none" : "lax",
      maxAge: 60 * 60 * 1000,
    },
  })
);

// Paystack requires the unparsed request body to validate its signature.
app.post(
  "/webhook/paystack",
  express.raw({ type: "application/json" }),
  handlePaystackWebhook
);

app.use(express.json({ limit: "1mb" }));

app.get("/api/checkout-config", getCheckoutConfig);

app.get("/health", (_req, res) => {
  const databaseReady = mongoose.connection.readyState === 1;
  res.status(databaseReady ? 200 : 503).json({
    status: databaseReady ? "ok" : "degraded",
    database: databaseReady ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", clientAuthRouter);
app.use("/api/auth/admin", adminAuthRouter);
app.use("/api", newsLetterRouter);

// Public catalogue is read-only. Product changes require an active admin session.
app.get("/api/products", getProducts);
app.get("/api/products/:id", getProductDetails);
app.use("/api/auth/products", authenticateRequest, requireAdmin, router);

app.use("/api/auth", authenticateRequest, orderRouter);
app.use("/api", reviewRouter);
app.use("/api/auth", authenticateRequest, paymentRouter);
app.use("/api/auth/admin", authenticateRequest, requireAdmin, transactionRouter);

app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument));

app.use((err, _req, res, _next) => {
  const status = Number.isInteger(err.status) ? err.status : 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    message: status >= 500 ? "An unexpected server error occurred." : err.message,
  });
});

const startServer = async () => {
  await connectDatabase();
  const port = Number(process.env.PORT) || 5000;
  app.listen(port, () => {
    console.log(`shop.co API listening on port ${port}`);
  });
};

startServer().catch((error) => {
  console.error("Unable to start shop.co API:", error);
  process.exit(1);
});
