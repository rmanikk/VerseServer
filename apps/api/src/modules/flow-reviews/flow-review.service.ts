import { Prisma, type Flow } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { createFlowVideoDownloadUrl } from "../flow-videos/flow-video-storage.service.js";
import type { ReviewCommand, ReviewInput } from "./flow-review.schema.js";

export const sourceSong = {
  select: {
    title: true,
    artists: {
      orderBy: { position: "asc" },
      select: { artist: { select: { name: true } } },
    },
  },
} satisfies Prisma.SongDefaultArgs;

export const attemptHistory = {
  orderBy: { attempt: "desc" },
  select: {
    id: true, attempt: true, parentJobId: true, status: true, completedAt: true,
    verseAiJobId: true, videoDurationSeconds: true,
    reviewAccepted: true, reviewReason: true, reviewedAt: true,
    reviewedByAdmin: { select: { id: true, name: true } },
  },
} satisfies Prisma.FlowAiJobFindManyArgs;

type ReviewRow = {
  id: string;
  requestedTitle: string;
  requestedArtist: string | null;
  message: string | null;
  youtubeUrl: string | null;
  song: Prisma.SongGetPayload<typeof sourceSong> | null;
  aiJobs: Array<Omit<Prisma.FlowAiJobGetPayload<typeof attemptHistory>, "completedAt" | "reviewedAt"> & {
    completedAt: string | null;
    reviewedAt: string | null;
  }>;
  flow: Pick<Flow, "id" | "title" | "description" | "category" | "status" | "videoDurationSeconds"> & {
    videoObjectKey: string;
    videoFileSizeBytes: string | null;
  };
};

