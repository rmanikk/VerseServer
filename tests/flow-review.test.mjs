// Build both apps first. REVIEW_TEST_DATABASE_URL must point at an empty,
// schema-initialized local PostgreSQL schema named review_test_<unique suffix>.
// Run with node --test tests/flow-review.test.mjs. Set REVIEW_BROWSER=1
// for the additional Chromium suite (see video-review.browser.mjs).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { test } from "node:test";
import { PrismaClient } from "../apps/api/dist/generated/prisma/client.js";

test("Generated video review and publication", async t => {
  const url = new URL(process.env.REVIEW_TEST_DATABASE_URL);
  assert(["127.0.0.1", "localhost"].includes(url.hostname));
  assert.match(url.searchParams.get("schema"), /^review_test_[a-z0-9_]+$/);
  const db = globalThis.prisma = new PrismaClient({
    datasourceUrl: url.href,
    log: [{ level: "query", emit: "event" }],
  });
  const statements = [];
  db.$on("query", ({ query }) => statements.push(query));
  t.after(() => db.$disconnect());
  assert.equal(await db.admin.count(), 0, "Use a fresh test schema");
  assert.equal(await db.flowAiJob.count(), 0);

  const { env } = await import("../apps/api/dist/config/env.js");
  Object.assign(env, {
    VERSEHANA_SERVICE_SECRET: randomUUID() + randomUUID(),
    JWT_SECRET: randomUUID(), VERSEAI_BASE_URL: "https://worker.invalid",
    VERSEAI_SERVICE_TOKEN: "fixture", B2_BUCKET_NAME: "audio",
    B2_FLOWS_BUCKET_NAME: "video", B2_FLOWS_ENDPOINT: "https://storage.invalid",
    B2_FLOWS_REGION: "test", B2_FLOWS_KEY_ID: "fixture", B2_FLOWS_APPLICATION_KEY: "fixture",
  });
  const { default: app } = await import("../apps/api/dist/app.js");
  assert.equal((await import("../apps/api/dist/lib/prisma.js")).prisma, db);
  const { createAdminAccessToken } = await import("../apps/api/dist/modules/auth/auth.service.js");
  const admin = await db.admin.create({ data: { name: "Editor", email: "editor@example.org", passwordHash: "unused" } });
  const token = await createAdminAccessToken({ adminId: admin.id, email: admin.email });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const http = globalThis.fetch;
  async function call(path, body, authenticated = true) {
    const response = await http(base + "/api/v1/" + path, {
      method: body ? "PATCH" : "GET",
      headers: { "Content-Type": "application/json", ...(authenticated && { Authorization: "Bearer " + token }) },
      body: JSON.stringify(body),
    });
    return { status: response.status, ...await response.json() };
  }

  const artist = await db.artist.create({ data: { name: "Sky Choir", slug: "sky" } });
  const song = await db.song.create({ data: {
    title: "River Glass", slug: "river", description: "Original notes", status: "APPROVED", lyrics: "Song",
    artists: { create: { artistId: artist.id, position: 0, role: "PRIMARY" } },
    audioAssets: { create: { bucketName: "audio", objectKey: "audio.mp3", originalFilename: "a.mp3",
      fileSizeBytes: 3n, contentType: "audio/mpeg", status: "READY", isDefault: true } },
  } });
  async function generate(category, day) {
    const request = await db.flowRequest.create({ data: {
      songId: song.id, requestedTitle: "Original request", category, status: "APPROVED", productionStatus: "QUEUED",
    } });
    const path = "flow-requests/" + request.id;
    assert.equal((await call(path + "/production-status", { productionStatus: "IN_PRODUCTION" })).status, 200);
    const job = await db.flowAiJob.findFirstOrThrow({ where: { flowRequestId: request.id } });
    const media = { videoContentType: "video/mp4", videoObjectKey: category + ".mp4", videoFileSizeBytes: 4000n };
    await db.flowAiJob.update({ where: { id: job.id }, data: {
      status: "COMPLETED", completedAt: new Date(Date.UTC(2026, 9, day)), ...media,
    } });
    const flow = await db.flow.update({ where: { flowRequestId: request.id }, data: media });
    await db.flowRequest.update({ where: { id: request.id }, data: { productionStatus: "READY_FOR_REVIEW" } });
    return { path, jobId: job.id, flowId: flow.id, requestId: request.id };
  }
  const a = await generate("NEPALI", 1);
  const b = await generate("HINDI", 2);
  const list = (query = "") => call("flow-requests/ready-for-review?" + query);
  const decide = (item, action, reason) => call(item.path + "/review-decision", { jobId: item.jobId, action, reason });
  const publish = (item, title, description) => call(item.path + "/publish", { jobId: item.jobId, title, description });

  await t.test("completion order, category, search, pagination and signed media", async () => {
    assert.equal((await call("flow-requests")).pagination.total, 2);
    assert.equal((await list()).data[0].id, b.requestId);
    assert.equal((await list("sort=oldest")).data[0].id, a.requestId);
    assert.equal((await list("limit=1&page=2")).data[0].id, a.requestId);
    assert.equal((await list("category=HINDI&search=choir")).pagination.total, 1);
    assert.equal((await list("search=RIVER")).pagination.total, 2);
    assert.equal((await list("search=missing")).pagination.total, 0);
    const media = await call("flows/" + a.flowId + "?jobId=" + a.jobId + "&download=1");
    const signed = new URL(media.data.playbackUrl);
    assert(signed.searchParams.has("X-Amz-Signature"));
    assert.match(signed.searchParams.get("response-content-disposition"), /attachment/);
    assert.equal((await call("flows/" + a.flowId + "?jobId=" + b.jobId)).status, 404);
  });

  await t.test("listing uses one snapshot without an interactive transaction", async () => {
    // Call the service directly to exclude the admin middleware's lookup.
    const { getReadyForReview } = await import("../apps/api/dist/modules/flow-reviews/flow-review.service.js");
    statements.length = 0;
    const result = await getReadyForReview({ stage: "pending", sort: "newest", page: 1, limit: 1 });
    assert.equal(statements.length, 1, "expected one SQL statement including counts and history");
    assert.match(statements[0], /^\s*(SELECT|WITH)\b/i);
    assert.deepEqual(result.counts, { pending: 2, approved: 0 });
    assert.equal(result.requests[0].aiJobs[0].id, b.jobId);
    assert.equal(result.requests[0].song.artists[0].artist.name, artist.name);
    assert.equal(result.requests[0].flow.videoFileSizeBytes, "4000");
    assert.equal(result.requests[0].flow.category, "HINDI");
    assert(!("videoObjectKey" in result.requests[0].flow));
    const empty = await list("page=3&limit=1");
    assert.deepEqual(empty.data, []);
    assert.equal(empty.pagination.total, 2);
    assert.deepEqual(empty.counts, result.counts);
  });

  await t.test("repeated and concurrent review lists keep independent filters and counts", async () => {
    const check = async i => {
      const approved = i % 3 === 0;
      const filtered = i % 2 === 0;
      const result = await list(`stage=${approved ? "approved" : "pending"}&search=choir`
        + (filtered ? "&category=NEPALI" : ""));
      const expected = filtered ? [a.requestId] : [b.requestId, a.requestId];
      assert.equal(result.status, 200);
      assert.deepEqual(result.counts, { pending: expected.length, approved: 0 });
      assert.deepEqual(result.data.map(row => row.id), approved ? [] : expected);
      assert.equal(result.pagination.total, result.data.length);
    };
    for (let i = 0; i < 6; i++) await check(i);
    await Promise.all(Array.from({ length: 12 }, (_, i) => check(i)));
  });

  await t.test("admin authorization, exact attempt and publication gate", async () => {
    for (const [path, body] of [["review-decision", { action: "APPROVE" }], ["publish", { title: "Hello" }]]) {
      assert.equal((await call(a.path + "/" + path, { ...body, jobId: a.jobId }, false)).status, 401);
    }
    assert.equal((await publish(a, "Early")).status, 409);
    assert.equal((await decide({ ...a, jobId: b.jobId }, "APPROVE")).status, 409);
    assert.equal((await call(a.path + "/production-status", { productionStatus: "FAILED" })).status, 409);
    assert.equal((await call("flows/" + a.flowId + "/restore", {})).status, 409);
    assert.equal((await decide(b, "REJECT", "  ")).status, 400);
    assert.equal((await decide(b, "REJECT")).status, 400);
  });

  await t.test("approval stays private and concurrent publication writes metadata once", async () => {
    const approvals = await Promise.all([decide(a, "APPROVE"), decide(a, "APPROVE")]);
    assert.deepEqual(approvals.map(r => r.status).sort(), [200, 409]);
    assert.deepEqual((await list()).counts, { pending: 1, approved: 1 });
    assert.equal((await list()).data[0].id, b.requestId);
    assert.equal((await list("stage=approved")).data[0].aiJobs[0].reviewedByAdmin.id, admin.id);
    assert.equal((await call("flows")).pagination.total, 0);
    assert.equal((await publish(a, "  ")).status, 400);
    assert.equal((await publish(a, "x".repeat(161))).status, 400);
    assert.equal((await publish(a, "Video", "x".repeat(5001))).status, 400);
    const published = await Promise.all([1, 2].map(() => publish(a, "  Moonrise  ", "Public notes")));
    assert.deepEqual(published.map(r => r.status).sort(), [200, 409]);
    const catalogue = await call("flows");
    assert.equal(catalogue.data[0].title, "Moonrise");
    assert.equal(catalogue.data[0].description, "Public notes");
    assert.equal(catalogue.data[0].id, a.flowId);
    const original = await db.song.findUnique({ where: { id: song.id } });
    assert.equal(original.title, song.title);
    assert.equal(original.description, song.description);
    assert.equal((await call("flows/" + a.flowId + "/archive", {})).status, 200);
    assert.equal((await call("flows/" + a.flowId + "/restore", {})).status, 200);
  });

  await t.test("revision runs through the worker and preserves prior reviews", async () => {
    assert.equal((await decide(b, "REJECT", "  Adjust timing  ")).status, 200);
    assert.equal((await decide(b, "REJECT", "Duplicate")).status, 409);
    assert.equal((await call("flow-requests/production-queue")).counts.IN_PRODUCTION, 1);
    const revision = await db.flowAiJob.findFirstOrThrow({ where: { parentJobId: b.jobId } });
    assert.equal(revision.status, "PENDING");
    const { b2Client } = await import("../apps/api/dist/services/b2-storage.service.js");
    const { flowVideoB2Client } = await import("../apps/api/dist/modules/flow-videos/flow-video-storage.service.js");
    const { startVerseAiProductionWorker } = await import("../apps/api/dist/modules/flow-requests/verseai-production.worker.js");
    b2Client.send = async () => ({ Body: { transformToByteArray: async () => new Uint8Array(3) } });
    flowVideoB2Client.send = async () => ({ ContentLength: 3, ContentType: "video/mp4" });
    globalThis.fetch = async url => {
      assert(String(url).startsWith("https://worker.invalid/"));
      return url.endsWith("/video")
        ? new Response("mp4", { headers: { "Content-Type": "video/mp4" } })
        : Response.json({ job_id: "revision", status: "COMPLETED" });
    };
    const stop = startVerseAiProductionWorker();
    try {
      for (let i = 0; i < 100 && !(await list()).data.length; i++) await wait(30);
    } finally {
      await stop();
      globalThis.fetch = http;
    }
    const [latest, previous] = (await list()).data[0].aiJobs;
    assert.equal(latest.id, revision.id);
    assert.equal(previous.reviewReason, "Adjust timing");
    assert.equal(previous.reviewAccepted, false);
    assert(previous.reviewedAt && previous.reviewedByAdmin.id === admin.id);
    assert.equal((await decide(b, "APPROVE")).status, 409);
    const revised = { ...b, jobId: revision.id };
    assert.equal((await decide(revised, "APPROVE")).status, 200);
    assert.equal((await publish(revised, "Second")).status, 200);
    assert.equal((await call("flows/" + b.flowId)).data.description, null);
    assert.equal((await call("flows/" + b.flowId)).data.flowRequest.aiJobs.length, 2);
  });

  const { engagementChecks } = await import("./flow-engagement.mjs");
  await engagementChecks({ t, db, env, base, token, a, song, artist, statements });

  if (process.env.REVIEW_BROWSER) {
    const { browserChecks } = await import("./video-review.browser.mjs");
    await t.test("dashboard review studio", async () => {
      const target = await generate("GLOBAL", 3);
      await generate("NEPALI", 4);
      await browserChecks({ base, token, target, db });
    });
  }
});
