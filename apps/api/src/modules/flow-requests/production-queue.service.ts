import {
  FlowProductionStatus,
  FlowRequestStatus,
  Prisma,
} from "../../generated/prisma/client.js";

import { prisma } from "../../lib/prisma.js";

interface QueueListInput {
  productionStatus?: FlowProductionStatus;
  page: number;
  limit: number;
}

const ACTIVE_QUEUE_STATUSES: FlowProductionStatus[] = [
  FlowProductionStatus.QUEUED,
  FlowProductionStatus.IN_PRODUCTION,
  FlowProductionStatus.FAILED,
];

const ALLOWED_TRANSITIONS: Record<
  FlowProductionStatus,
  FlowProductionStatus[]
> = {
  WAITING_FOR_SONG: [],
  QUEUED: [FlowProductionStatus.IN_PRODUCTION],
  IN_PRODUCTION: [
    FlowProductionStatus.READY_FOR_REVIEW,
    FlowProductionStatus.FAILED,
  ],
  READY_FOR_REVIEW: [
    FlowProductionStatus.IN_PRODUCTION,
    FlowProductionStatus.FAILED,
  ],
  FAILED: [FlowProductionStatus.QUEUED],
  PUBLISHED: [],
};

export async function getProductionQueue(input: QueueListInput) {
  const where: Prisma.FlowRequestWhereInput = {
    status: FlowRequestStatus.APPROVED,
    productionStatus: input.productionStatus
      ? input.productionStatus
      : { in: ACTIVE_QUEUE_STATUSES },
  };

  const countWhere: Prisma.FlowRequestWhereInput = {
    status: FlowRequestStatus.APPROVED,
    productionStatus: { in: ACTIVE_QUEUE_STATUSES },
  };

  const [requests, total, groupedCounts] = await prisma.$transaction([
    prisma.flowRequest.findMany({
      where,
      include: {
        reviewedByAdmin: {
          select: { id: true, name: true, email: true },
        },
        flow: {
          select: { id: true, title: true, status: true },
        },
        song: {
          select: {
            id: true,
            title: true,
            durationSeconds: true,
            artists: {
              orderBy: { position: "asc" },
              select: { artist: { select: { name: true } } },
            },
          },
        },
      },
      orderBy: [
        { createdAt: "asc" },
        { id: "asc" },
      ],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    }),
    prisma.flowRequest.count({ where }),
    prisma.flowRequest.groupBy({
      by: ["productionStatus"],
      where: countWhere,
      _count: { _all: true },
    }),
  ]);

  const counts = {
    QUEUED: 0,
    IN_PRODUCTION: 0,
    FAILED: 0,
  };

  for (const group of groupedCounts) {
    switch (group.productionStatus) {
      case FlowProductionStatus.QUEUED:
        counts.QUEUED = group._count._all;
        break;
      case FlowProductionStatus.IN_PRODUCTION:
        counts.IN_PRODUCTION = group._count._all;
        break;
      case FlowProductionStatus.FAILED:
        counts.FAILED = group._count._all;
        break;
    }
  }

  return {
    requests,
    counts,
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.ceil(total / input.limit),
    },
  };
}

type TransitionResult =
  | { kind: "NOT_FOUND" }
  | {
      kind: "INVALID_TRANSITION";
      currentStatus: FlowProductionStatus | null;
      requestedStatus: FlowProductionStatus;
    }
  | { kind: "CONFLICT" }
  | {
      kind: "UPDATED";
      request: NonNullable<
        Awaited<ReturnType<typeof getRequestWithRelations>>
      >;
    };

async function getRequestWithRelations(id: string) {
  return prisma.flowRequest.findUnique({
    where: { id },
    include: {
      reviewedByAdmin: {
        select: { id: true, name: true, email: true },
      },
      flow: {
        select: { id: true, title: true, status: true },
      },
      song: {
        select: {
          id: true,
          title: true,
          durationSeconds: true,
          artists: {
            orderBy: { position: "asc" },
            select: { artist: { select: { name: true } } },
          },
        },
      },
    },
  });
}

export async function updateProductionStatus(
  requestId: string,
  nextStatus: FlowProductionStatus,
): Promise<TransitionResult> {
  const outcome = await prisma.$transaction(async (tx) => {
    const current = await tx.flowRequest.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        status: true,
        productionStatus: true,
        requestedTitle: true,
        songId: true,
        category: true,
        startSeconds: true,
        endSeconds: true,
      },
    });

    if (!current) {
      return { kind: "NOT_FOUND" as const };
    }

    if (
      current.status !== FlowRequestStatus.APPROVED ||
      !current.productionStatus ||
      !ALLOWED_TRANSITIONS[current.productionStatus].includes(nextStatus)
    ) {
      return {
        kind: "INVALID_TRANSITION" as const,
        currentStatus: current.productionStatus,
        requestedStatus: nextStatus,
      };
    }

    const updated = await tx.flowRequest.updateMany({
      where: {
        id: requestId,
        status: FlowRequestStatus.APPROVED,
        productionStatus: current.productionStatus,
      },
      data: {
        productionStatus: nextStatus,
      },
    });

    if (updated.count === 0) {
      return { kind: "CONFLICT" as const };
    }

    // Create the linked Flow record when production is first authorized.
    if (
      current.productionStatus === FlowProductionStatus.QUEUED &&
      nextStatus === FlowProductionStatus.IN_PRODUCTION
    ) {
      const existingFlow = await tx.flow.findUnique({
        where: { flowRequestId: requestId },
        select: { id: true },
      });

      if (!existingFlow) {
        await tx.flow.create({
          data: {
            title: current.requestedTitle,
            category: current.category,
            songId: current.songId,
            flowRequestId: requestId,
            startSeconds: current.startSeconds,
            endSeconds: current.endSeconds,
            // Flow status remains DRAFT until admin approval.
          },
        });
      }
    }

    return { kind: "UPDATED" as const };
  });

  if (outcome.kind !== "UPDATED") {
    return outcome;
  }

  const request = await getRequestWithRelations(requestId);

  if (!request) {
    return { kind: "NOT_FOUND" };
  }

  return {
    kind: "UPDATED",
    request,
  };
}
