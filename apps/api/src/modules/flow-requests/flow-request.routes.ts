import { Router } from "express";

import { requireAdmin } from "../../middleware/admin-auth.middleware.js";
import { requireVerseHanaService } from "../../middleware/versehana-auth.middleware.js";

import {
  submitFlowRequest,
  listMyFlowRequests,
  listFlowRequests,
  showFlowRequest,
  reviewFlowRequestByAdmin,
  listAvailableFlowSongsByAdmin,
  createFlowRequestFromSongByAdmin,
  attachApprovedSongToFlowRequestByAdmin,
} from "./flow-request.controller.js";

import {
  listProductionQueue,
  changeProductionStatus,
  rejectQueuedProductionRequest,
  removeFailedProductionRequest,
} from "./production-queue.controller.js";

import {
  listReadyForReview,
  reviewReadyFlow,
  publishReadyFlow,
} from "../flow-reviews/flow-review.controller.js";

const router = Router();

// VerseHana service routes
router.post("/", requireVerseHanaService, submitFlowRequest);
router.get("/my-requests", requireVerseHanaService, listMyFlowRequests);

// Admin Ready for Review routes
router.get("/ready-for-review", requireAdmin, listReadyForReview);
router.patch("/:id/review-decision", requireAdmin, reviewReadyFlow);
router.patch("/:id/publish", requireAdmin, publishReadyFlow);

// Admin production queue routes
router.get("/production-queue", requireAdmin, listProductionQueue);
router.patch("/:id/production-status", requireAdmin, changeProductionStatus);
router.patch("/:id/reject", requireAdmin, rejectQueuedProductionRequest);
router.patch("/:id/remove-from-queue", requireAdmin, removeFailedProductionRequest);

// Admin request creation and review routes
router.get("/available-songs", requireAdmin, listAvailableFlowSongsByAdmin);
router.post(
  "/admin-create-from-song",
  requireAdmin,
  createFlowRequestFromSongByAdmin,
);
router.get("/", requireAdmin, listFlowRequests);
router.get("/:id", requireAdmin, showFlowRequest);
router.patch("/:id/review", requireAdmin, reviewFlowRequestByAdmin);
router.patch("/:id/attach-song", requireAdmin, attachApprovedSongToFlowRequestByAdmin);

export default router;
