import { Router, type Request, type Response, type RequestHandler } from "express";
import { createHmac } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { requireVerseHanaService } from "../../middleware/versehana-auth.middleware.js";
import { createFlowVideoDownloadUrl } from "../flow-videos/flow-video-storage.service.js";
import { analytics } from "./flow-analytics.service.js";
import { flowCatalogueListSchema } from "./flow-catalogue.schema.js";
import {
  comment, comments, publicFlows, removeComment, setLike, track, Unavailable, visible, type Viewer,
} from "./flow-engagement.service.js";

const page = flowCatalogueListSchema.pick({ page: true, limit: true, search: true });
const id = z.string().trim().min(1).max(160);
const text = z.string().trim().min(1).max(2000);
const none = z.object({}).strict().optional();
const options = { algorithms: ["HS256"], requiredClaims: ["iat", "exp", "sub"], maxTokenAge: "5m" };

function handler(action: (req: Request, res: Response, viewer: Viewer) => Promise<unknown>): RequestHandler {
  return async (req, res) => {
    try {
      const result = await action(req, res, res.locals.viewer);
      if (!res.headersSent) res.json({ success: true, ...result as object });
    } catch (err) {
      if (res.headersSent || res.destroyed) return;
      const [status, message]: [number, string] = err instanceof z.ZodError ? [400, "Invalid Flow request."]
        : err instanceof Unavailable ? [404, "Flow or comment unavailable."]
        : [500, "Unable to complete Flow request."];
      res.status(status).json({ success: false, message });
    }
  };
}

// Mounted behind requireAdmin on the existing catalogue router.
export const management = Router();
management.get("/analytics", handler(async req => ({
  data: await analytics(z.enum(["7","30","90","lifetime"]).default("lifetime").parse(req.query.range)),
})));
management.get("/comments", handler(req =>
  comments(page.extend({ flowId: id.optional() }).parse(req.query))));
management.delete("/comments/:commentId", handler(async req => ({
  data: await removeComment(id.parse(req.params.commentId)),
})));

export const audience = Router();
audience.use(requireVerseHanaService);
audience.use(async (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const auth = req.get("Authorization");
    if (!auth?.startsWith("Bearer ")) throw new Error();
    const { payload } = await jwtVerify(auth.slice(7), Buffer.from(env.VERSEHANA_SERVICE_SECRET), {
      ...options, issuer: "versehana", audience: "verseserver-flows",
    });
    if (payload.role !== "USER" || payload.exp! - payload.iat! > 300) throw new Error();
    res.locals.viewer = { userId: z.string().min(1).max(191).regex(/^\S(?:.*\S)?$/).parse(payload.sub), displayName: id.parse(payload.name) };
  } catch {
    res.status(401).json({ success: false, message: "Verified VerseHana user required." });
    return;
  }
  next();
});

audience.get("/", handler((req, _, viewer) => publicFlows(viewer.userId,
  flowCatalogueListSchema.omit({ sort: true, status: true }).strict().parse(req.query))));
audience.get("/:id", handler((req, _, viewer) =>
  publicFlows(viewer.userId, { page: 1, limit: 1 }, id.parse(req.params.id))));
for (const method of ["put", "delete"] as const) {
  audience[method]("/:id/like", handler(async (req, _, viewer) => {
    none.parse(req.body);
    return { data: await setLike(id.parse(req.params.id), viewer.userId, method === "put") };
  }));
}
audience.get("/:id/comments", handler((req, _, viewer) =>
  comments({ ...page.parse(req.query), flowId: id.parse(req.params.id) }, viewer)));
audience.post("/:id/comments", handler(async (req, res, viewer) => {
  const { body } = z.object({ body: text }).strict().parse(req.body);
  const data = await comment(id.parse(req.params.id), viewer, body);
  res.status(201);
  return { data };
}));
audience.delete("/:id/comments/:commentId", handler(async (req, _, viewer) => ({
  data: await removeComment(id.parse(req.params.commentId),
    { flowId: id.parse(req.params.id), userId: viewer.userId }),
})));

// Avoid putting an account identifier in the media URL or HTTP access logs.
function subject(viewer: Viewer) {
  return createHmac("sha256", env.JWT_SECRET).update("flow:" + viewer.userId).digest("base64url");
}

async function ticket(flowId: string, viewer: Viewer, purpose: string) {
  return new SignJWT({ flowId, started: Date.now() }).setProtectedHeader({ alg: "HS256" })
    .setSubject(subject(viewer)).setIssuer("verseserver").setAudience(purpose)
    .setIssuedAt().setExpirationTime("5m").sign(Buffer.from(env.JWT_SECRET));
}

async function verify(token: unknown, flowId: string, viewer: Viewer, purpose: string) {
  try {
    const { payload } = await jwtVerify(z.string().parse(token), Buffer.from(env.JWT_SECRET), {
      ...options, issuer: "verseserver", audience: purpose, subject: subject(viewer),
    });
    if (payload.flowId !== flowId) throw new Error();
    return z.number().parse(payload.started);
  } catch {
    throw new Unavailable();
  }
}

async function media(flowId: string) {
  const flow = await prisma.flow.findFirst({ where: { id: flowId, ...visible },
    select: { videoObjectKey: true, videoDurationSeconds: true } });
  if (!flow?.videoObjectKey) throw new Unavailable();
  return flow;
}

audience.post("/:id/playback", handler(async (req, _, viewer) => {
  none.parse(req.body);
  const flowId = id.parse(req.params.id);
  await media(flowId);
  const signature = await ticket(flowId, viewer, "flow-media");
  return { data: { playbackUrl: req.baseUrl + "/" + encodeURIComponent(flowId) + "/media?ticket=" + signature,
    expiresInSeconds: 300 } };
}));

// Keep B2 object paths and signatures server-side. Range requests support seeking.
audience.get("/:id/media", handler(async (req, res, viewer) => {
  const flowId = id.parse(req.params.id);
  await verify(req.query.ticket, flowId, viewer, "flow-media");
  const flow = await media(flowId);
  const url = await createFlowVideoDownloadUrl({ objectKey: flow.videoObjectKey!, contentType: "video/mp4" });
  const range = req.get("Range");
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return res.sendStatus(416);
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  const upstream = await fetch(url, { headers: range ? { Range: range } : {},
    signal: controller.signal, redirect: "error" });
  if (!upstream.ok || !upstream.body) {
    await upstream.body?.cancel();
    return res.sendStatus(upstream.status === 416 ? 416 : 502);
  }
  res.status(upstream.status).type("video/mp4");
  for (const header of ["accept-ranges", "content-length", "content-range"]) {
    const value = upstream.headers.get(header);
    if (value) res.set(header, value);
  }
  if (req.method === "GET") res.set("X-View-Receipt", await ticket(flowId, viewer, "flow-view"));
  await pipeline(upstream.body, res);
}));

audience.post("/:id/views", handler(async (req, res, viewer) => {
  const flowId = id.parse(req.params.id);
  const { receipt, watchedSeconds } = z.object({
    receipt: z.string(), watchedSeconds: z.number().positive().max(300),
  }).strict().parse(req.body);
  const issued = await verify(receipt, flowId, viewer, "flow-view");
  const flow = await media(flowId);
  const threshold = Math.min(3, flow.videoDurationSeconds || 3);
  if (watchedSeconds < threshold || Date.now() - issued < threshold * 1000) {
    return res.status(400).json({ success: false, message: "Playback threshold not reached." });
  }
  return { data: await track(flowId, viewer.userId) };
}));
