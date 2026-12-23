import { prisma } from "../../lib/prisma.js";

// PostgreSQL timestamps are stored in UTC. Aggregate each relation separately
// so a Flow with many views and comments never multiplies the counts.
export async function analytics(range: "7" | "30" | "90" | "lifetime") {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const start = range === "lifetime" ? null : new Date(+today - (Number(range) - 1) * 86400000);
  const month = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const [data] = await prisma.$queryRaw`
    WITH catalogue AS (
      SELECT id, title, "publishedAt", status FROM "Flow"
      WHERE status IN ('PUBLISHED','ARCHIVED')
    ), watched AS (
      SELECT v."flowId", v."userId", v.day FROM "FlowView" v JOIN catalogue f ON f.id=v."flowId"
      WHERE v."createdAt" >= coalesce(${start}::timestamp, '-infinity')
    ), scores AS (
      SELECT f.id, f.title, f."publishedAt", f.status, coalesce(v.n,0) AS views,
        coalesce(l.n,0) AS likes, coalesce(c.n,0) AS comments
      FROM catalogue f
      LEFT JOIN (SELECT "flowId", count(*) n FROM watched GROUP BY 1) v ON v."flowId"=f.id
      LEFT JOIN (SELECT "flowId", count(*) n FROM "FlowLike"
        WHERE "createdAt" >= coalesce(${start}::timestamp, '-infinity') GROUP BY 1) l ON l."flowId"=f.id
      LEFT JOIN (SELECT "flowId", count(*) n FROM "FlowComment"
        WHERE "createdAt" >= coalesce(${start}::timestamp, '-infinity') GROUP BY 1) c ON c."flowId"=f.id
    )
    SELECT count(*)::int AS total, count(*) FILTER (WHERE status='PUBLISHED')::int AS visible,
      count(*) FILTER (WHERE "publishedAt" >= ${month})::int AS "thisMonth",
      coalesce(sum(views),0)::float8 AS views, coalesce(sum(likes),0)::float8 AS likes,
      coalesce(sum(comments),0)::float8 AS comments,
      (SELECT count(DISTINCT "userId")::int FROM watched) AS "uniqueViewers",
      (SELECT json_agg(d ORDER BY day) FROM (
        SELECT day, count(*) AS views FROM watched GROUP BY day
      ) d) AS daily,
      (SELECT json_agg(t) FROM (SELECT id,title,views FROM scores WHERE views>0 ORDER BY views DESC,id LIMIT 5) t) AS "topViewed",
      (SELECT json_agg(t) FROM (SELECT id,title,likes FROM scores WHERE likes>0 ORDER BY likes DESC,id LIMIT 5) t) AS "topLiked",
      (SELECT json_agg(t) FROM (SELECT id,title,"publishedAt" FROM catalogue
        WHERE "publishedAt" IS NOT NULL ORDER BY "publishedAt" DESC,id LIMIT 5) t) AS recent
    FROM scores
  ` as Record<string, unknown>[];
  return data;
}
