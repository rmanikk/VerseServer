import { Router } from "express";

import {
  adminLogin,
  getAdminProfile,
  updateAdminProfile,
  changeAdminPassword,
} from "./auth.controller.js";

import { requireAdmin } from "../../middleware/admin-auth.middleware.js";

const router = Router();

router.post("/login", adminLogin);

router.get("/me", requireAdmin, getAdminProfile);
router.patch("/me", requireAdmin, updateAdminProfile);
router.patch("/password", requireAdmin, changeAdminPassword);

export default router;
