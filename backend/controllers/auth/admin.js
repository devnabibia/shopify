import crypto from "node:crypto";
import { ErrorBoundary } from "../../error/index.js";
import bcrypt from "bcryptjs";
import { Admin } from "../../models/auth.js";
import { createToken } from "./global.js";
import { sendMail } from "../services/mail/index.js";
export const createAdminAccount = async (req, res, next) => {
  const { email, password } = req.body;
  try {
    if (typeof email !== "string" || typeof password !== "string" || password.length < 12) {
      return res.status(400).json({ success: false, message: "Use a valid email and a password of at least 12 characters." });
    }
    const bootstrapToken = process.env.ADMIN_BOOTSTRAP_TOKEN;
    const suppliedToken = req.headers["x-admin-bootstrap-token"];
    if (
      !bootstrapToken ||
      typeof suppliedToken !== "string" ||
      Buffer.byteLength(suppliedToken) !== Buffer.byteLength(bootstrapToken) ||
      !crypto.timingSafeEqual(Buffer.from(suppliedToken), Buffer.from(bootstrapToken))
    ) {
      return res.status(403).json({ success: false, message: "Administrator bootstrap is not authorized." });
    }
    if (await Admin.countDocuments({}) > 0) {
      return res.status(403).json({ success: false, message: "Administrator registration is closed. Ask an existing administrator to invite you." });
    }
    const normalizedEmail = email.trim().toLowerCase();
    let admin = await Admin.findOne({ email: normalizedEmail });
    if (admin) {
      return res.status(400).json({
        success: false,
        message: "Administrator already exists",
      });
    } else {
      const hashPassword = await bcrypt.hash(password, 12);
      const newUser = new Admin({ email: normalizedEmail, password: hashPassword, role: "SUPER_ADMIN" });
      await newUser.save();
      res.status(201).json({
        success: true,
        message: "Account created successfully",
      });
    }
  } catch (error) {
    next(new ErrorBoundary("Unable to create account", 500));
  }
};

export const loginAdminAccount = async (req, res, next) => {
  const { email, password } = req.body;
  try {
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const admin = await Admin.findOne({ email: normalizedEmail });
    if (!admin) {
      return res.status(400).json({
        success: false,
        message: "Administrator does not exist",
      });
    }
    if (admin.status === "INACTIVE") {
      return res.status(400).json({
        success: false,
        message: "Administrator account is inactive",
      });
    }
    const isValid = await bcrypt.compare(password, admin.password);
    if (isValid) {
      const token = createToken(admin._id);
      res.status(200).json({
        success: true,
        message: "Login successful",
        data: admin._id,
        data: {
          userId: admin._id,
          token,
        },
      });
    } else {
      res.status(400).json({
        success: false,
        message: "Invalid credentials",
      });
    }
  } catch (error) {
    next(
      new ErrorBoundary(
        error?.response?.data?.message ?? "Unable to validate credentials"
      )
    );
  }
};

export const getAllUsers = async (req, res, next) => {
  try {
    const users = await Admin.find({});
    if (!users) {
      return res.status(500).json({
        success: false,
        message: "No users found",
      });
    }
    const data = users.map((user) => {
      return {
        _id: user._id,
        email: user.email,
        createdAt: user.createdAt,
        status: user.status,
        role: user.role,
      };
    });
    res.status(200).json({
      success: true,
      message: "Users fetched successfully",
      data: data,
    });
  } catch (error) {
    next(new ErrorBoundary("Unable to fetch users", 500));
  }
};

export const disableUser = async (req, res, next) => {
  const { email } = req.body;
  try {
    const user = await Admin.findOne({ email: typeof email === "string" ? email.trim().toLowerCase() : "" });
    if (!user) {
      return res.status(404).json({ success: false, message: "User does not exist" });
    }
    if (user._id.equals(req.admin?._id)) {
      return res.status(400).json({ success: false, message: "You cannot disable your own administrator account." });
    }
    if (user.role === "SUPER_ADMIN" && await Admin.countDocuments({ role: "SUPER_ADMIN", status: "ACTIVE" }) <= 1) {
      return res.status(400).json({ success: false, message: "The last active Super Admin cannot be disabled." });
    }
    user.status = "INACTIVE";
    await user.save();
    res.status(200).json({
      success: true,
      message: "User disabled successfully",
    });
  } catch (error) {
    next(new ErrorBoundary("Unable to update user status", 500));
  }
};

