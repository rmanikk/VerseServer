import { FlowCategory } from "../../generated/prisma/client.js";
import type { Response } from "express";
import type { AdminRequest } from "../../middleware/admin-auth.middleware.js";
import {
  createAdminChoiceFlowSchema,
  flowCatalogueListSchema,
  flowVideoUploadUrlSchema,
  updateFlowMetadataSchema,
} from "./flow-catalogue.schema.js";
import {
  createAdminChoiceFlow,
  deleteCatalogueFlow,
  getCatalogueFlow,
  issueAdminChoiceUploadUrl,
  listCatalogueFlows,
  setCatalogueFlowArchived,
  updateCatalogueFlow,
} from "./flow-catalogue.service.js";

function getFlowId(req: AdminRequest): string | null {
  const id = req.params.id;
  return typeof id === "string" && id.trim() ? id : null;
}

export async function listPublishedFlows(req: AdminRequest, res: Response) {
  const parsed = flowCatalogueListSchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid catalogue filters.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const result = await listCatalogueFlows(parsed.data);

    return res.json({
      success: true,
      data: result.flows,
      pagination: result.pagination,
      categories: Object.values(FlowCategory),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error instanceof Error
        ? error.message
        : "Unable to load Published Flows.",
    });
  }
}

export async function showPublishedFlow(req: AdminRequest, res: Response) {
  const id = getFlowId(req);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "A valid Flow ID is required.",
    });
  }

  try {
    const flow = await getCatalogueFlow(
      id,
      typeof req.query.jobId === "string" ? req.query.jobId : undefined,
      req.query.download === "1",
    );

    if (!flow) {
      return res.status(404).json({
        success: false,
        message: "Flow not found.",
      });
    }

    return res.json({ success: true, data: flow });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error instanceof Error
        ? error.message
        : "Unable to load Flow.",
    });
  }
}

export async function createAdminChoiceUploadUrl(
  req: AdminRequest,
  res: Response,
) {
  const parsed = flowVideoUploadUrlSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid MP4 upload details.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const result = await issueAdminChoiceUploadUrl(
      parsed.data.fileSizeBytes,
    );

    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error instanceof Error
        ? error.message
        : "Unable to create upload URL.",
    });
  }
}

export async function createAdminChoice(
  req: AdminRequest,
  res: Response,
) {
  if (!req.admin?.id) {
    return res.status(401).json({
      success: false,
      message: "Admin authentication is required.",
    });
  }

  const parsed = createAdminChoiceFlowSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid Admin Choice details.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const flow = await createAdminChoiceFlow(
      parsed.data,
      req.admin.id,
    );

    return res.status(201).json({
      success: true,
      message: "Admin Choice Flow published successfully.",
      data: { ...flow, videoFileSizeBytes: flow.videoFileSizeBytes?.toString() ?? null },
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Unable to create Admin Choice Flow.";

    const clientError =
      message.includes("not found") ||
      message.includes("metadata") ||
      message.includes("key") ||
      message.includes("MP4");

    return res.status(clientError ? 400 : 500).json({
      success: false,
      message,
    });
  }
}

export async function updatePublishedFlow(
  req: AdminRequest,
  res: Response,
) {
  const id = getFlowId(req);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "A valid Flow ID is required.",
    });
  }

  const parsed = updateFlowMetadataSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid Flow update.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const flow = await updateCatalogueFlow(id, parsed.data);

    return res.json({
      success: true,
      message: "Flow details updated.",
      data: { ...flow, videoFileSizeBytes: flow.videoFileSizeBytes?.toString() ?? null },
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Unable to update Flow.";

    return res.status(message === "Flow not found." ? 404 : 500).json({
      success: false,
      message,
    });
  }
}

export async function archivePublishedFlow(
  req: AdminRequest,
  res: Response,
) {
  const id = getFlowId(req);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "A valid Flow ID is required.",
    });
  }

  try {
    const flow = await setCatalogueFlowArchived(id, true);

    return res.json({
      success: true,
      message: "Flow archived.",
      data: { ...flow, videoFileSizeBytes: flow.videoFileSizeBytes?.toString() ?? null },
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Unable to archive Flow.";

    return res.status(message === "Flow not found." ? 404 : 409).json({
      success: false,
      message,
    });
  }
}

export async function restoreArchivedFlow(
  req: AdminRequest,
  res: Response,
) {
  const id = getFlowId(req);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "A valid Flow ID is required.",
    });
  }

  try {
    const flow = await setCatalogueFlowArchived(id, false);

    return res.json({
      success: true,
      message: "Flow restored to Published Flows.",
      data: { ...flow, videoFileSizeBytes: flow.videoFileSizeBytes?.toString() ?? null },
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Unable to restore Flow.";

    return res.status(message === "Flow not found." ? 404 : 409).json({
      success: false,
      message,
    });
  }
}

export async function permanentlyDeleteFlow(
  req: AdminRequest,
  res: Response,
) {
  const id = getFlowId(req);

  if (!id) {
    return res.status(400).json({
      success: false,
      message: "A valid Flow ID is required.",
    });
  }

  try {
    const result = await deleteCatalogueFlow(id);

    return res.json({
      success: true,
      message: "Flow permanently deleted.",
      data: result,
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Unable to delete Flow.";

    return res.status(message === "Flow not found." ? 404 : 409).json({
      success: false,
      message,
    });
  }
}
