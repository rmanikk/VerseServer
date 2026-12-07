import { z } from "zod";

export const adminCreateFlowFromSongSchema = z.object({
  songId: z.string().trim().min(1).max(128),
  category: z.enum(["GLOBAL", "NEPALI", "HINDI"]),
}).strict();
