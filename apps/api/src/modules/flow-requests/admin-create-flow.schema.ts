import { z } from "zod";

const youtubeUrlSchema = z
  .string()
  .trim()
  .url()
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

export const adminCreateFlowRequestSchema = z.object({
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