export const enableUser = async (req, res, next) => {
  const { email } = req.body;
  try {
    const user = await Admin.findOne({ email: typeof email === "string" ? email.trim().toLowerCase() : "" });
    if (!user) {
      return res.status(404).json({ success: false, message: "User does not exist" });
    }
    user.status = "ACTIVE";
    await user.save();
    res.status(200).json({
      success: true,
      message: "User enabled successfully",
    });
  } catch (error) {
    next(new ErrorBoundary("Unable to update user status", 500));
  }
};

export const forgotPassword = async (req, res, next) => {
  const normalizedEmail = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  try {
    const admin = await Admin.findOne({ email: normalizedEmail });
    const message = "If an administrator account exists for that email, password reset instructions will be sent.";
    if (!admin) return res.status(200).json({ success: true, message });

    const rawToken = crypto.randomBytes(32).toString("hex");
    admin.resetPasswordToken = crypto.createHash("sha256").update(rawToken).digest("hex");
    admin.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
    await admin.save();

    const appUrl = (process.env.ADMIN_APP_URL || process.env.FRONTENDADMINURL || "").split(",")[0].trim().replace(/\/$/, "");
    if (!appUrl) throw new Error("ADMIN_APP_URL is not configured.");
    const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
    try {
      await sendMail({
        recipient: normalizedEmail,
        subject: "Reset your Shop.co administrator password",
        mail: `<h2>Administrator password reset</h2><p>Use the link below to choose a new password. This link expires in 15 minutes and can only be used once.</p><p><a href="${resetUrl}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
      });
    } catch (mailError) {
      admin.resetPasswordToken = null;
      admin.resetPasswordExpires = null;
      await admin.save();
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
    if (typeof token !== "string" || typeof password !== "string" || password.length < 12) {
      return res.status(400).json({ success: false, message: "Use a valid reset link and a password of at least 12 characters." });
    }
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const admin = await Admin.findOne({
      resetPasswordToken: tokenHash,
      resetPasswordExpires: { $gt: new Date() },
    }).select("+resetPasswordToken +resetPasswordExpires");
    if (!admin) return res.status(400).json({ success: false, message: "This password reset link is invalid or has expired. Request a new one." });

    admin.password = await bcrypt.hash(password, 12);
    admin.resetPasswordToken = null;
    admin.resetPasswordExpires = null;
    await admin.save();
    return res.status(200).json({ success: true, message: "Password updated. You can now sign in." });
  } catch (error) {
    return next(new ErrorBoundary("Unable to reset password", 500));
  }
};

export const InviteAdmin = async (req, res, next) => {
  const { email } = req.body;
  try {
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ success: false, message: "Enter a valid email address." });
    }
    const user = await Admin.findOne({ email: normalizedEmail });
    if (user) {
      return res.status(400).json({
        success: false,
        message: "Administrator already exists",
      });
    } else {
      const password = generatePassword();
      const hashedPassword = await bcrypt.hash(password, 12);
      const newUser = await Admin.create({
        email: normalizedEmail,
        role: "ADMIN",
        password: hashedPassword,
      });
      await newUser.save();
      await sendMail({
        recipient: normalizedEmail,
        subject: "Welcome to Shop.co – Your Account Has Been Created",
        mail: `
        <h4>Welcome to Shop.co!</h4>
        <p>An account has been successfully created for you.</p>
        <p><strong>Password:</strong> ${password}</p>
        <p>You can use this password to <a href="https://shop-co-ecommerce-store-admin.vercel.app//login">log into your account</a>.</p>
        <p>If you have any questions or did not expect this email, please <a href="https://shop-co-ecommerce-store.vercel.app" target="_blank" rel="noopener noreferrer">contact our support team</a> immediately.</p>
        <p>Best regards,<br>The <a href="https://shop-co-ecommerce-store-admin.vercel.app" target="_blank" rel="noopener noreferrer">Shop.co</a> Team</p>
      `,
      });
      res.status(200).json({
        success: true,
        message:
          "An account has been created for you, check your email to proceed.",
      });
    }
  } catch (error) {
    next(new ErrorBoundary("Unable to create account", 500));
  }
};
