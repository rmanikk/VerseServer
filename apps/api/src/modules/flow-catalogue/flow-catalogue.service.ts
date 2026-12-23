import { lockVideo } from "./flow-cleanup.service.js";
import { attemptHistory, sourceSong } from "../flow-reviews/flow-review.service.js";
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

  return prisma.$transaction(async tx => {
    await lockVideo(tx, input.objectKey);
    if (await tx.flowVideoCleanup.findUnique({ where: { objectKey: input.objectKey } })) {
      throw new Error("This video key is retired. Upload a fresh MP4.");
    }
    return tx.flow.create({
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
  });
}

export const counts = { select: { views: true, likes: true, comments: true } } as const;

export function filters({ search, category }: { search?: string; category?: FlowCategory }): Prisma.FlowWhereInput {
  const match = { contains: search?.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
  return {
    category,
    ...(search && { OR: [
      { title: match }, { song: { title: match } },
      { song: { artists: { some: { artist: { name: match } } } } },
      { flowRequest: { requestedTitle: match } }, { flowRequest: { requestedArtist: match } },
    ] }),
  };
}

export async function listCatalogueFlows(input: {
  search?: string;
  sort: "newest" | "oldest" | "views" | "likes" | "comments";
  category?: FlowCategory;
  status: "PUBLISHED" | "ARCHIVED";
  page: number;
  limit: number;
}) {
  const where: Prisma.FlowWhereInput = {
    status: input.status,
    ...filters(input),
  };

  const [flows, total] = await prisma.$transaction([
    prisma.flow.findMany({
      where,
      include: {
        _count: counts,
        song: sourceSong,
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
        ...(["views", "likes", "comments"].includes(input.sort)
          ? [{ [input.sort]: { _count: "desc" as const } }] : []),
        { publishedAt: input.sort === "oldest" ? "asc" : "desc" },
        { createdAt: "desc" },
        { id: "desc" },
      ],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    }),
    prisma.flow.count({ where }),
  ]);

  const results = await Promise.all(
    flows.map(async ({ videoObjectKey, ...flow }) => ({
      ...flow,
      videoFileSizeBytes: flow.videoFileSizeBytes?.toString() ?? null,
      playbackUrl:
        videoObjectKey && flow.videoContentType
          ? await createFlowVideoDownloadUrl({
              objectKey: videoObjectKey,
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

export async function getCatalogueFlow(id: string, jobId?: string, download = false) {
  const flow = await prisma.flow.findUnique({
    where: { id },
    include: {
      _count: counts,
      song: sourceSong,
      flowRequest: {
        select: {
          aiJobs: attemptHistory,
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

  if (jobId && flow.flowRequest?.aiJobs[0]?.id !== jobId) return null;
  const { videoObjectKey, ...details } = flow;
  const playbackUrl =
    videoObjectKey && flow.videoContentType
      ? await createFlowVideoDownloadUrl({
          objectKey: videoObjectKey,
          download,
          contentType: flow.videoContentType,
        })
      : null;

  const [activity] = flow.status === "DRAFT" ? [] : await prisma.$queryRaw<
    { uniqueViewers: number; recent: { kind: string; at: string }[] }[]
  >`
    SELECT (SELECT count(DISTINCT "userId")::int FROM "FlowView" WHERE "flowId"=${id}) AS "uniqueViewers",
      (SELECT json_agg(events ORDER BY at DESC) FROM (
        (SELECT 'View' AS kind, "createdAt" AS at FROM "FlowView" WHERE "flowId"=${id} ORDER BY 2 DESC LIMIT 5)
        UNION ALL (SELECT 'Like', "createdAt" FROM "FlowLike" WHERE "flowId"=${id} ORDER BY 2 DESC LIMIT 5)
        UNION ALL (SELECT 'Comment', "createdAt" FROM "FlowComment" WHERE "flowId"=${id} ORDER BY 2 DESC LIMIT 5)
        ORDER BY 2 DESC LIMIT 5
      ) events) AS recent`;
  return {
    ...activity,
    ...details,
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
    where: { id, status: { in: ["ARCHIVED", "PUBLISHED"] } },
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
    where: { id, status: existing.status },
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

export { deleteCatalogueFlow } from "./flow-cleanup.service.js";
