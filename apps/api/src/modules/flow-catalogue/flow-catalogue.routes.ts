import { Router } from "express";
import { requireAdmin } from "../../middleware/admin-auth.middleware.js";
import {
  archivePublishedFlow,
  createAdminChoice,
  createAdminChoiceUploadUrl,
  listPublishedFlows,
  permanentlyDeleteAdminChoice,
  restoreArchivedFlow,
  showPublishedFlow,
  updatePublishedFlow,
} from "./flow-catalogue.controller.js";

const router = Router();

router.use(requireAdmin);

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
router.delete("/:id", permanentlyDeleteAdminChoice);

export default router;
