import express from "express";
import {
  createAdminAccount,
  disableUser,
  enableUser,
  forgotPassword,
  resetPassword,
  getAllUsers,
  InviteAdmin,
  loginAdminAccount,
} from "../../controllers/auth/admin.js";
import { authenticateRequest, requireAdmin, requireSuperAdmin } from "../../controllers/auth/global.js";

const router = express.Router();

// The first administrator can be bootstrapped only while the admin collection is empty.
// All ongoing administrator management requires an authenticated active admin.
router.post("/signup", createAdminAccount);
router.post("/login", loginAdminAccount);
router.post("/forgotPassword", forgotPassword);
router.post("/resetPassword", resetPassword);
router.post("/invite", authenticateRequest, requireAdmin, requireSuperAdmin, InviteAdmin);
router.get("/users", authenticateRequest, requireAdmin, getAllUsers);
router.post("/disableUser", authenticateRequest, requireAdmin, requireSuperAdmin, disableUser);
router.post("/enableUser", authenticateRequest, requireAdmin, requireSuperAdmin, enableUser);

export default router;
