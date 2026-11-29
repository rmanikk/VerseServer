import { Router } from "express";

import { requireAdmin } from "../../middleware/admin-auth.middleware.js";

import {
  getDashboardOverviewController,
  getDashboardStorageController,
} from "./dashboard.controller.js";

const router = Router();

router.use(requireAdmin);

router.get("/overview", getDashboardOverviewController);
router.get("/storage", getDashboardStorageController);

export default router;
