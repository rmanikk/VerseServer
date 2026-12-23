import { z } from "zod";

import { FlowCategory } from "../../generated/prisma/client.js";

export const flowCatalogueListSchema = z.object({
  category: z.enum(FlowCategory).optional(),
  search: z.string().trim().max(160).optional(),
  sort: z.enum(["newest", "oldest", "views", "likes", "comments"]).default("newest"),
  status: z.enum(["PUBLISHED", "ARCHIVED"]).default("PUBLISHED"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const flowVideoUploadUrlSchema = z.object({
  contentType: z.literal("video/mp4"),
  fileSizeBytes: z.number().int().positive().max(100 * 1024 * 1024),
}).strict();

export const createAdminChoiceFlowSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(5000).nullable().optional(),
  objectKey: z.string().trim().min(1).max(500),
  contentType: z.literal("video/mp4"),
  fileSizeBytes: z.number().int().positive().max(100 * 1024 * 1024),
  durationSeconds: z.number().int().positive().max(3600).nullable().optional(),
}).strict();

export const updateFlowMetadataSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "Provide a title or description to update.",
});
