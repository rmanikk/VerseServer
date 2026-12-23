import { randomUUID } from "node:crypto";
import { GetObjectCommand } from "@aws-sdk/client-s3";

import {
  FlowAiJobStatus,
  FlowProductionStatus,
  FlowRequestStatus,
} from "../../generated/prisma/client.js";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { b2Client } from "../../services/b2-storage.service.js";
import {
  deleteFlowVideoObject,
  getFlowVideoObjectMetadata,
  uploadFlowVideoBuffer,
} from "../flow-videos/flow-video-storage.service.js";

const POLL_INTERVAL_MS = 5000;
const WORKER_ID = `verseserver-${randomUUID()}`;

type VerseAiJobResponse = {
  job_id?: string;
  status?: string;
  stage?: string;
  progress?: number;
  error?: string | { code?: string; message?: string } | null;
};

class WorkerStoppingError extends Error {
  constructor() {
    super("VerseAI worker is stopping.");
    this.name = "WorkerStoppingError";
  }
}

class WorkerLeaseLostError extends Error {
  constructor() {
    super("VerseAI worker no longer owns this job lease.");
    this.name = "WorkerLeaseLostError";
  }
}

function throwIfStopping(shouldStop: () => boolean): void {
  if (shouldStop()) throw new WorkerStoppingError();
}

async function renewLease(jobId: string): Promise<void> {
  const result = await prisma.flowAiJob.updateMany({
    where: {
      id: jobId,
      workerId: WORKER_ID,
      status: {
        in: [
          FlowAiJobStatus.SUBMITTING,
          FlowAiJobStatus.PROCESSING,
          FlowAiJobStatus.DOWNLOADING,
        ],
      },
    },
    data: {
      leaseExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
    },
  });

  if (result.count !== 1) {
    throw new WorkerLeaseLostError();
  }
}

async function releaseLease(jobId: string): Promise<void> {
  await prisma.flowAiJob.updateMany({
    where: {
      id: jobId,
      workerId: WORKER_ID,
      status: {
        in: [
          FlowAiJobStatus.SUBMITTING,
          FlowAiJobStatus.PROCESSING,
          FlowAiJobStatus.DOWNLOADING,
        ],
      },
    },
    data: {
      workerId: null,
      leaseExpiresAt: new Date(0),
    },
  });
}

