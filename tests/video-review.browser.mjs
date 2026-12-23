// Optional suite for flow-review.test.mjs. Requires ffmpeg, playwright-core
// (locally or via NODE_PATH), and CHROMIUM_PATH or Playwright's Chromium.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { setTimeout as wait } from "node:timers/promises";

export async function browserChecks({ base, token, target, db }) {
  const { chromium } = createRequire(import.meta.url)("playwright-core");
  const clip = execFileSync("ffmpeg", [
    "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=180x320:rate=12",
    "-t", "4", "-c:v", "libvpx-vp9", "-threads", "2", "-deadline", "realtime",
    "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1",
  ]);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ acceptDownloads: true });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(value => sessionStorage.setItem("verseserver_admin_token", value), token);
    let listFailures = 2;
    let expire = false;
    let mediaRequests = 0;
    await page.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.hostname.endsWith("storage.invalid")) {
        assert(url.searchParams.has("X-Amz-Signature"));
        mediaRequests++;
        if (expire) return route.fulfill({ status: 403 });
        const disposition = url.searchParams.get("response-content-disposition");
        const start = Number(request.headers().range?.match(/bytes=(\d+)/)?.[1] || 0);
        const headers = { "Content-Disposition": disposition, "Accept-Ranges": "bytes" };
        if (request.headers().range) headers["Content-Range"] = `bytes ${start}-${clip.length - 1}/${clip.length}`;
        return route.fulfill({ body: clip.subarray(start), contentType: "video/mp4",
          status: request.headers().range ? 206 : 200, headers });
      }
      if (url.pathname.startsWith("/api/")) {
        if (url.pathname.endsWith("/ready-for-review") && listFailures) {
          await wait(350);
          listFailures--;
          if (!listFailures) return route.fulfill({ json: { success: true, data: [] } });
          return route.fulfill({ status: 500, json: { success: false, message: "Review unavailable" } });
        }
        const response = await route.fetch({ url: base + url.pathname + url.search });
        return route.fulfill({ response });
      }
      if (url.pathname === "/" || /^\/(assets\/[^/]+|favicon.svg)$/.test(url.pathname)) {
        return route.fulfill({ path: "apps/dashboard/dist" + (url.pathname === "/" ? "/index.html" : url.pathname) });
      }
      return route.abort();
    });
    const btn = name => page.getByRole("button", { name, exact: true });
    const row = category => page.locator("button.vr-row").filter({ hasText: category });
    const text = value => page.getByText(value, { exact: true }).first().waitFor();
    const player = page.locator(".vr-stage video");
    await page.goto("http://localhost:5000/#ready-for-review");
    await page.locator(".vr-skeleton").waitFor();
    await page.getByRole("alert").filter({ hasText: "Review unavailable" }).waitFor();
    await btn("Try again").click();
    await page.getByRole("alert").filter({ hasText: "Review data is incomplete" }).waitFor();
    await btn("Try again").click();
    await text("2 videos");
    await row("GLOBAL").getByText("0:04").waitFor();
    assert.match(await row("GLOBAL").innerText(), /River Glass/);
    assert.match(await row("GLOBAL").innerText(), /Sky Choir/);
    assert.match(await row("GLOBAL").innerText(), /2026/);
    assert.equal(await page.locator("video").evaluateAll(nodes => nodes.every(v => v.paused)), true);
    assert.equal(await page.locator(".vr-category").first().textContent(), "NEPALI");
    await page.getByLabel("Sort by completion date").selectOption("oldest");
    await page.waitForFunction(() => document.querySelector(".vr-category")?.textContent === "GLOBAL");
    await btn("GLOBAL").click();
    await text("1 video");
    const search = page.getByLabel("Search songs or artists");
    await search.fill("missing");
    await text("No matching videos");
    await search.fill("choir");
    await text("1 video");
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await page.locator(".vr-page").evaluate(e => e.scrollWidth <= e.clientWidth));
    await row("GLOBAL").click();
    await btn("Accept").waitFor();
    assert(await page.locator(".vr-dialog").evaluate(e => e.scrollWidth <= e.clientWidth));
    await page.setViewportSize({ width: 1280, height: 800 });
    assert(page.url().includes(target.jobId));
    assert.equal(await player.count(), 1);
    await player.evaluate(async v => {
      await v.play();
      await new Promise(resolve => v.addEventListener("timeupdate", resolve, { once: true }));
      v.pause();
      v.currentTime = 2;
    });
    await page.waitForFunction(() => {
      const v = document.querySelector(".vr-stage video");
      return !v.seeking && v.currentTime >= 2 && v.videoWidth / v.videoHeight === 9 / 16
        && v.controls && v.src.includes("GLOBAL.mp4") && getComputedStyle(v).objectFit === "contain";
    });
    const [download] = await Promise.all([page.waitForEvent("download"), btn("Download original MP4").click()]);
    assert((await readFile(await download.path())).equals(clip));
    await page.goBack();
    await player.waitFor({ state: "detached" });
    expire = true;
    await page.goForward();
    await btn("Reload video").waitFor();
    const previous = mediaRequests;
    expire = false;
    await btn("Reload video").click();
    await btn("Accept").waitFor();
    assert(mediaRequests > previous);
    await btn("Reject").click();
    await page.getByLabel("Rejection reason").fill("  ");
    assert(await btn("Send for revision").isDisabled());
    await btn("Cancel").click();
    await btn("Accept").click();
    await btn("Confirm acceptance").click();
    await text("Video accepted. Open Approved to publish it.");
    await page.getByRole("button", { name: /Approved 1/ }).click();
    await row("GLOBAL").click();
    await page.reload();
    await btn("Publish").click();
    const title = page.getByLabel("Video Title", { exact: true });
    assert.equal(await title.inputValue(), "River Glass");
    await title.fill("   ");
    assert(await btn("Confirm publication").isDisabled());
    await title.fill("Night edition");
    await page.getByLabel("Description (optional)").fill("Published description");
    await btn("Confirm publication").click();
    await text("Video published successfully.");
    await db.flowComment.create({ data: { flowId: target.flowId, body: "Review this message",
      displayName: "Listener", userId: "listener" } });
    await btn("Published Flows").click();
    await page.getByLabel("Analytics range").selectOption("7");
    await page.getByLabel("Search Flows").fill("Night");
    await page.getByLabel("Sort Flows").selectOption("comments");
    await text("1 item");
    await text("Night edition");
    await text("Published description");
    await row("GLOBAL").click();
    await page.waitForFunction(() => document.querySelector(".vr-stage video")?.videoWidth === 180);
    await text("River Glass");
    await btn("Manage comments").click();
    await page.getByLabel("Search comments").fill("Review this");
    await text("Review this message");
    page.on("dialog", dialog => dialog.accept());
    await btn("Delete comment").click();
    await text("Comment deleted.");
    await text("No matching comments.");
    await btn("Catalogue").click();
    await row("GLOBAL").click();
    await btn("Edit details").click();
    await page.locator(".published-modal input").fill("Night mix");
    await btn("Save changes").click();
    await row("Night mix").waitFor();
    await btn("Hide Night mix").click();
    await text("Flow hidden.");
    await btn("Hidden").click();
    await btn("Restore Night mix").click();
    await text("Flow restored.");
    await btn("Visible").click();
    await row("Night mix").waitFor();
    await page.setViewportSize({ width: 390, height: 820 });
    assert(await page.locator(".published-flows").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.setViewportSize({ width: 1280, height: 800 });
    await btn("Delete Night mix").click();
    await text("Flow permanently deleted.");
    await text("No matching visible Flows");
    await btn("Ready for Review").click();
    await row("NEPALI").click();
    await btn("Reject").click();
    await page.getByLabel("Rejection reason").fill("Correct the final line");
    await btn("Send for revision").click();
    await text("Video returned to production for revision.");
    await text("No videos awaiting review");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
