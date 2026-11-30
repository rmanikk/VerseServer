import { z } from "zod";
import {
  FlowRequestStatus,
} from "../../generated/prisma/client.js";

const youtubeUrlSchema = z
  .string()
  .trim()
  .url("Please provide a valid YouTube URL.")
  .max(2048)
  .refine((value) => {
    try {
      const hostname = new URL(value).hostname.toLowerCase();
      return [
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "music.youtube.com",
        "youtu.be",
        "www.youtu.be",
      ].includes(hostname);
    } catch {
      return false;
    }
  }, "Please provide a valid YouTube link.");

const timestampSchema = z.number().int().min(0).max(86400);

export const createFlowRequestSchema = z.object({
  requesterUserId: z.string().trim().min(1).max(191),

  title: z.string().trim().min(1).max(160),

  artist: z.string().trim().max(120).optional(),

  youtubeUrl: youtubeUrlSchema,

  startSeconds: timestampSchema.optional(),
  endSeconds: timestampSchema.optional(),

  category: z.enum(["GLOBAL", "NEPALI", "HINDI"]),

  message: z.string().trim().max(500).optional(),
}).strict().refine(
  (data) =>
    (data.startSeconds === undefined && data.endSeconds === undefined) ||
    (data.startSeconds !== undefined &&
      data.endSeconds !== undefined &&
      data.endSeconds > data.startSeconds),
  {
    message: "Both timestamps are required and endSeconds must be greater than startSeconds.",
    path: ["endSeconds"],
  }
);

export const listFlowRequestsSchema = z.object({
  status: z.nativeEnum(FlowRequestStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const userFlowRequestsSchema = z.object({
  requesterUserId: z.string().trim().min(1).max(191),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const reviewFlowRequestSchema = z.object({
  action: z.enum(["APPROVED", "REJECTED"]),
  adminNotes: z.string().trim().max(2000).optional(),
  responseMessage: z.string().trim().max(1000).optional(),
}).strict();