function errorMessage(error: VerseAiJobResponse["error"]): string | null {
  if (typeof error === "string") return error;
  if (error && typeof error.message === "string") return error.message;
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function apiUrl(path: string): string {
  return `${env.VERSEAI_BASE_URL.replace(/\/+$/, "")}${path}`;
}

async function verseAiRequest(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  if (!env.VERSEAI_SERVICE_TOKEN) {
    throw new Error("VERSEAI_SERVICE_TOKEN is not configured.");
  }

  return fetch(apiUrl(path), {
    ...init,
    headers: {
      Authorization: `Bearer ${env.VERSEAI_SERVICE_TOKEN}`,
      ...init.headers,
    },
    signal: AbortSignal.timeout(env.VERSEAI_TIMEOUT_MS),
  });
}

async function getAudioBuffer(job: {
  audioBucketName: string;
  audioObjectKey: string;
  audioFileSizeBytes: bigint;
}): Promise<Buffer> {
  if (job.audioBucketName !== env.B2_BUCKET_NAME) {
    throw new Error("Audio job bucket does not match the configured music bucket.");
  }

  const result = await b2Client.send(
    new GetObjectCommand({
      Bucket: job.audioBucketName,
      Key: job.audioObjectKey,
    }),
  );

  if (!result.Body) {
    throw new Error("The source audio object has no readable body.");
  }

  const bytes = await result.Body.transformToByteArray();
  const buffer = Buffer.from(bytes);

  if (BigInt(buffer.length) !== job.audioFileSizeBytes) {
    throw new Error("Downloaded audio size does not match the saved audio snapshot.");
  }

  return buffer;
}

async function markJobFailed(jobId: string, message: string): Promise<void> {
  const safeMessage = message.slice(0, 4000);

  await prisma.$transaction(async (tx) => {
    const ownedJob = await tx.flowAiJob.findFirst({
      where: {
        id: jobId,
        workerId: WORKER_ID,
        leaseExpiresAt: { gt: new Date() },
        status: {
          in: [
            FlowAiJobStatus.SUBMITTING,
            FlowAiJobStatus.PROCESSING,
            FlowAiJobStatus.DOWNLOADING,
          ],
        },
      },
      select: { flowRequestId: true, attempt: true },
    });

    if (!ownedJob) return;

    const failed = await tx.flowAiJob.updateMany({
      where: {
        id: jobId,
        workerId: WORKER_ID,
        leaseExpiresAt: { gt: new Date() },
        status: {
          in: [
            FlowAiJobStatus.SUBMITTING,
            FlowAiJobStatus.PROCESSING,
            FlowAiJobStatus.DOWNLOADING,
          ],
        },
      },
      data: {
        status: FlowAiJobStatus.FAILED,
        stage: "failed",
        errorCode: "VERSEAI_WORKER_ERROR",
        errorMessage: safeMessage,
        workerId: null,
        leaseExpiresAt: null,
      },
    });

    if (failed.count !== 1) return;

    await tx.flowRequest.updateMany({
      where: {
        id: ownedJob.flowRequestId,
        aiJobs: { none: { attempt: { gt: ownedJob.attempt } } },
        status: FlowRequestStatus.APPROVED,
        productionStatus: FlowProductionStatus.IN_PRODUCTION,
      },
      data: { productionStatus: FlowProductionStatus.FAILED },
    });
  });
}

async function submitJob(job: {
  id: string;
  flowRequestId: string;
  idempotencyKey: string;
  audioFilename: string;
  audioContentType: string;
  audioBucketName: string;
  audioObjectKey: string;
  audioFileSizeBytes: bigint;
  options: unknown;
}, shouldStop: () => boolean): Promise<string> {
  throwIfStopping(shouldStop);
  await renewLease(job.id);

  const audio = await getAudioBuffer(job);
  throwIfStopping(shouldStop);
  const form = new FormData();

  form.append("request_id", job.flowRequestId);
  form.append("options", JSON.stringify(job.options));

  const audioCopy = new Uint8Array(audio).buffer as ArrayBuffer;
  form.append(
    "audio",
    new Blob([audioCopy], { type: job.audioContentType }),
    job.audioFilename,
  );

  // Deletion can revoke ownership while the audio is downloading.
  await renewLease(job.id);
  const response = await verseAiRequest("/v1/jobs", {
    method: "POST",
    headers: { "Idempotency-Key": job.idempotencyKey },
    body: form,
  });

  if (!response.ok) {
    throw new Error(`VerseAI job submission failed with HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as VerseAiJobResponse;
  if (!payload.job_id) {
    throw new Error("VerseAI submission response did not include job_id.");
  }

  throwIfStopping(shouldStop);
  await renewLease(job.id);

  const submitted = await prisma.flowAiJob.updateMany({
    where: {
      id: job.id,
      workerId: WORKER_ID,
      leaseExpiresAt: { gt: new Date() },
      status: FlowAiJobStatus.SUBMITTING,
    },
    data: {
      verseAiJobId: payload.job_id,
      status: FlowAiJobStatus.PROCESSING,
      stage: payload.status ?? "queued",
      progress: payload.progress ?? 0,
      submittedAt: new Date(),
      leaseExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
    },
  });

  if (submitted.count !== 1) {
    throw new WorkerLeaseLostError();
  }

  return payload.job_id;
}

async function pollJob(jobId: string): Promise<VerseAiJobResponse> {
  const response = await verseAiRequest(
    `/v1/jobs/${encodeURIComponent(jobId)}`,
  );

  if (!response.ok) {
    throw new Error(`VerseAI job polling failed with HTTP ${response.status}.`);
  }

  return (await response.json()) as VerseAiJobResponse;
}

async function acknowledgeJob(verseAiJobId: string): Promise<void> {
  const response = await verseAiRequest(
    `/v1/jobs/${encodeURIComponent(verseAiJobId)}/acknowledge`,
    { method: "POST" },
  );

  if (!response.ok) {
    throw new Error(`VerseAI acknowledgement failed with HTTP ${response.status}.`);
  }
}

// A cancellation can commit while B2 is accepting the worker's upload.
// Only remove this attempt's unlinked video from the dedicated Flow bucket.
async function cleanCancelledUpload(jobId: string, objectKey: string) {
  if (env.B2_FLOWS_BUCKET_NAME === env.B2_BUCKET_NAME) return;
  const job = await prisma.flowAiJob.findUnique({
    where: { id: jobId },
    select: { status: true },
  });
  if (job?.status !== FlowAiJobStatus.CANCELLED) return;

  const [flow, attempt] = await Promise.all([
    prisma.flow.findFirst({ where: { videoObjectKey: objectKey }, select: { id: true } }),
    prisma.flowAiJob.findFirst({ where: { videoObjectKey: objectKey }, select: { id: true } }),
  ]);
  if (!flow && !attempt) await deleteFlowVideoObject(objectKey);
}

async function processJob(
  jobId: string,
  shouldStop: () => boolean,
): Promise<void> {
  const job = await prisma.flowAiJob.findUnique({ where: { id: jobId } });
  if (!job) return;

  let uploadedKey: string | undefined;
  try {
    throwIfStopping(shouldStop);

    let verseAiJobId = job.verseAiJobId;

    if (!verseAiJobId) {
      verseAiJobId = await submitJob(job, shouldStop);
    }

    while (true) {
      throwIfStopping(shouldStop);
      await renewLease(job.id);

      const status = await pollJob(verseAiJobId);
      throwIfStopping(shouldStop);
      await renewLease(job.id);

      const polled = await prisma.flowAiJob.updateMany({
        where: {
          id: job.id,
          workerId: WORKER_ID,
          leaseExpiresAt: { gt: new Date() },
          status: {
            in: [
              FlowAiJobStatus.SUBMITTING,
              FlowAiJobStatus.PROCESSING,
            ],
          },
        },
        data: {
          status: FlowAiJobStatus.PROCESSING,
          stage: status.stage ?? status.status ?? "processing",
          progress: Math.max(0, Math.min(100, status.progress ?? 0)),
          lastPolledAt: new Date(),
          leaseExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      });

      if (polled.count !== 1) {
        throw new WorkerLeaseLostError();
      }

      const normalized = status.status?.toUpperCase();

      if (normalized === "FAILED" || normalized === "CANCELLED") {
        throw new Error(
          errorMessage(status.error) ||
          `VerseAI job ${normalized.toLowerCase()}.`,
        );
      }

      if (normalized === "COMPLETED") break;

      if (normalized !== "QUEUED" && normalized !== "PROCESSING") {
        throw new Error(`VerseAI returned an unknown job status: ${status.status ?? "missing"}.`);
      }

      await sleep(POLL_INTERVAL_MS);
    }

    throwIfStopping(shouldStop);
    await renewLease(job.id);

    const downloading = await prisma.flowAiJob.updateMany({
      where: {
        id: job.id,
        workerId: WORKER_ID,
        leaseExpiresAt: { gt: new Date() },
        status: {
          in: [
            FlowAiJobStatus.SUBMITTING,
            FlowAiJobStatus.PROCESSING,
          ],
        },
      },
      data: {
        status: FlowAiJobStatus.DOWNLOADING,
        stage: "downloading",
        progress: 95,
        leaseExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    if (downloading.count !== 1) {
      throw new WorkerLeaseLostError();
    }

    const videoResponse = await verseAiRequest(
      `/v1/jobs/${encodeURIComponent(verseAiJobId)}/video`,
    );

    if (!videoResponse.ok) {
      throw new Error(`VerseAI video download failed with HTTP ${videoResponse.status}.`);
    }

    const contentType = videoResponse.headers.get("content-type")?.split(";")[0].trim();
    if (contentType !== "video/mp4") {
      throw new Error("VerseAI returned an unexpected video content type.");
    }

    const video = Buffer.from(await videoResponse.arrayBuffer());
    throwIfStopping(shouldStop);

    if (video.length === 0) {
      throw new Error("VerseAI returned an empty video.");
    }

    const objectKey = `flows/ai/${job.flowRequestId}/${job.id}.mp4`;

    throwIfStopping(shouldStop);
    await renewLease(job.id);

    await uploadFlowVideoBuffer({
      objectKey,
      body: video,
      contentType: "video/mp4",
    });
    uploadedKey = objectKey;

    throwIfStopping(shouldStop);
    await renewLease(job.id);

    const metadata = await getFlowVideoObjectMetadata(objectKey);
    if (
      !metadata ||
      metadata.contentLength !== video.length ||
      metadata.contentType?.split(";")[0].trim() !== "video/mp4"
    ) {
      throw new Error("Stored Flow video failed its storage verification.");
    }

    throwIfStopping(shouldStop);

    await prisma.$transaction(async (tx) => {
      // Lock the attempt before the request, as in review and cancellation.
      // Roll back the entire completion if this worker has been superseded.
      const completed = await tx.flowAiJob.updateMany({
        where: {
          id: job.id,
          workerId: WORKER_ID,
          leaseExpiresAt: { gt: new Date() },
          status: FlowAiJobStatus.DOWNLOADING,
          reviewAccepted: null,
        },
        data: {
          status: FlowAiJobStatus.COMPLETED,
          stage: "completed",
          progress: 100,
          videoObjectKey: objectKey,
          videoContentType: "video/mp4",
          videoFileSizeBytes: BigInt(video.length),
          completedAt: new Date(),
          workerId: null,
          leaseExpiresAt: null,
        },
      });

      if (completed.count !== 1) {
        throw new WorkerLeaseLostError();
      }

      const advanced = await tx.flowRequest.updateMany({
        where: {
          id: job.flowRequestId,
          status: FlowRequestStatus.APPROVED,
          productionStatus: FlowProductionStatus.IN_PRODUCTION,
          aiJobs: { none: { attempt: { gt: job.attempt } } },
        },
        data: { productionStatus: FlowProductionStatus.READY_FOR_REVIEW },
      });
      if (advanced.count !== 1) throw new WorkerLeaseLostError();

      const flowUpdated = await tx.flow.updateMany({
        where: { flowRequestId: job.flowRequestId, status: "DRAFT" },
        data: {
          videoObjectKey: objectKey,
          videoDurationSeconds: job.videoDurationSeconds,
          videoContentType: "video/mp4",
          videoFileSizeBytes: BigInt(video.length),
        },
      });

      if (flowUpdated.count !== 1) {
        throw new Error("The Flow record was not available for the completed video.");
      }
    });

    try {
      await acknowledgeJob(verseAiJobId);
      await prisma.flowAiJob.update({
        where: { id: job.id },
        data: { acknowledgedAt: new Date() },
      });
    } catch (error) {
      console.error("VerseAI acknowledgement will need retry:", error);
    }

    console.log(`VerseAI job ${job.id} is ready for admin review.`);
  } catch (error) {
    if (uploadedKey) {
      await cleanCancelledUpload(job.id, uploadedKey).catch((cleanupError) => {
        console.error("Could not clean up cancelled Flow upload", job.id, cleanupError);
      });
    }

    if (error instanceof WorkerStoppingError) {
      await releaseLease(job.id);
      console.log(`VerseAI job ${job.id} paused for worker shutdown.`);
      return;
    }

    if (error instanceof WorkerLeaseLostError) {
      console.warn(`VerseAI job ${job.id} lost its lease or was cancelled.`);
      return;
    }

    const message = error instanceof Error ? error.message : "Unknown worker error";
    console.error(`VerseAI job ${job.id} failed:`, message);
    await markJobFailed(job.id, message);
  }
}

async function processNextPendingJob(
  shouldStop: () => boolean,
): Promise<boolean> {
  const now = new Date();

  const candidate = await prisma.flowAiJob.findFirst({
    where: {
      OR: [
        { status: FlowAiJobStatus.PENDING },
        {
          status: {
            in: [
              FlowAiJobStatus.SUBMITTING,
              FlowAiJobStatus.PROCESSING,
              FlowAiJobStatus.DOWNLOADING,
            ],
          },
          leaseExpiresAt: { lt: now },
        },
      ],
    },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  if (!candidate || shouldStop()) return false;

  const claimed = await prisma.flowAiJob.updateMany({
    where: {
      id: candidate.id,
      OR: [
        { status: FlowAiJobStatus.PENDING },
        {
          status: {
            in: [
              FlowAiJobStatus.SUBMITTING,
              FlowAiJobStatus.PROCESSING,
              FlowAiJobStatus.DOWNLOADING,
            ],
          },
          leaseExpiresAt: { lt: now },
        },
      ],
    },
    data: {
      status: FlowAiJobStatus.SUBMITTING,
      stage: "resuming",
      workerId: WORKER_ID,
      leaseExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
    },
  });

  if (claimed.count !== 1) return false;

  await processJob(candidate.id, shouldStop);
  return true;
}

async function retryAcknowledgements(): Promise<void> {
  const jobs = await prisma.flowAiJob.findMany({
    where: {
      status: FlowAiJobStatus.COMPLETED,
      acknowledgedAt: null,
      verseAiJobId: { not: null },
    },
    take: 5,
    orderBy: { completedAt: "asc" },
    select: { id: true, verseAiJobId: true },
  });

  for (const job of jobs) {
    if (!job.verseAiJobId) continue;

    try {
      await acknowledgeJob(job.verseAiJobId);
      await prisma.flowAiJob.update({
        where: { id: job.id },
        data: { acknowledgedAt: new Date() },
      });
    } catch (error) {
      console.error(`Acknowledgement retry failed for ${job.id}:`, error);
    }
  }
}

export function startVerseAiProductionWorker(): () => Promise<void> {
  let stopping = false;

  const run = async () => {
    console.log(`VerseAI production worker started (${WORKER_ID}).`);

    while (!stopping) {
      try {
        await retryAcknowledgements();
        const processed = await processNextPendingJob(() => stopping);
        if (!processed && !stopping) await sleep(POLL_INTERVAL_MS);
      } catch (error) {
        console.error("VerseAI worker loop error:", error);
        await sleep(POLL_INTERVAL_MS);
      }
    }

    console.log("VerseAI production worker stopped.");
  };

  const finished = run();

  return async () => {
    stopping = true;
    await finished;
  };
}
