import { ErrorBoundary } from "../../error/index.js";
import { User } from "../../models/auth.js";
import bcrypt from "bcryptjs";
import { createToken } from "./global.js";
import { generatePassword } from "../../utils.js";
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
  const { email } = req.body;
  try {
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(200).json({ success: true, message: "If an account exists for that email, password reset instructions will be sent." });
    }
    const password = generatePassword();
    const hashPassword = await bcrypt.hash(password, 12);
    const updatedUser = await User.findOneAndUpdate(
      { email: normalizedEmail },
      { $set: { password: hashPassword } },
      { new: true }
    );
    if (!updatedUser) {
      return res.status(500).json({ success: false, message: "Unable to update password" });
    }
    await sendMail({
      recipient: normalizedEmail,
      subject: "Your Password Has Been Reset",
      mail: `
        <h4>Password Reset Successful</h4>
        <p>Your password has been reset.</p>
        <p><strong>Temporary password:</strong> ${password}</p>
        <p>Please sign in and change it immediately.</p>
        <p>Best regards,<br>Team Shop.co</p>`,
    });
    return res.status(200).json({ success: true, message: "Password reset instructions have been sent if the account exists." });
  } catch (error) {
    return next(new ErrorBoundary("Unable to reset password", 500));
  }
};
