import type { Response } from "express";
import type { AdminRequest } from "../../middleware/admin-auth.middleware.js";
import { FlowCategory } from "../../generated/prisma/client.js";

import {
  flowReviewDecisionSchema,
  readyForReviewSchema,
} from "./flow-review.schema.js";
import {
  decideFlowReview,
  getReadyForReview,
} from "./flow-review.service.js";

export async function listReadyForReview(req: AdminRequest, res: Response) {
  const parsed = readyForReviewSchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid Ready for Review filters.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const result = await getReadyForReview({
      ...parsed.data,
      category: parsed.data.category as FlowCategory | undefined,
    });

    return res.status(200).json({
      success: true,
      data: result.requests,
      pagination: result.pagination,
    });
  } catch (error) {
    console.error("Failed to retrieve Flows ready for review:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve Flows ready for review.",
    });
  }
}

export async function reviewReadyFlow(req: AdminRequest, res: Response) {
  const id = req.params.id;

  if (typeof id !== "string" || !id.trim()) {
    return res.status(400).json({
      success: false,
      message: "A valid Flow request ID is required.",
    });
  }

  const parsed = flowReviewDecisionSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid Flow review decision.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const result = await decideFlowReview(id, parsed.data.action);

    if (result.kind === "NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "Flow request not found.",
      });
    }

    if (result.kind === "NOT_READY") {
      return res.status(409).json({
        success: false,
        message: "This request is not ready for review or has no verified MP4 video.",
      });
    }

    if (result.kind === "CONFLICT") {
      return res.status(409).json({
        success: false,
        message: "This Flow was updated by another operation. Refresh and try again.",
      });
    }

    return res.status(200).json({
      success: true,
      message:
        parsed.data.action === "APPROVE"
          ? "Flow approved and published successfully."
          : "Flow returned to production for correction.",
      data: result.request,
    });
  } catch (error) {
    console.error("Failed to process Flow review decision:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to process the Flow review decision.",
    });
  }
}
