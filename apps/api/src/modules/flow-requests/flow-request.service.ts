import {
  FlowCategory,
  FlowRequestStatus,
  FlowProductionStatus,
  Prisma,
} from "../../generated/prisma/client.js";

import { prisma } from "../../lib/prisma.js";

interface CreateInput {
  requesterUserId: string;
  title: string;
  artist?: string;
  youtubeUrl: string;
  startSeconds?: number;
  endSeconds?: number;
  category: "GLOBAL" | "NEPALI" | "HINDI";
  message?: string;
}

export async function createFlowRequest(input: CreateInput) {
  return prisma.flowRequest.create({
    data: {
      requesterUserId: input.requesterUserId,
      requestedTitle: input.title,
      requestedArtist: input.artist || null,
      youtubeUrl: input.youtubeUrl,
      startSeconds: input.startSeconds ?? null,
      endSeconds: input.endSeconds ?? null,
      category: input.category as FlowCategory,
      message: input.message || null,
    },
  });
}

interface ListInput {
  status?: FlowRequestStatus;
  page: number;
  limit: number;
}

export async function getFlowRequests(input: ListInput) {
  const where: Prisma.FlowRequestWhereInput = input.status
    ? { status: input.status }
    : {};

  const [requests, total] = await prisma.$transaction([
    prisma.flowRequest.findMany({
      where,
      include: {
        reviewedByAdmin: {
          select: { id: true, name: true, email: true },
        },
        flow: {
          select: { id: true, title: true, status: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    }),
    prisma.flowRequest.count({ where }),
  ]);

  return {
    requests,
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.ceil(total / input.limit),
    },
  };
}

export async function getFlowRequestById(id: string) {
  return prisma.flowRequest.findUnique({
    where: { id },
    include: {
      reviewedByAdmin: {
        select: { id: true, name: true, email: true },
      },
      flow: {
        select: { id: true, title: true, status: true },
      },
    },
  });
}

export async function getUserFlowRequests(
  requesterUserId: string,
  page: number,
  limit: number
) {
  const where: Prisma.FlowRequestWhereInput = { requesterUserId };

  const [requests, total] = await prisma.$transaction([
    prisma.flowRequest.findMany({
      where,
      select: {
        id: true,
        requestedTitle: true,
        requestedArtist: true,
        youtubeUrl: true,
        startSeconds: true,
        endSeconds: true,
        category: true,
        message: true,
        status: true,
        productionStatus: true,
        responseMessage: true,
        createdAt: true,
        updatedAt: true,
        flow: {
          select: { id: true, title: true, status: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.flowRequest.count({ where }),
  ]);

  return {
    requests,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

interface ReviewInput {
  requestId: string;
  adminId: string;
  action: "APPROVED" | "REJECTED";
  adminNotes?: string;
  responseMessage?: string;
}

export async function reviewFlowRequest(input: ReviewInput) {
  const result = await prisma.flowRequest.updateMany({
    where: {
      id: input.requestId,
      status: FlowRequestStatus.PENDING,
    },
    data: {
      status:
        input.action === "APPROVED"
          ? FlowRequestStatus.APPROVED
          : FlowRequestStatus.REJECTED,

      productionStatus:
        input.action === "APPROVED"
          ? FlowProductionStatus.QUEUED
          : null,

      adminNotes: input.adminNotes || null,
      responseMessage: input.responseMessage || null,
      reviewedByAdminId: input.adminId,
      reviewedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return null;
  }

  return getFlowRequestById(input.requestId);
}

/**
 * Admin-created Flow requests bypass user request review,
 * but remain QUEUED until separately authorized for production.
 */
export async function createAdminFlowRequest(input: {
  adminId: string;
  title: string;
  artist?: string;
  youtubeUrl: string;
  startSeconds?: number;
  endSeconds?: number;
  category: "GLOBAL" | "NEPALI" | "HINDI";
  message?: string;
}) {
  return prisma.flowRequest.create({
    data: {
      requesterUserId: null,
      source: "ADMIN",
      requestedTitle: input.title,
      requestedArtist: input.artist || null,
      youtubeUrl: input.youtubeUrl,
      startSeconds: input.startSeconds ?? null,
      endSeconds: input.endSeconds ?? null,
      category: input.category as FlowCategory,
      message: input.message || null,
      status: FlowRequestStatus.APPROVED,
      productionStatus: FlowProductionStatus.QUEUED,
      reviewedByAdminId: input.adminId,
      reviewedAt: new Date(),
    },
  });
}
