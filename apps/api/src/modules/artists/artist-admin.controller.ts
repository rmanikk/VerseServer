import type { Request, Response } from "express";

import {
  createArtistSchema,
  updateArtistSchema,
  updateArtistStatusSchema,
  createArtistPhotoUploadSchema,
  confirmArtistPhotoUploadSchema,
} from "./artist-admin.schema.js";

import {
  listAdminArtists,
  getAdminArtistById,
  createAdminArtist,
  updateAdminArtist,
  updateAdminArtistStatus,
  deleteAdminArtist,
  createAdminArtistPhotoUpload,
  confirmAdminArtistPhotoUpload,
  getAdminArtistPhotoPreview,
} from "./artist-admin.service.js";

function sendError(res: Response, error: unknown) {
  const message =
    error instanceof Error ? error.message : "An unexpected error occurred.";

  const status = message.toLowerCase().includes("not found") ? 404 : 400;

  return res.status(status).json({
    success: false,
    message,
  });
}

export async function listArtistsAdmin(_req: Request, res: Response) {
  try {
    const artists = await listAdminArtists();

    return res.status(200).json({
      success: true,
      data: artists,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function getArtistAdmin(req: Request, res: Response) {
  try {
    const artist = await getAdminArtistById(req.params.artistId as string);

    return res.status(200).json({
      success: true,
      data: artist,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function createArtistAdmin(req: Request, res: Response) {
  const parsed = createArtistSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid artist information.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const artist = await createAdminArtist(parsed.data);

    return res.status(201).json({
      success: true,
      message: "Artist created successfully.",
      data: artist,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function updateArtistAdmin(req: Request, res: Response) {
  const parsed = updateArtistSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid artist information.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const artist = await updateAdminArtist(
      req.params.artistId as string,
      parsed.data,
    );

    return res.status(200).json({
      success: true,
      message: "Artist updated successfully.",
      data: artist,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function updateArtistStatusAdmin(
  req: Request,
  res: Response,
) {
  const parsed = updateArtistStatusSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid artist status.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const artist = await updateAdminArtistStatus(
      req.params.artistId as string,
      parsed.data.status,
    );

    return res.status(200).json({
      success: true,
      message: "Artist status updated successfully.",
      data: artist,
    });
  } catch (error) {
    return sendError(res, error);
  }
}


export async function deleteArtistAdmin(req: Request, res: Response) {
  try {
    const result = await deleteAdminArtist(req.params.artistId as string);

    const message = result.storageCleanupFailed > 0
      ? `Artist "${result.name}" was deleted, but ${result.storageCleanupFailed} image file(s) could not be removed from storage.`
      : `Artist "${result.name}" was permanently deleted.`;

    return res.status(200).json({
      success: true,
      message,
      data: result,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function createArtistPhotoUploadAdmin(
  req: Request,
  res: Response,
) {
  const parsed = createArtistPhotoUploadSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid photo upload information.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const upload = await createAdminArtistPhotoUpload(parsed.data);

    return res.status(200).json({
      success: true,
      data: upload,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function confirmArtistPhotoUploadAdmin(
  req: Request,
  res: Response,
) {
  const parsed = confirmArtistPhotoUploadSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid photo confirmation information.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const result = await confirmAdminArtistPhotoUpload(parsed.data);

    return res.status(200).json({
      success: true,
      message: "Artist photo uploaded and verified successfully.",
      data: result,
    });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function getArtistPhotoPreviewAdmin(
  req: Request,
  res: Response,
) {
  try {
    const preview = await getAdminArtistPhotoPreview(
      req.params.artistId as string,
    );

    return res.status(200).json({
      success: true,
      data: preview,
    });
  } catch (error) {
    return sendError(res, error);
  }
}
