import { z } from "zod";

export const readyForReviewSchema = z.object({
  category: z.enum(["GLOBAL", "NEPALI", "HINDI", "ADMIN_CHOICE"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const flowReviewDecisionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
}).strict();
