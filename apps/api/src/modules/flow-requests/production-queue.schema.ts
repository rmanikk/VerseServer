import { z } from "zod";
import { FlowProductionStatus } from "../../generated/prisma/client.js";

export const productionQueueSchema = z.object({
  productionStatus: z.enum([
    "QUEUED",
    "IN_PRODUCTION",
    "FAILED",
  ]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const updateProductionStatusSchema = z.object({
  productionStatus: z.enum([
    "QUEUED",
    "IN_PRODUCTION",
    "READY_FOR_REVIEW",
    "FAILED",
  ]),
}).strict();
