import { management } from "./flow-engagement.routes.js";
import { Router } from "express";
import { requireAdmin } from "../../middleware/admin-auth.middleware.js";
import {
  archivePublishedFlow,
  createAdminChoice,
  createAdminChoiceUploadUrl,
  listPublishedFlows,
  permanentlyDeleteFlow,
  restoreArchivedFlow,
  showPublishedFlow,
  updatePublishedFlow,
} from "./flow-catalogue.controller.js";

const router = Router();

router.use(requireAdmin);
router.use(management);

router.get("/", listPublishedFlows);

router.post(
  "/admin-choice/upload-url",
  createAdminChoiceUploadUrl,
);

router.post("/admin-choice", createAdminChoice);

router.get("/:id", showPublishedFlow);
router.patch("/:id", updatePublishedFlow);
router.patch("/:id/archive", archivePublishedFlow);
router.patch("/:id/restore", restoreArchivedFlow);
router.delete("/:id", permanentlyDeleteFlow);

export default router;
