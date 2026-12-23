import type { Response } from "express";
import type { AdminRequest } from "../../middleware/admin-auth.middleware.js";
import { FlowCategory } from "../../generated/prisma/client.js";
import { flowReviewDecisionSchema, publishFlowSchema, readyForReviewSchema } from "./flow-review.schema.js";
import { decideFlowReview, getReadyForReview } from "./flow-review.service.js";

export async function listReadyForReview(req: AdminRequest, res: Response) {
  const parsed = readyForReviewSchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ success: false, message: "Invalid Ready for Review filters." });
  }
  try {
    const { requests, counts, pagination } = await getReadyForReview(parsed.data);
    return res.json({ success: true, data: requests, counts, pagination, categories: Object.values(FlowCategory) });
  } catch (error) {
    console.error("Failed to load reviews", error);
    return res.status(500).json({ success: false, message: "Unable to load videos for review." });
  }
}

export const reviewReadyFlow = (req: AdminRequest, res: Response) => submit(req, res, false);
export const publishReadyFlow = (req: AdminRequest, res: Response) => submit(req, res, true);

async function submit(req: AdminRequest, res: Response, publishing: boolean) {
  if (!req.admin) return res.status(401).json({ success: false, message: "Admin authentication required." });
  const id = req.params.id;
  if (typeof id !== "string" || !id.trim()) {
    return res.status(400).json({ success: false, message: "A valid Flow request ID is required." });
  }
  const parsed = publishing
    ? publishFlowSchema.transform(data => ({ ...data, action: "PUBLISH" as const })).safeParse(req.body)
    : flowReviewDecisionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false, message: parsed.error.issues[0].message, errors: parsed.error.flatten().fieldErrors,
    });
  }
  try {
    const result = await decideFlowReview(id, parsed.data, req.admin.id);
    if (result.kind === "NOT_FOUND") {
      return res.status(404).json({ success: false, message: "Flow request not found." });
    }
    if (result.kind === "CONFLICT") {
      return res.status(409).json({
        success: false,
        message: "This version is no longer eligible for that action. Refresh the list and check its review status.",
      });
    }
    const messages = {
      APPROVE: "Video accepted. Open Approved to publish it.",
      REJECT: "Video returned to production for revision.",
      PUBLISH: "Video published successfully.",
    };
    return res.json({ success: true, message: messages[parsed.data.action], data: result.request });
  } catch (error) {
    console.error("Flow decision failed", error);
    return res.status(500).json({ success: false, message: "Unable to save this decision. Refresh and try again." });
  }
}
