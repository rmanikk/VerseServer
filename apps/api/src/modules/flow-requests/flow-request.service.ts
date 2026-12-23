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
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.flowRequest.count({ where }),
  ]);

  return {
    requests: requests.map(request => ({
      ...request,
      flow: request.status === "COMPLETED" && request.productionStatus === "PUBLISHED"
        && request.flow?.status === "PUBLISHED" ? request.flow : null,
    })),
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
          ? FlowProductionStatus.WAITING_FOR_SONG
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

export async function listAvailableSongsForFlow(search?: string) {
  return prisma.song.findMany({
    where: {
      status: "APPROVED",
      audioAssets: {
        some: {
          status: "READY",
          isDefault: true,
        },
      },
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" } },
              {
                artists: {
                  some: {
                    artist: {
                      name: { contains: search, mode: "insensitive" },
                    },
                  },
                },
              },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      title: true,
      durationSeconds: true,
      artists: {
        orderBy: { position: "asc" },
        select: { artist: { select: { name: true } } },
      },
    },
    orderBy: { title: "asc" },
    take: 50,
  });
}

export async function createAdminFlowRequestFromSong(input: {
  adminId: string;
  songId: string;
  category: "GLOBAL" | "NEPALI" | "HINDI";
}) {
  return prisma.$transaction(async (tx) => {
    const song = await tx.song.findFirst({
      where: {
        id: input.songId,
        status: "APPROVED",
        audioAssets: {
          some: {
            status: "READY",
            isDefault: true,
          },
        },
      },
      select: {
        id: true,
        title: true,
        artists: {
          orderBy: { position: "asc" },
          select: { artist: { select: { name: true } } },
        },
      },
    });

    if (!song) {
      throw new Error(
        "This song is not eligible. Select an approved song with a default ready audio file.",
      );
    }

    const artistNames = song.artists.map((credit) => credit.artist.name);

    return tx.flowRequest.create({
      data: {
        requesterUserId: null,
        source: "ADMIN",
        requestedTitle: song.title,
        requestedArtist: artistNames.join(", ") || null,
        youtubeUrl: null,
        songId: song.id,
        category: input.category as FlowCategory,
        status: FlowRequestStatus.APPROVED,
        productionStatus: FlowProductionStatus.QUEUED,
        reviewedByAdminId: input.adminId,
        reviewedAt: new Date(),
      },
      include: {
        song: {
          select: {
            id: true,
            title: true,
            durationSeconds: true,
          },
        },
      },
    });
  });
}


/**
 * Attach an approved catalogue song to an approved user Flow request.
 * The Song and AudioAsset records are only referenced, never modified.
 */
export async function attachSongToApprovedFlowRequest(input: {
  requestId: string;
  songId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.flowRequest.findFirst({
      where: {
        id: input.requestId,
        source: "USER",
        status: FlowRequestStatus.APPROVED,
        productionStatus: FlowProductionStatus.WAITING_FOR_SONG,
        songId: null,
      },
      select: { id: true },
    });

    if (!request) {
      throw new Error(
        "Request is not waiting for a song or has already been fulfilled.",
      );
    }

    const song = await tx.song.findFirst({
      where: {
        id: input.songId,
        status: "APPROVED",
        audioAssets: {
          some: {
            status: "READY",
            isDefault: true,
          },
        },
      },
      select: {
        id: true,
        title: true,
        artists: {
          orderBy: { position: "asc" },
          select: { artist: { select: { name: true } } },
        },
      },
    });

    if (!song) {
      throw new Error(
        "This song is not eligible. It must be approved and have a default ready audio file.",
      );
    }

    const artistNames = song.artists.map((credit) => credit.artist.name);

    const updated = await tx.flowRequest.updateMany({
      where: {
        id: request.id,
        source: "USER",
        status: FlowRequestStatus.APPROVED,
        productionStatus: FlowProductionStatus.WAITING_FOR_SONG,
        songId: null,
      },
      data: {
        songId: song.id,
        requestedTitle: song.title,
        requestedArtist: artistNames.join(", ") || null,
        productionStatus: FlowProductionStatus.QUEUED,
      },
    });

    if (updated.count !== 1) {
      throw new Error("Request changed while the song was being attached.");
    }

    return tx.flowRequest.findUnique({
      where: { id: request.id },
      include: {
        song: {
          select: {
            id: true,
            title: true,
            durationSeconds: true,
          },
        },
      },
    });
  });
}
