import crypto from "node:crypto";
import { ErrorBoundary } from "../../error/index.js";
import { User } from "../../models/auth.js";
import bcrypt from "bcryptjs";
import { createToken } from "./global.js";
import { sendMail } from "../services/mail/index.js";

export const createClientAccount = async (req, res, next) => {
  const { email, password } = req.body;
  try {
    if (typeof email !== "string" || typeof password !== "string" || password.length < 8) {
      return res.status(400).json({ success: false, message: "Enter a valid email and a password of at least 8 characters." });
    }
    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (user) {
      return res.status(400).json({ success: false, message: "User already exists" });
    }
    const hashPassword = await bcrypt.hash(password, 12);
    const newUser = new User({ email: normalizedEmail, password: hashPassword });
    await newUser.save();
    return res.status(201).json({ success: true, message: "Account created successfully" });
  } catch (error) {
    return next(new ErrorBoundary("Unable to create account", 500));
  }
};

export const loginClientAccount = async (req, res, next) => {
  const { email, password } = req.body;
  try {
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const user = await User.findOne({ email: normalizedEmail });
    if (!user || typeof password !== "string") {
      return res.status(400).json({ success: false, message: "Invalid credentials" });
    }
    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return res.status(400).json({ success: false, message: "Invalid credentials" });
    }
    const token = createToken(user._id);
    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: { userId: user._id, token },
    });
  } catch (error) {
    return next(new ErrorBoundary("Unable to login", 500));
  }
};

export const clientDetails = async (req, res, next) => {
  const { id } = req.params;
  try {
    if (req.user?.userId !== id) {
      return res.status(403).json({ success: false, message: "You can only access your own account." });
    }
    const user = await User.findById(id).select("-password");
    if (!user) {
      return res.status(404).json({ success: false, message: "User does not exist" });
    }
    return res.status(200).json({ success: true, message: "User details", data: { user } });
  } catch (error) {
    return next(new ErrorBoundary("Unable to retrieve client details", 500));
  }
};

export const forgotPassword = async (req, res, next) => {
  const normalizedEmail = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  try {
    const user = await User.findOne({ email: normalizedEmail });
    const message = "If an account exists for that email, password reset instructions will be sent.";
    if (!user) return res.status(200).json({ success: true, message });

    const rawToken = crypto.randomBytes(32).toString("hex");
    user.resetPasswordToken = crypto.createHash("sha256").update(rawToken).digest("hex");
    user.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const appUrl = (process.env.CLIENT_APP_URL || process.env.FRONTENDCLIENTURL || "").split(",")[0].trim().replace(/\/$/, "");
    if (!appUrl) throw new Error("CLIENT_APP_URL is not configured.");
    const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
    try {
      await sendMail({
        recipient: normalizedEmail,
        subject: "Reset your Shop.co password",
        mail: `<h2>Password reset requested</h2><p>Use the link below to choose a new password. This link expires in 15 minutes and can only be used once.</p><p><a href="${resetUrl}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
      });
    } catch (mailError) {
      user.resetPasswordToken = null;
      user.resetPasswordExpires = null;
      await user.save();
      throw mailError;
    }
    return res.status(200).json({ success: true, message });
  } catch (error) {
    return next(new ErrorBoundary("Unable to send password reset instructions", 500));
  }
};

export const resetPassword = async (req, res, next) => {
  const { token, password } = req.body;
  try {
    if (typeof token !== "string" || typeof password !== "string" || password.length < 8) {
      return res.status(400).json({ success: false, message: "Use a valid reset link and a password of at least 8 characters." });
    }
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const user = await User.findOne({
      resetPasswordToken: tokenHash,
      resetPasswordExpires: { $gt: new Date() },
    }).select("+resetPasswordToken +resetPasswordExpires");
    if (!user) return res.status(400).json({ success: false, message: "This password reset link is invalid or has expired. Request a new one." });

    user.password = await bcrypt.hash(password, 12);
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    await user.save();
    return res.status(200).json({ success: true, message: "Password updated. You can now sign in." });
  } catch (error) {
    return next(new ErrorBoundary("Unable to reset password", 500));
  }
};