export async function getReadyForReview(input: ReviewInput) {
  const { page, limit, search, sort, category, stage } = input;
  const direction = sort === "newest" ? Prisma.sql`DESC` : Prisma.sql`ASC`;

  // One statement gives counts and rows the same snapshot. Only materialize
  // narrow eligibility columns, then load credits and history for the page.
  const [result] = await prisma.$queryRaw<{
    pending: number;
    approved: number;
    requests: ReviewRow[];
  }[]>`
    WITH eligible AS MATERIALIZED (
      SELECT r.id, j."completedAt", j."reviewAccepted"
      FROM "FlowRequest" r
      JOIN "Flow" f ON f."flowRequestId" = r.id
      JOIN LATERAL (
        -- Check eligibility after LIMIT so an older revision can never resurface.
        SELECT a.status, a."videoObjectKey", a."videoContentType",
               a."completedAt", a."reviewAccepted"
        FROM "FlowAiJob" a
        WHERE a."flowRequestId" = r.id
        ORDER BY a.attempt DESC LIMIT 1
      ) j ON j."videoObjectKey" = f."videoObjectKey"
      ${search ? Prisma.sql`LEFT JOIN "Song" s ON s.id = r."songId"` : Prisma.empty}
      WHERE r.status = 'APPROVED' AND r."productionStatus" = 'READY_FOR_REVIEW'
        AND f.status = 'DRAFT' AND f."videoContentType" = 'video/mp4'
        AND j.status = 'COMPLETED' AND j."videoContentType" = 'video/mp4'
        AND j."reviewAccepted" IS NOT FALSE
        ${category ? Prisma.sql`AND f.category = ${category}::"FlowCategory"` : Prisma.empty}
        ${search ? Prisma.sql`AND (
          strpos(lower(coalesce(s.title, r."requestedTitle")), lower(${search})) > 0
          OR strpos(lower(r."requestedArtist"), lower(${search})) > 0
          OR EXISTS (
            SELECT 1 FROM "SongArtist" sa JOIN "Artist" a ON a.id = sa."artistId"
            WHERE sa."songId" = s.id AND strpos(lower(a.name), lower(${search})) > 0
          )
        )` : Prisma.empty}
    ), page AS (
      SELECT id, "completedAt" FROM eligible
      WHERE ${stage === "approved" ? Prisma.sql`"reviewAccepted"` : Prisma.sql`"reviewAccepted" IS NULL`}
      ORDER BY "completedAt" ${direction} NULLS LAST, id
      LIMIT ${limit} OFFSET ${(page - 1) * limit}
    )
    SELECT count(*) FILTER (WHERE "reviewAccepted" IS NULL)::int AS pending,
           count(*) FILTER (WHERE "reviewAccepted")::int AS approved,
           COALESCE((
             SELECT json_agg(item ORDER BY p."completedAt" ${direction} NULLS LAST, p.id)
             FROM page p
             JOIN "FlowRequest" r ON r.id = p.id
             JOIN "Flow" f ON f."flowRequestId" = p.id
             LEFT JOIN "Song" s ON s.id = r."songId"
             CROSS JOIN LATERAL (
               SELECT r.id, r."requestedTitle", r."requestedArtist", r.message, r."youtubeUrl",
                 json_build_object(
                   'id', f.id, 'title', f.title, 'description', f.description,
                   'category', f.category, 'status', f.status, 'videoObjectKey', f."videoObjectKey",
                   'videoDurationSeconds', f."videoDurationSeconds",
                   'videoFileSizeBytes', f."videoFileSizeBytes"::text
                 ) AS flow,
                 CASE WHEN s.id IS NOT NULL THEN json_build_object(
                   'title', s.title,
                   'artists', ARRAY(
                     SELECT json_build_object('artist', json_build_object('name', a.name))
                     FROM "SongArtist" sa JOIN "Artist" a ON a.id = sa."artistId"
                     WHERE sa."songId" = s.id ORDER BY sa.position
                   )
                 ) END AS song,
                 ARRAY(
                   SELECT json_build_object(
                     'id', h.id, 'attempt', h.attempt, 'parentJobId', h."parentJobId",
                     'status', h.status, 'verseAiJobId', h."verseAiJobId",
                     'videoDurationSeconds', h."videoDurationSeconds",
                     'completedAt', to_char(h."completedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                     'reviewAccepted', h."reviewAccepted", 'reviewReason', h."reviewReason",
                     'reviewedAt', to_char(h."reviewedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                     'reviewedByAdmin', CASE WHEN admin.id IS NOT NULL
                       THEN json_build_object('id', admin.id, 'name', admin.name) END
                   )
                   FROM "FlowAiJob" h LEFT JOIN "Admin" admin ON admin.id = h."reviewedByAdminId"
                   WHERE h."flowRequestId" = p.id ORDER BY h.attempt DESC
                 ) AS "aiJobs"
             ) item
           ), '[]'::json) AS requests
    FROM eligible
  `;

  const { requests, ...counts } = result;
  const items = await Promise.all(requests.map(async ({ flow, ...request }) => {
    const { videoObjectKey, ...details } = flow;
    const playbackUrl = await createFlowVideoDownloadUrl({
      objectKey: videoObjectKey, contentType: "video/mp4",
    });
    return { ...request, category: details.category, flow: { ...details, playbackUrl } };
  }));
  const total = counts[stage];
  return { requests: items, counts, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function decideFlowReview(requestId: string, command: ReviewCommand, adminId: string) {
  return prisma.$transaction(async (tx) => {
    // Match the worker's job-before-request lock order. Re-read after waiting
    // so stale tabs cannot act on a replacement attempt or publish twice.
    await tx.$queryRaw`SELECT id FROM "FlowAiJob"
      WHERE id = ${command.jobId} AND "flowRequestId" = ${requestId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "FlowRequest" WHERE id = ${requestId} FOR UPDATE`;
    const current = await tx.flowRequest.findUnique({
      where: { id: requestId },
      select: {
        status: true, productionStatus: true,
        flow: { select: { id: true, status: true, videoObjectKey: true, videoContentType: true } },
        aiJobs: { orderBy: { attempt: "desc" }, take: 1 },
      },
    });
    if (!current) return { kind: "NOT_FOUND" as const };
    const { flow, aiJobs: [job] } = current;
    if (current.status !== "APPROVED" || current.productionStatus !== "READY_FOR_REVIEW" ||
        !flow?.videoObjectKey || flow.status !== "DRAFT" || flow.videoContentType !== "video/mp4" ||
        !job || job.id !== command.jobId || job.status !== "COMPLETED" ||
        job.videoObjectKey !== flow.videoObjectKey || job.videoContentType !== "video/mp4" ||
        job.reviewAccepted !== (command.action === "PUBLISH" ? true : null)) {
      return { kind: "CONFLICT" as const };
    }

    const now = new Date();
    if (command.action === "PUBLISH") {
      await tx.flow.update({
        where: { id: flow.id, status: "DRAFT", videoObjectKey: flow.videoObjectKey },
        data: { status: "PUBLISHED", publishedAt: now, title: command.title, description: command.description || null },
      });
      await tx.flowRequest.update({
        where: { id: requestId },
        data: { status: "COMPLETED", productionStatus: "PUBLISHED" },
      });
    } else {
      await tx.flowAiJob.update({
        where: { id: job.id, reviewAccepted: null },
        data: {
          reviewAccepted: command.action === "APPROVE",
          reviewReason: command.action === "REJECT" ? command.reason : null,
          reviewedByAdminId: adminId, reviewedAt: now,
        },
      });
      if (command.action === "REJECT") {
        await tx.flowRequest.update({
          where: { id: requestId }, data: { productionStatus: "IN_PRODUCTION" },
        });
        const attempt = job.attempt + 1;
        await tx.flowAiJob.create({
          data: {
            flowRequestId: requestId, parentJobId: job.id, attempt,
            idempotencyKey: `flow:${requestId}:attempt:${attempt}`,
            status: "PENDING", stage: "pending", progress: 0,
            audioBucketName: job.audioBucketName, audioObjectKey: job.audioObjectKey,
            audioFilename: job.audioFilename, audioContentType: job.audioContentType,
            audioFileSizeBytes: job.audioFileSizeBytes, options: job.options as Prisma.InputJsonValue,
          },
        });
      }
    }
    const request = await tx.flowRequest.findUniqueOrThrow({
      where: { id: requestId },
      include: { flow: { select: { id: true, title: true, description: true, status: true, publishedAt: true } } },
    });
    return { kind: "UPDATED" as const, request };
  });
}
