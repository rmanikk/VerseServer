import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { deleteFlowVideoObject } from "../flow-videos/flow-video-storage.service.js";

// Serialize attaching a manual upload with retirement of its immutable key.
export async function lockVideo(tx: Prisma.TransactionClient, key: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

export async function deleteCatalogueFlow(id: string) {
  const cleanup = await prisma.$transaction(async tx => {
    const flow = await tx.flow.findUnique({ where: { id } });
    if (!flow) throw new Error("Flow not found.");
    if (flow.status === "DRAFT") throw new Error("Only catalogue Flows can be deleted.");
    const { flowRequestId, videoObjectKey } = flow;
    if (flowRequestId) {
      // Same lock order as review and worker completion. Keep all attempts.
      await tx.flowAiJob.updateMany({
        where: { flowRequestId, status: { in: ["PENDING","SUBMITTING","PROCESSING","DOWNLOADING"] } },
        data: { status: "CANCELLED", workerId: null, leaseExpiresAt: null, nextRetryAt: null },
      });
      await tx.flowRequest.update({
        where: { id: flowRequestId, status: "COMPLETED" },
        data: { productionStatus: null },
      });
    }
    if (videoObjectKey) await lockVideo(tx, videoObjectKey);
    await tx.flow.delete({ where: { id, status: flow.status, videoObjectKey, AND: { flowRequestId } } });
    if (!videoObjectKey) return "none";
    // Generated jobs retain their own media for production/review history.
    if (await referenced(tx, videoObjectKey)) return "retained";
    await tx.flowVideoCleanup.create({ data: { objectKey: videoObjectKey } });
    return "queued";
  });
  if (cleanup === "queued") void runCleanup().catch(logFailure);
  return { id, cleanup };
}

async function referenced(db: Prisma.TransactionClient, videoObjectKey: string) {
  const query = { where: { videoObjectKey }, select: { id: true } };
  return await db.flow.findFirst(query) || await db.flowAiJob.findFirst(query);
}

function logFailure() {
  console.error("Flow video cleanup failed. Pending items will be retried.");
}

export async function runCleanup() {
  const due = { deletedAt: null, nextAttemptAt: { lte: new Date() } };
  const batch = await prisma.flowVideoCleanup.findMany({
    where: due, take: 10, orderBy: { nextAttemptAt: "asc" },
  });
  for (const { objectKey, attempts } of batch) {
    const claim = await prisma.flowVideoCleanup.updateMany({
      where: { ...due, objectKey, attempts },
      data: { attempts: { increment: 1 },
        nextAttemptAt: new Date(Date.now() + 60000 * Math.min(60, 2 ** attempts)) },
    });
    if (!claim.count) continue;
    try {
      if (await referenced(prisma, objectKey)) continue;
      await deleteFlowVideoObject(objectKey);
      await prisma.flowVideoCleanup.update({ where: { objectKey }, data: { deletedAt: new Date() } });
    } catch {
      logFailure();
    }
  }
}

export function startCleanup() {
  const timer = setInterval(() => void runCleanup().catch(logFailure), 60000);
  timer.unref();
  return () => clearInterval(timer);
}
