-- CreateEnum
CREATE TYPE "FlowAiJobStatus" AS ENUM ('PENDING', 'SUBMITTING', 'PROCESSING', 'DOWNLOADING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "FlowAiJob" (
    "id" TEXT NOT NULL,
    "flowRequestId" TEXT NOT NULL,
    "parentJobId" TEXT,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "idempotencyKey" TEXT NOT NULL,
    "verseAiJobId" TEXT,
    "status" "FlowAiJobStatus" NOT NULL DEFAULT 'PENDING',
    "stage" TEXT NOT NULL DEFAULT 'pending',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "audioBucketName" TEXT NOT NULL,
    "audioObjectKey" TEXT NOT NULL,
    "audioFilename" TEXT NOT NULL,
    "audioContentType" TEXT NOT NULL,
    "audioFileSizeBytes" BIGINT NOT NULL,
    "options" JSONB NOT NULL,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "workerId" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "nextRetryAt" TIMESTAMP(3),
    "videoObjectKey" TEXT,
    "videoContentType" TEXT,
    "videoFileSizeBytes" BIGINT,
    "videoDurationSeconds" INTEGER,
    "submittedAt" TIMESTAMP(3),
    "lastPolledAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "acknowledgedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FlowAiJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FlowAiJob_idempotencyKey_key" ON "FlowAiJob"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "FlowAiJob_verseAiJobId_key" ON "FlowAiJob"("verseAiJobId");

-- CreateIndex
CREATE INDEX "FlowAiJob_status_nextRetryAt_idx" ON "FlowAiJob"("status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "FlowAiJob_leaseExpiresAt_idx" ON "FlowAiJob"("leaseExpiresAt");

-- CreateIndex
CREATE INDEX "FlowAiJob_flowRequestId_createdAt_idx" ON "FlowAiJob"("flowRequestId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FlowAiJob_flowRequestId_attempt_key" ON "FlowAiJob"("flowRequestId", "attempt");

-- AddForeignKey
ALTER TABLE "FlowAiJob" ADD CONSTRAINT "FlowAiJob_flowRequestId_fkey" FOREIGN KEY ("flowRequestId") REFERENCES "FlowRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlowAiJob" ADD CONSTRAINT "FlowAiJob_parentJobId_fkey" FOREIGN KEY ("parentJobId") REFERENCES "FlowAiJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
