import { z } from "zod";

const photoTypes = ["image/jpeg", "image/png", "image/webp"] as const;

export const createArtistSchema = z.object({
  name: z.string().trim().min(1).max(160),
  bio: z.string().trim().max(3000).nullable().optional(),
  avatarImageKey: z.string().trim().min(1).max(500).nullable().optional(),
}).strict();

export const updateArtistSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  bio: z.string().trim().max(3000).nullable().optional(),
  avatarImageKey: z.string().trim().min(1).max(500).nullable().optional(),
}).strict().refine(
  (data) => Object.keys(data).length > 0,
  "At least one field must be supplied.",
);

export const updateArtistStatusSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED", "INACTIVE"]),
}).strict();

export const createArtistPhotoUploadSchema = z.object({
  contentType: z.enum(photoTypes),
  fileSizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
}).strict();

export const confirmArtistPhotoUploadSchema = z.object({
  objectKey: z.string().trim().min(1).max(500),
  contentType: z.enum(photoTypes),
  fileSizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
}).strict();
