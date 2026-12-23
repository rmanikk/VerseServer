import assert from "node:assert/strict";
import { SignJWT } from "jose";
import { setTimeout as wait } from "node:timers/promises";

export async function engagementChecks({ t, db, env, base, token, a, song, artist, statements }) {
  const http = globalThis.fetch;
  const { flowVideoB2Client } = await import("../apps/api/dist/modules/flow-videos/flow-video-storage.service.js");
  const secret = env.VERSEHANA_SERVICE_SECRET;
  const user = async sub => new SignJWT({ role: "USER", name: "Reader " + sub })
    .setProtectedHeader({ alg: "HS256" }).setSubject(sub).setIssuer("versehana")
    .setAudience("verseserver-flows").setIssuedAt().setExpirationTime("5m").sign(Buffer.from(secret));
  const one = await user("one"), two = await user("two");
  const headers = jwt => ({ "Content-Type": "application/json", Authorization: "Bearer " + jwt,
    "x-versehana-service-secret": secret });
  async function request(path, method = "GET", body, jwt = one) {
    const response = await http(base + "/api/v1/" + path, {
      method, body: JSON.stringify(body), headers: headers(jwt),
    });
    return { status: response.status, ...await response.json() };
  }
  const flows = "versehana/flows", path = flows + "/" + a.flowId;
  const admin = (url, method, body) => request("flows" + url, method, body, token);
  const item = "/" + a.flowId;
  const concurrent = fn => Promise.all(Array.from({ length: 8 }, fn));
  await t.test("authenticated catalogue, search, original metadata and editing", async () => {
    assert.equal((await http(base + "/api/v1/" + flows)).status, 401);
    assert.equal((await request(flows, "GET", undefined, token)).status, 401);
    assert.equal((await http(base + "/api/v1/" + flows, { headers: { "x-versehana-service-secret": secret } })).status, 401);
    const expired = await new SignJWT({ role: "USER", name: "Expired" }).setProtectedHeader({ alg: "HS256" })
      .setIssuer("versehana").setAudience("verseserver-flows").setSubject("one")
      .setIssuedAt(Math.floor(Date.now()/1000)-360).setExpirationTime("-60s").sign(Buffer.from(secret));
    assert.equal((await request(path + "/like", "PUT", undefined, expired)).status, 401);
    assert.equal((await request(path + "/like", "PUT", undefined, one + "x")).status, 401);
    const draft = await db.flow.create({ data: { title: "Draft", category: "GLOBAL",
      videoObjectKey: "draft.mp4", videoContentType: "video/mp4" } });
    assert.equal((await request(flows + "/" + draft.id)).status, 404);
    assert.equal((await request(flows + "/" + draft.id + "/comments", "POST", { body: "no" })).status, 404);
    assert.equal((await admin("/" + draft.id, "DELETE")).status, 409);
    assert.equal((await request("flows/analytics")).status, 401);
    assert.equal((await request("flows" + item, "DELETE")).status, 401);
    const start = statements.length;
    const list = await request(flows + "?search=Choir&limit=2");
    assert.equal(list.pagination.total, 2);
    assert(statements.length - start < 12);
    assert(!JSON.stringify(list).includes("ObjectKey"));
    assert.equal((await request(flows + "?category=NEPALI")).data[0].id, a.flowId);
    assert.equal((await admin("?search=River&limit=1&page=2&sort=oldest")).data.length, 1);
    for (const body of [{ title: " " }, { title: "x".repeat(161) }, { description: "x".repeat(5001) }]) {
      assert.equal((await admin(item, "PATCH", body)).status, 400);
    }
    assert.equal((await admin(item, "PATCH", { title: "Edited", description: "Notes" })).status, 200);
    const flow = (await request(path)).data;
    assert.equal(flow.title, "Edited");
    assert.equal(flow.description, "Notes");
    assert.equal(flow.song.title, song.title);
    assert.equal((await request(flows + "?search=edited")).pagination.total, 1);
    assert.equal(flow.views, 0);
  });
  await t.test("concurrent likes and authenticated comments", async () => {
    assert.equal((await request(path + "/like", "PUT", { userId: "two" })).status, 400);
    const results = await concurrent(() => request(path + "/like", "PUT"));
    assert(results.every(r => r.data.likes === 1));
    assert.equal((await request(path)).data.liked, true);
    assert.equal((await request(path, "GET", undefined, two)).data.liked, false);
    assert.equal((await request(path + "/like", "DELETE")).data.likes, 0);
    await request(path + "/like", "PUT");
    const url = path + "/comments";
    for (const body of [" ", "x".repeat(2001)]) assert.equal((await request(url, "POST", { body })).status, 400);
    const first = (await request(url, "POST", { body: "First" })).data;
    assert.equal((await request(url + "/" + first.id, "DELETE", undefined, two)).status, 404);
    assert.equal((await request(url + "/" + first.id, "DELETE")).status, 200);
    await request(url, "POST", { body: "Keep" });
    const second = (await request(url, "POST", { body: "Remove" })).data;
    assert.equal((await request(url + "?limit=1")).data[0].id, second.id);
    assert.equal((await admin("/comments?search=remove&flowId=" + a.flowId)).pagination.total, 1);
    assert.equal((await admin("/comments/" + second.id, "DELETE")).status, 200);
    assert.equal((await request(path)).data.comments, 1);
  });
  await t.test("media receipts, range delivery, duplicate views and analytics", async () => {
    await admin(item);
    assert.equal(await db.flowView.count(), 0);
    const { playbackUrl } = (await request(path + "/playback", "POST")).data;
    assert(!playbackUrl.includes(".mp4"));
    globalThis.fetch = async (url, options) => {
      assert(new URL(url).searchParams.has("X-Amz-Signature"));
      assert.equal(options.headers.Range, "bytes=0-2");
      return new Response("mp4", { status: 206 });
    };
    let receipt;
    try {
      const r = await http(base + playbackUrl, { headers: { ...headers(one), Range: "bytes=0-2" } });
      assert.equal(r.status, 206);
      assert.equal(await r.text(), "mp4");
      receipt = r.headers.get("x-view-receipt");
    } finally { globalThis.fetch = http; }
    const view = { receipt, watchedSeconds: 3 };
    assert.equal((await request(path + "/views", "POST", view)).status, 400);
    assert.equal((await request(path + "/views", "POST", view, two)).status, 404);
    await wait(3100);
    const results = await concurrent(() => request(path + "/views", "POST", view));
    assert.equal(results.filter(r => r.data.counted).length, 1);
    const ago = new Date(Date.now() - 10 * 86400000);
    await db.flowView.create({ data: { userId: "one", flowId: a.flowId, day: ago, createdAt: ago } });
    for (const range of ["7","30","90","lifetime"]) {
      const stats = (await admin("/analytics?range=" + range)).data;
      assert.equal(stats.views, range === "7" ? 1 : 2);
      assert.equal(stats.uniqueViewers, 1);
      assert.equal(stats.likes, 1);
      assert.equal(stats.comments, 1);
      assert.equal(stats.topViewed[0].id, a.flowId);
    }
    for (const sort of ["likes","views","comments"]) assert.equal((await admin("?sort=" + sort)).data[0].id, a.flowId);
    assert.equal((await admin(item)).data.uniqueViewers, 1);
  });
  await t.test("hide, moderate and restore", async () => {
    await db.flowRequest.update({ where: { id: a.requestId }, data: { requesterUserId: "one" } });
    const history = () => request("flow-requests/my-requests?requesterUserId=one");
    assert.equal((await history()).data[0].flow.id, a.flowId);
    const link = (await request(path + "/playback", "POST")).data.playbackUrl;
    assert.equal((await admin(item + "/archive", "PATCH")).status, 200);
    assert.equal((await history()).data[0].flow, null);
    assert.equal((await http(base + link, { headers: headers(one) })).status, 404);
    assert.equal((await request(flows)).pagination.total, 1);
    for (const [suffix, method, body] of [[""], ["/comments"], ["/comments","POST",{ body: "hidden" }],
      ["/like","PUT"], ["/playback","POST"]]) {
      assert.equal((await request(path + suffix, method, body)).status, 404);
    }
    assert.equal((await admin("?status=ARCHIVED")).data[0].id, a.flowId);
    assert.equal((await admin("/comments")).pagination.total, 1);
    assert.equal((await admin(item + "/restore", "PATCH")).status, 200);
    assert.equal((await request(path)).data.likes, 1);
  });
  await t.test("cascade, worker invalidation and preservation of production history", async () => {
    const job = await db.flowAiJob.findUniqueOrThrow({ where: { id: a.jobId } });
    const active = await db.flowAiJob.create({ data: {
      flowRequestId: a.requestId, attempt: 2, status: "DOWNLOADING", workerId: "stale",
      audioBucketName: "audio", audioObjectKey: "s", audioFilename: "s", audioContentType: "audio/mp3",
      audioFileSizeBytes: 3n, options: {}, idempotencyKey: "late",
    } });
    assert.equal((await admin(item, "DELETE")).data.cleanup, "retained");
    assert.equal((await request(path)).status, 404);
    for (const model of [db.flowLike, db.flowView, db.flowComment]) assert.equal(await model.count(), 0);
    assert.equal((await db.flowAiJob.findUniqueOrThrow({ where: { id: job.id } })).videoObjectKey, job.videoObjectKey);
    assert.equal((await db.flowAiJob.updateMany({ where: { id: active.id, workerId: "stale" },
      data: { status: "COMPLETED" } })).count, 0);
    assert(await db.song.findUnique({ where: { id: song.id } }));
    assert(await db.artist.findUnique({ where: { id: artist.id } }));
  });
  await t.test("shared objects, durable storage retries and upload replay", async () => {
    const { runCleanup } = await import("../apps/api/dist/modules/flow-catalogue/flow-cleanup.service.js");
    const objectKey = "admin-choice/sample.mp4";
    let fail = true, attempts = 0;
    flowVideoB2Client.send = async command => {
      if (command.constructor.name === "HeadObjectCommand") return { ContentLength: 3, ContentType: "video/mp4" };
      assert.equal(command.input.Key, objectKey);
      attempts++;
      if (fail) throw new Error("storage offline");
    };
    const create = () => admin("/admin-choice", "POST", { title: "Manual", objectKey, contentType: "video/mp4", fileSizeBytes: 3 });
    const first = await create(), second = await create();
    assert.equal((await admin("/" + first.data.id, "DELETE")).data.cleanup, "retained");
    assert.equal(attempts, 0);
    assert.equal((await admin("/" + second.data.id, "DELETE")).data.cleanup, "queued");
    for (let i=0; i<100 && !attempts; i++) await wait(20);
    assert.equal(attempts, 1);
    fail = false;
    await db.flowVideoCleanup.update({ where: { objectKey }, data: { nextAttemptAt: new Date(0) } });
    await Promise.all([runCleanup(), runCleanup()]);
    assert.equal(attempts, 2);
    assert((await db.flowVideoCleanup.findUnique({ where: { objectKey } })).deletedAt);
    assert.equal((await create()).status, 400);
  });
}
