import type { Request, Response } from "express";
import type { AdminRequest } from "../../middleware/admin-auth.middleware.js";

import {
  createFlowRequest,
  getFlowRequests,
  getFlowRequestById,
  getUserFlowRequests,
  reviewFlowRequest,
  listAvailableSongsForFlow,
  createAdminFlowRequestFromSong,
  attachSongToApprovedFlowRequest,
} from "./flow-request.service.js";

import {
  createFlowRequestSchema,
  listFlowRequestsSchema,
  userFlowRequestsSchema,
  reviewFlowRequestSchema,
} from "./flow-request.schema.js";

export async function submitFlowRequest(req: Request, res: Response) {
  const parsed = createFlowRequestSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid Flow request details.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const request = await createFlowRequest(parsed.data);

    return res.status(201).json({
      success: true,
      message: "Flow request submitted successfully.",
      data: request,
    });
  } catch (error) {
    console.error("Flow request submission failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to submit Flow request.",
    });
  }
}

export async function listFlowRequests(req: AdminRequest, res: Response) {
  const parsed = listFlowRequestsSchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid request filters.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const result = await getFlowRequests(parsed.data);

    return res.status(200).json({
      success: true,
      data: result.requests,
      pagination: result.pagination,
    });
  } catch (error) {
    console.error("Failed to retrieve Flow requests:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve Flow requests.",
    });
  }
}

export async function showFlowRequest(req: AdminRequest, res: Response) {
  const id = req.params.id;

  if (typeof id !== "string" || !id.trim()) {
    return res.status(400).json({
      success: false,
      message: "A valid request ID is required.",
    });
  }

  try {
    const request = await getFlowRequestById(id);

    if (!request) {
      return res.status(404).json({
        success: false,
        message: "Flow request not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: request,
    });
  } catch (error) {
    console.error("Failed to retrieve Flow request:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve Flow request.",
    });
  }
}

export async function listMyFlowRequests(req: Request, res: Response) {
  const parsed = userFlowRequestsSchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid Flow request history parameters.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const result = await getUserFlowRequests(
      parsed.data.requesterUserId,
      parsed.data.page,
      parsed.data.limit
    );

    return res.status(200).json({
      success: true,
      data: result.requests,
      pagination: result.pagination,
    });
  } catch (error) {
    console.error("Failed to retrieve Flow request history:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve Flow request history.",
    });
  }
}

export async function reviewFlowRequestByAdmin(
  req: AdminRequest,
  res: Response
) {
  const id = req.params.id;

  if (typeof id !== "string" || !id.trim()) {
    return res.status(400).json({
      success: false,
      message: "A valid request ID is required.",
    });
  }

  if (!req.admin) {
    return res.status(401).json({
      success: false,
      message: "Admin authentication required.",
    });
  }

  const parsed = reviewFlowRequestSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid review details.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const request = await reviewFlowRequest({
      requestId: id,
      adminId: req.admin.id,
      action: parsed.data.action,
      adminNotes: parsed.data.adminNotes,
      responseMessage: parsed.data.responseMessage,
    });

    if (!request) {
      return res.status(409).json({
        success: false,
        message: "Request not found or no longer pending review.",
      });
    }

    return res.status(200).json({
      success: true,
      message:
        parsed.data.action === "APPROVED"
          ? "Flow request approved and waiting for a catalogue song."
          : "Flow request rejected.",
      data: request,
    });
  } catch (error) {
    console.error("Failed to review Flow request:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to review Flow request.",
    });
  }
}

export async function listAvailableFlowSongsByAdmin(
  req: AdminRequest,
  res: Response,
) {
  const search =
    typeof req.query.search === "string"
      ? req.query.search.trim().slice(0, 160)
      : "";

  try {
    const songs = await listAvailableSongsForFlow(search || undefined);

    return res.status(200).json({
      success: true,
      data: songs,
    });
  } catch (error) {
    console.error("Failed to list eligible Flow songs:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve eligible catalogue songs.",
    });
  }
}

export async function createFlowRequestFromSongByAdmin(
  req: AdminRequest,
  res: Response,
) {
  if (!req.admin) {
    return res.status(401).json({
      success: false,
      message: "Admin authentication required.",
    });
  }

  const { adminCreateFlowFromSongSchema } = await import(
    "./admin-create-flow-from-song.schema.js"
  );

  const parsed = adminCreateFlowFromSongSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid catalogue song Flow details.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    const request = await createAdminFlowRequestFromSong({
      adminId: req.admin.id,
      ...parsed.data,
    });

    return res.status(201).json({
      success: true,
      message: "Catalogue song added to the Production Queue.",
      data: request,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to create Flow request.";

    if (message.includes("not eligible")) {
      return res.status(400).json({ success: false, message });
    }

    console.error("Catalogue song Flow creation failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create catalogue song Flow request.",
    });
  }
}


export async function attachApprovedSongToFlowRequestByAdmin(
  req: AdminRequest,
  res: Response,
) {
  if (!req.admin) {
    return res.status(401).json({
      success: false,
      message: "Admin authentication required.",
    });
  }

  const id = req.params.id;
  const songId = req.body?.songId;

  if (typeof id !== "string" || !id.trim() ||
      typeof songId !== "string" || !songId.trim()) {
    return res.status(400).json({
      success: false,
      message: "A valid request ID and song ID are required.",
    });
  }

  try {
    const request = await attachSongToApprovedFlowRequest({
      requestId: id,
      songId,
    });

    return res.status(200).json({
      success: true,
      message: "Approved catalogue song linked. Request queued for production.",
      data: request,
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Unable to attach catalogue song.";

    if (message.includes("not eligible") ||
        message.includes("not waiting") ||
        message.includes("changed while")) {
      return res.status(409).json({ success: false, message });
    }

    console.error("Failed to attach song to Flow request:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to attach catalogue song.",
    });
  }
}
