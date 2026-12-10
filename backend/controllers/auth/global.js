import jwt from "jsonwebtoken";
import { Admin } from "../../models/auth.js";

export const authenticateRequest = async (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ message: "Unauthorized" });

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ message: "Forbidden" });
    req.user = user;
    next();
  });
};

export const requireAdmin = async (req, res, next) => {
  try {
    const admin = await Admin.findById(req.user?.userId).select("_id status role");
    if (!admin || admin.status !== "ACTIVE") {
      return res.status(403).json({ message: "Administrator access required." });
    }
    req.admin = admin;
    return next();
  } catch {
    return res.status(403).json({ message: "Administrator access required." });
  }
};

export const requireSuperAdmin = (req, res, next) => {
  if (req.admin?.role !== "SUPER_ADMIN") {
    return res.status(403).json({ message: "Super Admin access required." });
  }
  return next();
};

export const createToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: "1d",
  });
};
