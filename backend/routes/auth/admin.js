import express from "express";
import {
  createAdminAccount,
  disableUser,
  enableUser,
  forgotPassword,
  getAllUsers,
  InviteAdmin,
  loginAdminAccount,
} from "../../controllers/auth/admin.js";
import { authenticateRequest, requireAdmin } from "../../controllers/auth/global.js";

const router = express.Router();

// The first administrator can be bootstrapped only while the admin collection is empty.
// All ongoing administrator management requires an authenticated active admin.
router.post("/signup", createAdminAccount);
router.post("/login", loginAdminAccount);
router.post("/forgotPassword", forgotPassword);
router.post("/invite", authenticateRequest, requireAdmin, InviteAdmin);
router.get("/users", authenticateRequest, requireAdmin, getAllUsers);
router.post("/disableUser", authenticateRequest, requireAdmin, disableUser);
router.post("/enableUser", authenticateRequest, requireAdmin, enableUser);

export default router;
