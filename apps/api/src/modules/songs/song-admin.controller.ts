
import type { Request, Response, NextFunction } from "express";
import { z } from "zod";

import {
  createAdminSongSchema,
  createAdminSongUploadSchema,
  createAdminSongCoverUploadSchema,
  confirmAdminSongCoverUploadSchema,
  bulkPublishAdminSongsSchema,
  updateAdminSongSchema,
  adminSongIdSchema,
} from "./song-admin.schema.js";

import {
  listAdminSongs,
  getAdminSongMetadataOptions,
  createAdminSong,
  createAdminSongAudioUpload,
  createAdminSongCoverUpload,
  confirmAdminSongCoverUpload,
  removeAdminSongCover,
  confirmAdminSongAudioUpload,
  confirmAdminSongAudioUploadAsDraft,
  bulkPublishAdminSongs,
  updateAdminSong,
  SongActionError,
  archiveAdminSong,
  restoreAdminSong,
  permanentlyDeleteAdminSong,
} from "./song-admin.service.js";

const listAdminSongsQuerySchema = z
  .object({
    search: z.string().trim().max(160).optional(),
    status: z
      .enum([
        "DRAFT",
        "PENDING_REVIEW",
        "APPROVED",
        "REJECTED",
        "ARCHIVED",
      ])
      .optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

const audioAssetIdSchema = z
  .object({
    audioAssetId: z.string().trim().min(1).max(128),
  })
  .strict();

export async function listAdminSongsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = listAdminSongsQuerySchema.parse(req.query);
    const result = await listAdminSongs(query);

    return res.status(200).json({
      success: true,
      message: "Admin songs retrieved successfully.",
      data: result.songs,
      pagination: result.pagination,
      counts: result.counts,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getAdminSongMetadataOptionsController(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const result = await getAdminSongMetadataOptions();

    return res.status(200).json({
      success: true,
      message: "Song metadata options retrieved successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function createAdminSongController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createAdminSongSchema.parse(req.body);
    const song = await createAdminSong(input);

    return res.status(201).json({
      success: true,
      message: "Song draft created successfully.",
      data: song,
    });
  } catch (error) {
    return next(error);
  }
}

export async function createAdminSongAudioUploadController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createAdminSongUploadSchema.parse(req.body);
    const result = await createAdminSongAudioUpload(input);

    return res.status(201).json({
      success: true,
      message: "Audio upload URL created successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function createAdminSongCoverUploadController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createAdminSongCoverUploadSchema.parse(req.body);
    const result = await createAdminSongCoverUpload(input);

    return res.status(201).json({
      success: true,
      message: "Song cover upload URL created successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function confirmAdminSongCoverUploadController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = confirmAdminSongCoverUploadSchema.parse(req.body);
    const result = await confirmAdminSongCoverUpload(input);

    return res.status(200).json({
      success: true,
      message: "Song cover uploaded successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function removeAdminSongCoverController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const params = adminSongIdSchema.parse({
      songId: req.params.songId,
    });
    const result = await removeAdminSongCover(params.songId);

    return res.status(200).json({
      success: true,
      message: "Song cover removed successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function confirmAdminSongAudioUploadController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const params = audioAssetIdSchema.parse(req.params);
    const result = await confirmAdminSongAudioUpload(
      params.audioAssetId,
    );

    return res.status(200).json({
      success: true,
      message: "Audio upload confirmed and song published successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}


export async function confirmAdminSongAudioUploadAsDraftController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const params = audioAssetIdSchema.parse(req.params);
    const result = await confirmAdminSongAudioUploadAsDraft(
      params.audioAssetId,
    );

    return res.status(200).json({
      success: true,
      message: "Bulk audio upload verified. Song remains a draft.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function bulkPublishAdminSongsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = bulkPublishAdminSongsSchema.parse(req.body);
    const result = await bulkPublishAdminSongs(input.songIds);

    return res.status(200).json({
      success: true,
      message: `${result.publishedCount} song(s) published successfully.`,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateAdminSongController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const params = adminSongIdSchema.parse({
      songId: req.params.songId,
    });

    const input = updateAdminSongSchema.parse(req.body);
    const song = await updateAdminSong(params.songId, input);

    return res.status(200).json({
      success: true,
      message: "Song updated successfully.",
      data: song,
    });
  } catch (error) {
    return next(error);
  }
}

function songActionFailure(res: Response, error: unknown, action: string) {
  if (error instanceof SongActionError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  if (error instanceof z.ZodError) {
    return res.status(400).json({ success: false, message: "Invalid song ID." });
  }
  console.error("Song action failed", action, error);
  return res.status(500).json({ success: false, message: `Could not ${action} this song.` });
}

export async function archiveAdminSongController(
  req: Request,
  res: Response,
) {
  try {
    const params = adminSongIdSchema.parse({
      songId: req.params.songId,
    });

    const song = await archiveAdminSong(params.songId);

    return res.status(200).json({
      success: true,
      message: "Song archived successfully.",
      data: song,
    });
  } catch (error) {
    return songActionFailure(res, error, "archive");
  }
}

export async function restoreAdminSongController(
  req: Request,
  res: Response,
) {
  try {
    const params = adminSongIdSchema.parse({
      songId: req.params.songId,
    });

    const song = await restoreAdminSong(params.songId);

    return res.status(200).json({
      success: true,
      message: "Song restored and published successfully.",
      data: song,
    });
  } catch (error) {
    return songActionFailure(res, error, "restore");
  }
}

export async function permanentlyDeleteAdminSongController(
  req: Request,
  res: Response,
) {
  try {
    const params = adminSongIdSchema.parse({
      songId: req.params.songId,
    });

    const result = await permanentlyDeleteAdminSong(params.songId);

    return res.status(200).json({
      success: true,
      message: "Song permanently deleted.",
      data: result,
    });
  } catch (error) {
    return songActionFailure(res, error, "permanently delete");
  }
}
