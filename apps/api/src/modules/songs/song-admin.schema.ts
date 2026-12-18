import { z } from "zod";

const artistCreditSchema = z
  .object({
    artistId: z.string().trim().min(1).max(128),
    role: z.enum(["PRIMARY", "FEATURED", "REMIXER", "PRODUCER"]).default("PRIMARY"),
    position: z.number().int().min(0).max(100).default(0),
  })
  .strict();

export const createAdminSongSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().max(3000).optional(),
    lyrics: z.string().trim().min(1).max(20000),
    romanizedLyrics: z.preprocess(
      (value) =>
        typeof value === "string" && value.trim() === ""
          ? undefined
          : value,
      z.string().trim().max(30000).optional(),
    ),
    durationSeconds: z.number().int().positive().max(86400).optional(),
    releaseDate: z.string().datetime({ offset: true }).optional(),
    language: z.string().trim().min(2).max(35).optional(),
    isExplicit: z.boolean().default(false),
    artistCredits: z.array(artistCreditSchema).min(1).max(20),
    genreIds: z.array(z.string().trim().min(1).max(128)).max(30).default([]),
    moodIds: z.array(z.string().trim().min(1).max(128)).max(30).default([]),
  })
  .strict()
  .superRefine((data, ctx) => {
    const artistIds = data.artistCredits.map((credit) => credit.artistId);

    if (new Set(artistIds).size !== artistIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["artistCredits"],
        message: "An artist can only be credited once per song.",
      });
    }

    if (!data.artistCredits.some((credit) => credit.role === "PRIMARY")) {
      ctx.addIssue({
        code: "custom",
        path: ["artistCredits"],
        message: "At least one primary artist is required.",
      });
    }

    if (new Set(data.genreIds).size !== data.genreIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["genreIds"],
        message: "Duplicate genres are not allowed.",
      });
    }

    if (new Set(data.moodIds).size !== data.moodIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["moodIds"],
        message: "Duplicate moods are not allowed.",
      });
    }
  });

export const createAdminSongUploadSchema = z
  .object({
    songId: z.string().trim().min(1).max(128),
    originalFilename: z.string().trim().min(1).max(255),
    contentType: z.literal("audio/mpeg"),
    fileSizeBytes: z.number().int().positive().max(
      100 * 1024 * 1024,
      "Audio file cannot exceed 100 MB.",
    ),
  })
  .strict();

export const createAdminSongCoverUploadSchema = z
  .object({
    songId: z.string().trim().min(1).max(128),
    contentType: z.literal("image/webp"),
    fileSizeBytes: z.number().int().positive().max(
      2 * 1024 * 1024,
      "Cover image cannot exceed 2 MB.",
    ),
  })
  .strict();

export const confirmAdminSongCoverUploadSchema = z
  .object({
    songId: z.string().trim().min(1).max(128),
    objectKey: z.string().trim().min(1).max(500),
    fileSizeBytes: z.number().int().positive().max(2 * 1024 * 1024),
  })
  .strict();

export const bulkPublishAdminSongsSchema = z
  .object({
    songIds: z.array(z.string().trim().min(1).max(128)).min(1).max(100),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (new Set(data.songIds).size !== data.songIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["songIds"],
        message: "Duplicate song IDs are not allowed.",
      });
    }
  });

export type BulkPublishAdminSongsInput = z.infer<
  typeof bulkPublishAdminSongsSchema
>;

export const adminSongIdSchema = z
  .object({
    songId: z.string().trim().min(1).max(128),
  })
  .strict();

export const updateAdminSongSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(3000).nullable().optional(),
    lyrics: z.string().trim().min(1).max(20000).optional(),
    romanizedLyrics: z.preprocess(
      (value) =>
        typeof value === "string" && value.trim() === ""
          ? undefined
          : value,
      z.string().trim().max(30000).optional(),
    ),
    durationSeconds: z.number().int().positive().max(86400).nullable().optional(),
    releaseDate: z.string().datetime({ offset: true }).nullable().optional(),
    language: z.string().trim().min(2).max(35).nullable().optional(),
    isExplicit: z.boolean().optional(),
    artistCredits: z.array(artistCreditSchema).min(1).max(20).optional(),
    genreIds: z.array(z.string().trim().min(1).max(128)).max(30).optional(),
    moodIds: z.array(z.string().trim().min(1).max(128)).max(30).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided.",
  });

export type CreateAdminSongInput = z.infer<typeof createAdminSongSchema>;
export type CreateAdminSongUploadInput = z.infer<
  typeof createAdminSongUploadSchema
>;
export type UpdateAdminSongInput = z.infer<typeof updateAdminSongSchema>;

export type CreateAdminSongCoverUploadInput = z.infer<
  typeof createAdminSongCoverUploadSchema
>;
export type ConfirmAdminSongCoverUploadInput = z.infer<
  typeof confirmAdminSongCoverUploadSchema
>;
