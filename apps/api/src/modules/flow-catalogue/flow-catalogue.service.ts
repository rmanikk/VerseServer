import { randomUUID } from "node:crypto";
import {
  FlowCategory,
  FlowStatus,
  Prisma,
} from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import {
  createFlowVideoDownloadUrl,
  createFlowVideoUploadUrl,
  deleteFlowVideoObject,
  getFlowVideoObjectMetadata,
} from "../flow-videos/flow-video-storage.service.js";

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const ADMIN_CHOICE_PREFIX = "admin-choice/";

export async function issueAdminChoiceUploadUrl(fileSizeBytes: number) {
  if (
    !Number.isSafeInteger(fileSizeBytes) ||
    fileSizeBytes <= 0 ||
    fileSizeBytes > MAX_VIDEO_BYTES
  ) {
    throw new Error("MP4 file must be between 1 byte and 100 MB.");
  }

  const objectKey = `${ADMIN_CHOICE_PREFIX}${randomUUID()}.mp4`;

  const uploadUrl = await createFlowVideoUploadUrl({
    objectKey,
    contentType: "video/mp4",
    contentLengthBytes: fileSizeBytes,
    expiresInSeconds: 300,
  });

  return {
    uploadUrl,
    objectKey,
    contentType: "video/mp4",
    fileSizeBytes,
    expiresInSeconds: 300,
  };
}

export async function createAdminChoiceFlow(
  input: {
    title: string;
    description?: string | null;
    objectKey: string;
    contentType: "video/mp4";
    fileSizeBytes: number;
    durationSeconds?: number | null;
  },
  adminId: string,
) {
  if (
    !input.objectKey.startsWith(ADMIN_CHOICE_PREFIX) ||
    !input.objectKey.endsWith(".mp4")
  ) {
    throw new Error("Invalid Admin Choice video object key.");
  }

  if (
    input.contentType !== "video/mp4" ||
    input.fileSizeBytes <= 0 ||
    input.fileSizeBytes > MAX_VIDEO_BYTES
  ) {
    throw new Error("Only MP4 videos up to 100 MB are accepted.");
  }

  const metadata = await getFlowVideoObjectMetadata(input.objectKey);

  if (!metadata) {
    throw new Error("Uploaded MP4 was not found in storage.");
  }

  if (
    metadata.contentType !== "video/mp4" ||
    metadata.contentLength !== input.fileSizeBytes
  ) {
    throw new Error("Uploaded MP4 metadata does not match the supplied file.");
  }

  return prisma.flow.create({
    data: {
      title: input.title,
      description: input.description ?? null,
      category: FlowCategory.ADMIN_CHOICE,
      status: FlowStatus.PUBLISHED,
      videoObjectKey: input.objectKey,
      videoContentType: "video/mp4",
      videoFileSizeBytes: BigInt(metadata.contentLength),
      videoDurationSeconds: input.durationSeconds ?? null,
      createdByAdminId: adminId,
      publishedAt: new Date(),
    },
  });
}

export async function listCatalogueFlows(input: {
  category?: FlowCategory;
  status: "PUBLISHED" | "ARCHIVED";
  page: number;
  limit: number;
}) {
  const where: Prisma.FlowWhereInput = {
    status: input.status,
    ...(input.category ? { category: input.category } : {}),
  };

  const [flows, total] = await prisma.$transaction([
    prisma.flow.findMany({
      where,
      include: {
        flowRequest: {
          select: {
            id: true,
            requestedTitle: true,
            requestedArtist: true,
            youtubeUrl: true,
            category: true,
            source: true,
            createdAt: true,
          },
        },
      },
      orderBy: [
        { publishedAt: "desc" },
        { createdAt: "desc" },
      ],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    }),
    prisma.flow.count({ where }),
  ]);

  const results = await Promise.all(
    flows.map(async (flow) => ({
      ...flow,
      videoFileSizeBytes: flow.videoFileSizeBytes?.toString() ?? null,
      playbackUrl:
        flow.videoObjectKey && flow.videoContentType
          ? await createFlowVideoDownloadUrl({
              objectKey: flow.videoObjectKey,
              contentType: flow.videoContentType,
            })
          : null,
    })),
  );

  return {
    flows: results,
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.ceil(total / input.limit),
    },
  };
}

export async function getCatalogueFlow(id: string) {
  const flow = await prisma.flow.findUnique({
    where: { id },
    include: {
      flowRequest: {
        select: {
          id: true,
          requestedTitle: true,
          requestedArtist: true,
          youtubeUrl: true,
          category: true,
          source: true,
          message: true,
          createdAt: true,
        },
      },
    },
  });

  if (!flow) return null;

  const playbackUrl =
    flow.videoObjectKey && flow.videoContentType
      ? await createFlowVideoDownloadUrl({
          objectKey: flow.videoObjectKey,
          contentType: flow.videoContentType,
        })
      : null;

  return {
    ...flow,
    videoFileSizeBytes: flow.videoFileSizeBytes?.toString() ?? null,
    playbackUrl,
  };
}

export async function updateCatalogueFlow(
  id: string,
  input: { title?: string; description?: string | null },
) {
  const existing = await prisma.flow.findUnique({
    where: { id },
    select: { id: true },
  });

  if (!existing) throw new Error("Flow not found.");

  return prisma.flow.update({
    where: { id },
    data: input,
  });
}

export async function setCatalogueFlowArchived(
  id: string,
  archived: boolean,
) {
  const existing = await prisma.flow.findUnique({
    where: { id },
    select: { id: true, status: true },
  });

  if (!existing) throw new Error("Flow not found.");

  if (archived && existing.status !== FlowStatus.PUBLISHED) {
    throw new Error("Only published Flows can be archived.");
  }

  if (!archived && existing.status !== FlowStatus.ARCHIVED) {
    throw new Error("Only archived Flows can be restored.");
  }

  return prisma.flow.update({
    where: { id },
    data: archived
      ? {
          status: FlowStatus.ARCHIVED,
          archivedAt: new Date(),
        }
      : {
          status: FlowStatus.PUBLISHED,
          archivedAt: null,
        },
  });
}

export async function deleteAdminChoiceFlow(id: string) {
  const flow = await prisma.flow.findUnique({
    where: { id },
    select: {
      id: true,
      category: true,
      flowRequestId: true,
      videoObjectKey: true,
    },
  });

  if (!flow) throw new Error("Flow not found.");

  if (
    flow.category !== FlowCategory.ADMIN_CHOICE ||
    flow.flowRequestId !== null
  ) {
    throw new Error(
      "Only manually created Admin Choice Flows can be permanently deleted. Pipeline content must be archived.",
    );
  }

  await prisma.flow.delete({ where: { id } });

  if (flow.videoObjectKey) {
    await deleteFlowVideoObject(flow.videoObjectKey);
  }

  return { id };
}
