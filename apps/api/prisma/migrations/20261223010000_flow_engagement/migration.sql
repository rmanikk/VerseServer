-- CreateTable
CREATE TABLE "FlowLike" (
    "flowId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FlowLike_pkey" PRIMARY KEY ("flowId","userId")
);

-- CreateTable
CREATE TABLE "FlowComment" (
    "id" TEXT NOT NULL,
    "flowId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FlowComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FlowView" (
    "flowId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FlowView_pkey" PRIMARY KEY ("flowId","userId","day")
);

-- CreateTable
CREATE TABLE "FlowVideoCleanup" (
    "objectKey" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "FlowVideoCleanup_pkey" PRIMARY KEY ("objectKey")
);

-- CreateIndex
CREATE INDEX "FlowLike_createdAt_flowId_idx" ON "FlowLike"("createdAt", "flowId");

-- CreateIndex
CREATE INDEX "FlowLike_flowId_createdAt_idx" ON "FlowLike"("flowId", "createdAt");

-- CreateIndex
CREATE INDEX "FlowComment_createdAt_id_idx" ON "FlowComment"("createdAt", "id");

-- CreateIndex
CREATE INDEX "FlowComment_flowId_createdAt_id_idx" ON "FlowComment"("flowId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "FlowView_createdAt_flowId_idx" ON "FlowView"("createdAt", "flowId");

-- CreateIndex
CREATE INDEX "FlowView_flowId_createdAt_idx" ON "FlowView"("flowId", "createdAt");

-- CreateIndex
CREATE INDEX "FlowVideoCleanup_deletedAt_nextAttemptAt_idx" ON "FlowVideoCleanup"("deletedAt", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "FlowAiJob_videoObjectKey_idx" ON "FlowAiJob"("videoObjectKey");

-- CreateIndex
CREATE INDEX "Flow_status_publishedAt_id_idx" ON "Flow"("status", "publishedAt", "id");

-- CreateIndex
CREATE INDEX "Flow_videoObjectKey_idx" ON "Flow"("videoObjectKey");

-- AddForeignKey
ALTER TABLE "FlowLike" ADD CONSTRAINT "FlowLike_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES "Flow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlowComment" ADD CONSTRAINT "FlowComment_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES "Flow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlowView" ADD CONSTRAINT "FlowView_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES "Flow"("id") ON DELETE CASCADE ON UPDATE CASCADE;
