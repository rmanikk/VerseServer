import {
  FlowAiJobStatus,
  FlowCategory,
  FlowProductionStatus,
  FlowRequestStatus,
  FlowStatus,
  Prisma,
} from "../../generated/prisma/client.js";

import { prisma } from "../../lib/prisma.js";
import { createFlowVideoDownloadUrl } from "../flow-videos/flow-video-storage.service.js";

interface ReadyForReviewInput {
  category?: FlowCategory;
  page: number;
  limit: number;
}

const readyForReviewWhere = (
  category?: FlowCategory,
): Prisma.FlowRequestWhereInput => ({
  status: FlowRequestStatus.APPROVED,
  productionStatus: FlowProductionStatus.READY_FOR_REVIEW,
  ...(category ? { category } : {}),
  flow: {
    is: {
      videoObjectKey: { not: null },
      videoContentType: "video/mp4",
    },
  },
});

export async function getReadyForReview(input: ReadyForReviewInput) {
  const where = readyForReviewWhere(input.category);

  const [requests, total] = await prisma.$transaction([
    prisma.flowRequest.findMany({
      where,
      include: {
        reviewedByAdmin: {
          select: { id: true, name: true, email: true },
        },
        flow: {
          select: {
            id: true,
            title: true,
            description: true,
            category: true,
            status: true,
            videoObjectKey: true,
            videoContentType: true,
            videoFileSizeBytes: true,
            videoDurationSeconds: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    }),
    prisma.flowRequest.count({ where }),
  ]);

  const items = await Promise.all(
    requests.map(async (request) => {
      if (!request.flow?.videoObjectKey || !request.flow.videoContentType) {
        return request;
      }

      const playbackUrl = await createFlowVideoDownloadUrl({
        objectKey: request.flow.videoObjectKey,
        contentType: request.flow.videoContentType,
      });

      return {
        ...request,
        flow: {
          ...request.flow,
          videoFileSizeBytes:
            request.flow.videoFileSizeBytes?.toString() ?? null,
          playbackUrl,
        },
      };
    }),
  );

  return {
    requests: items,
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.ceil(total / input.limit),
    },
  };
}

async function getReviewedRequest(id: string) {
  return prisma.flowRequest.findUnique({
    where: { id },
    include: {
      reviewedByAdmin: {
        select: { id: true, name: true, email: true },
      },
      flow: {
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          status: true,
          videoObjectKey: true,
          videoContentType: true,
          videoDurationSeconds: true,
          publishedAt: true,
        },
      },
    },
  });
}

type ReviewDecisionResult =
  | { kind: "NOT_FOUND" }
  | { kind: "NOT_READY" }
  | { kind: "CONFLICT" }
  | {
      kind: "UPDATED";
      request: NonNullable<Awaited<ReturnType<typeof getReviewedRequest>>>;
    };

export async function decideFlowReview(
  requestId: string,
  action: "APPROVE" | "REJECT",
): Promise<ReviewDecisionResult> {
  const outcome = await prisma.$transaction(async (tx) => {
    const current = await tx.flowRequest.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        status: true,
        productionStatus: true,
        flow: {
          select: {
            id: true,
            videoObjectKey: true,
            videoContentType: true,
          },
        },
      },
    });

    if (!current) {
      return { kind: "NOT_FOUND" as const };
    }

    if (
      current.status !== FlowRequestStatus.APPROVED ||
      current.productionStatus !== FlowProductionStatus.READY_FOR_REVIEW ||
      !current.flow?.videoObjectKey ||
      current.flow.videoContentType !== "video/mp4"
    ) {
      return { kind: "NOT_READY" as const };
    }

    const latestJob =
      action === "REJECT"
        ? await tx.flowAiJob.findFirst({
            where: { flowRequestId: requestId },
            orderBy: { attempt: "desc" },
            select: {
              id: true,
              attempt: true,
              status: true,
              audioBucketName: true,
              audioObjectKey: true,
              audioFilename: true,
              audioContentType: true,
              audioFileSizeBytes: true,
              options: true,
            },
          })
        : null;

    if (
      action === "REJECT" &&
      (!latestJob || latestJob.status !== FlowAiJobStatus.COMPLETED)
    ) {
      return { kind: "NOT_READY" as const };
    }

    const updated = await tx.flowRequest.updateMany({
      where: {
        id: requestId,
        status: FlowRequestStatus.APPROVED,
        productionStatus: FlowProductionStatus.READY_FOR_REVIEW,
      },
      data:
        action === "APPROVE"
          ? {
              status: FlowRequestStatus.COMPLETED,
              productionStatus: FlowProductionStatus.PUBLISHED,
            }
          : {
              productionStatus: FlowProductionStatus.IN_PRODUCTION,
            },
    });

    if (updated.count === 0) {
      return { kind: "CONFLICT" as const };
    }

    if (action === "APPROVE") {
      await tx.flow.update({
        where: { id: current.flow.id },
        data: {
          status: FlowStatus.PUBLISHED,
          publishedAt: new Date(),
        },
      });
    } else if (latestJob) {
      const nextAttempt = latestJob.attempt + 1;

      await tx.flowAiJob.create({
        data: {
          flowRequestId: requestId,
          parentJobId: latestJob.id,
          attempt: nextAttempt,
          idempotencyKey: `flow:${requestId}:attempt:${nextAttempt}`,
          status: FlowAiJobStatus.PENDING,
          stage: "pending",
          progress: 0,
          audioBucketName: latestJob.audioBucketName,
          audioObjectKey: latestJob.audioObjectKey,
          audioFilename: latestJob.audioFilename,
          audioContentType: latestJob.audioContentType,
          audioFileSizeBytes: latestJob.audioFileSizeBytes,
          options: latestJob.options as Prisma.InputJsonValue,
        },
      });
    }

    return { kind: "UPDATED" as const };
  });

  if (outcome.kind !== "UPDATED") {
    return outcome;
  }

  const request = await getReviewedRequest(requestId);

  if (!request) {
    return { kind: "NOT_FOUND" };
  }

  return { kind: "UPDATED", request };
}
