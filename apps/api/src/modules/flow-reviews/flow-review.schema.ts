import { z } from "zod";
import { FlowCategory } from "../../generated/prisma/client.js";

export const readyForReviewSchema = z.object({
  category: z.enum(FlowCategory).optional(),
  stage: z.enum(["pending", "approved"]).default("pending"),
  search: z.string().trim().max(160).optional(),
  sort: z.enum(["newest", "oldest"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const jobId = z.string().trim().min(1).max(128);
export const flowReviewDecisionSchema = z.discriminatedUnion("action", [
  z.object({ jobId, action: z.literal("APPROVE") }).strict(),
  z.object({
    jobId,
    action: z.literal("REJECT"),
    reason: z.string().trim().min(1, "Enter a rejection reason.").max(2000),
  }).strict(),
]);

export const publishFlowSchema = z.object({
  jobId,
  title: z.string().trim().min(1, "Enter a video title.").max(160),
  description: z.string().trim().max(5000).nullish(),
}).strict();

export type ReviewInput = z.infer<typeof readyForReviewSchema>;
export type ReviewCommand = z.infer<typeof flowReviewDecisionSchema>
  | (z.infer<typeof publishFlowSchema> & { action: "PUBLISH" });
