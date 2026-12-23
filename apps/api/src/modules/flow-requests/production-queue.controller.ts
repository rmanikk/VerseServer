import type { Response } from "express";
import type { AdminRequest } from "../../middleware/admin-auth.middleware.js";

import {
  productionQueueSchema,
  removeFromQueueIdSchema,
  updateProductionStatusSchema,
} from "./production-queue.schema.js";

import {
  getProductionQueue,
  updateProductionStatus,
  rejectQueuedFlowRequest,
  removeFailedFlowRequest,
} from "./production-queue.service.js";

import { FlowProductionStatus } from "../../generated/prisma/client.js";

export async function listProductionQueue(
  req: AdminRequest,
  res: Response,
) {
  const parsed = productionQueueSchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid production queue filters.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const result = await getProductionQueue({
      ...parsed.data,
      productionStatus: parsed.data.productionStatus as
        | FlowProductionStatus
        | undefined,
    });

    return res.status(200).json({
      success: true,
      data: result.requests,
      counts: result.counts,
      pagination: result.pagination,
    });
  } catch (error) {
    console.error("Failed to retrieve production queue:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve production queue.",
    });
  }
}

export async function changeProductionStatus(
  req: AdminRequest,
  res: Response,
) {
  const id = req.params.id;

  if (typeof id !== "string" || !id.trim()) {
    return res.status(400).json({
      success: false,
      message: "A valid request ID is required.",
    });
  }

  const parsed = updateProductionStatusSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid production status.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const result = await updateProductionStatus(
      id,
      parsed.data.productionStatus as FlowProductionStatus,
    );

    if (result.kind === "NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "Flow request not found.",
      });
    }

    if (result.kind === "MISSING_AUDIO") {
      return res.status(409).json({
        success: false,
        message: "This song has no verified default audio asset in the configured music bucket. Production was not started.",
      });
    }

    if (result.kind === "MISSING_LYRICS") {
      return res.status(409).json({
        success: false,
        message: "This song needs Romanized lyrics before production can start.",
      });
    }

    if (result.kind === "INVALID_TRANSITION") {
      return res.status(409).json({
        success: false,
        message: "This production status transition is not allowed.",
        data: {
          currentStatus: result.currentStatus,
          requestedStatus: result.requestedStatus,
        },
      });
    }

    if (result.kind === "CONFLICT") {
      return res.status(409).json({
        success: false,
        message: "The request was updated by another operation. Refresh and try again.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Production status updated successfully.",
      data: result.request,
    });
  } catch (error) {
    console.error("Failed to update production status:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update production status.",
    });
  }
}


export async function rejectQueuedProductionRequest(
  req: AdminRequest,
  res: Response,
) {
  const id = req.params.id;

  if (typeof id !== "string" || !id.trim()) {
    return res.status(400).json({
      success: false,
      message: "A valid request ID is required.",
    });
  }

  try {
    const result = await rejectQueuedFlowRequest(id);

    if (result.kind === "NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "Flow request not found.",
      });
    }

    if (result.kind === "INVALID_STATE") {
      return res.status(409).json({
        success: false,
        message: "Only queued requests can be rejected here.",
      });
    }

    if (result.kind === "CONFLICT") {
      return res.status(409).json({
        success: false,
        message: "The request changed during this action. Refresh and try again.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Queued Flow request rejected successfully.",
    });
  } catch (error) {
    console.error("Failed to reject queued Flow request:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to reject this Flow request.",
    });
  }
}

export async function removeFailedProductionRequest(
  req: AdminRequest,
  res: Response,
) {
  if (!req.admin) {
    return res.status(401).json({ success: false, message: "Admin authentication required." });
  }

  const id = removeFromQueueIdSchema.safeParse(req.params.id);
  if (!id.success) {
    return res.status(400).json({ success: false, message: "A valid request ID is required." });
  }

  try {
    const outcome = await removeFailedFlowRequest(id.data, req.admin.id);
    if (outcome === "NOT_FOUND") {
      return res.status(404).json({ success: false, message: "Flow request not found." });
    }
    if (outcome !== "REMOVED") {
      return res.status(409).json({
        success: false,
        message: outcome === "ACTIVE_JOB"
          ? "Production work is still active. Refresh the queue and try again later."
          : "Only approved requests with failed production can be removed.",
      });
    }
    return res.status(200).json({
      success: true,
      message: "Flow removed from the Production Queue successfully.",
    });
  } catch (error) {
    console.error("Failed to remove Flow from queue:", error);
    return res.status(500).json({ success: false, message: "Unable to remove this Flow." });
  }
}
