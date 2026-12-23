import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { sourceSong } from "../flow-reviews/flow-review.service.js";
import { counts, filters } from "./flow-catalogue.service.js";
import type { FlowCategory } from "../../generated/prisma/client.js";

export type Viewer = { userId: string; displayName: string };
export class Unavailable extends Error {}

export const visible = {
  status: "PUBLISHED", publishedAt: { not: null },
  videoObjectKey: { not: null }, videoContentType: "video/mp4",
  OR: [{ flowRequestId: null }, { flowRequest: { status: "COMPLETED", productionStatus: "PUBLISHED" } }],
} satisfies Prisma.FlowWhereInput;

type Page = { page: number; limit: number; search?: string };

function pagination({ page, limit }: Page, total: number) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

export async function publicFlows(userId: string, input: Page & { category?: FlowCategory }, id?: string) {
  const where = { id, AND: [visible, filters(input)] };
  const [rows, total] = await prisma.$transaction([
    prisma.flow.findMany({
      where, skip: (input.page - 1) * input.limit, take: input.limit,
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      select: {
        id: true, title: true, description: true, publishedAt: true, category: true,
        videoDurationSeconds: true, song: sourceSong, _count: counts,
        likes: { where: { userId }, select: { flowId: true } },
      },
    }),
    prisma.flow.count({ where }),
  ], { isolationLevel: "RepeatableRead" });
  const data = rows.map(({ likes, _count, ...flow }) => ({ ...flow, ..._count, liked: likes.length > 0 }));
  if (id && !data.length) throw new Unavailable();
  return id ? { data: data[0] } : { data, pagination: pagination(input, total) };
}

// Serialize public mutations with archive and deletion, without locking
// unrelated videos or calling storage inside a database transaction.
async function onVisible<T>(id: string, run: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Flow" WHERE id=${id} FOR SHARE`;
    if (!await tx.flow.findFirst({ where: { id, ...visible }, select: { id: true } })) throw new Unavailable();
    return run(tx);
  });
}

export function setLike(flowId: string, userId: string, liked: boolean) {
  return onVisible(flowId, async tx => {
    if (liked) await tx.flowLike.createMany({ data: [{ flowId, userId }], skipDuplicates: true });
    else await tx.flowLike.deleteMany({ where: { flowId, userId } });
    return { liked, likes: await tx.flowLike.count({ where: { flowId } }) };
  });
}

export function track(flowId: string, userId: string) {
  return onVisible(flowId, async tx => {
    const createdAt = new Date();
    const day = new Date(createdAt);
    day.setUTCHours(0,0,0,0);
    const result = await tx.flowView.createMany({ data: [{ flowId, userId, day, createdAt }], skipDuplicates: true });
    return { counted: result.count === 1 };
  });
}

export function comment(flowId: string, viewer: Viewer, body: string) {
  return onVisible(flowId, async tx => {
    const { id, createdAt } = await tx.flowComment.create({ data: { flowId, ...viewer, body } });
    return { id, createdAt, flowId, displayName: viewer.displayName, body, mine: true };
  });
}

export async function comments(input: Page & { flowId?: string }, viewer?: Viewer) {
  const { search, page, limit, flowId } = input;
  const match = { contains: search, mode: "insensitive" as const };
  const where: Prisma.FlowCommentWhereInput = {
    flowId, flow: viewer ? visible : { status: { in: ["PUBLISHED", "ARCHIVED"] } },
    ...(search && { OR: [{ body: match }, { displayName: match }, { flow: { title: match } }] }),
  };
  const [rows, total, accessible] = await prisma.$transaction([
    prisma.flowComment.findMany({
      where, skip: (page - 1) * limit, take: limit,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { flow: { select: { title: true, publishedAt: true, status: true } } },
    }),
    prisma.flowComment.count({ where }),
    ...(viewer ? [prisma.flow.findFirst({
      where: { ...visible, id: flowId }, select: { id: true },
    })] : []),
  ] as const, { isolationLevel: "RepeatableRead" });
  if (viewer && !accessible) throw new Unavailable();
  return {
    data: rows.map(({ userId, flow, ...row }) => viewer
      ? { ...row, mine: userId === viewer.userId } : { ...row, userId, flow }),
    pagination: pagination(input, total),
  };
}

export async function removeComment(id: string, owner?: { flowId: string; userId: string }) {
  const where: Prisma.FlowCommentWhereInput = {
    id, ...owner, flow: owner ? visible : { status: { in: ["PUBLISHED", "ARCHIVED"] } },
  };
  const result = await prisma.flowComment.deleteMany({ where });
  if (!result.count) throw new Unavailable();
  return { id };
}
