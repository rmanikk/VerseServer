-- CreateEnum
CREATE TYPE "FlowCategory" AS ENUM ('GLOBAL', 'NEPALI', 'HINDI', 'ADMIN_CHOICE');

-- CreateEnum
CREATE TYPE "FlowRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "FlowProductionStatus" AS ENUM ('QUEUED', 'IN_PRODUCTION', 'READY_FOR_REVIEW', 'PUBLISHED', 'FAILED');

-- CreateEnum
CREATE TYPE "FlowStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "FlowRequest" (
    "id" TEXT NOT NULL,
    "requesterUserId" TEXT NOT NULL,
    "requestedTitle" TEXT NOT NULL,
    "requestedArtist" TEXT,
    "youtubeUrl" TEXT NOT NULL,
    "startSeconds" INTEGER,
    "endSeconds" INTEGER,
    "category" "FlowCategory" NOT NULL,
    "message" TEXT,
    "status" "FlowRequestStatus" NOT NULL DEFAULT 'PENDING',
    "productionStatus" "FlowProductionStatus",
    "adminNotes" TEXT,
    "responseMessage" TEXT,
    "reviewedByAdminId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FlowRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Flow" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" "FlowCategory" NOT NULL,
    "status" "FlowStatus" NOT NULL DEFAULT 'DRAFT',
    "songId" TEXT,
    "flowRequestId" TEXT,
    "startSeconds" INTEGER,
    "endSeconds" INTEGER,
    "videoObjectKey" TEXT,
    "videoContentType" TEXT,
    "videoFileSizeBytes" BIGINT,
    "videoDurationSeconds" INTEGER,
    "createdByAdminId" TEXT,
    "publishedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Flow_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FlowRequest_requesterUserId_createdAt_idx" ON "FlowRequest"("requesterUserId", "createdAt");

-- CreateIndex
CREATE INDEX "FlowRequest_status_createdAt_idx" ON "FlowRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "FlowRequest_productionStatus_createdAt_idx" ON "FlowRequest"("productionStatus", "createdAt");

-- CreateIndex
CREATE INDEX "FlowRequest_reviewedByAdminId_idx" ON "FlowRequest"("reviewedByAdminId");

-- CreateIndex
CREATE INDEX "FlowRequest_category_createdAt_idx" ON "FlowRequest"("category", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Flow_flowRequestId_key" ON "Flow"("flowRequestId");

-- CreateIndex
CREATE INDEX "Flow_category_status_createdAt_idx" ON "Flow"("category", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Flow_songId_idx" ON "Flow"("songId");

-- CreateIndex
CREATE INDEX "Flow_createdByAdminId_idx" ON "Flow"("createdByAdminId");

-- CreateIndex
CREATE INDEX "Flow_publishedAt_idx" ON "Flow"("publishedAt");

-- AddForeignKey
ALTER TABLE "FlowRequest" ADD CONSTRAINT "FlowRequest_reviewedByAdminId_fkey" FOREIGN KEY ("reviewedByAdminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Flow" ADD CONSTRAINT "Flow_songId_fkey" FOREIGN KEY ("songId") REFERENCES "Song"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Flow" ADD CONSTRAINT "Flow_flowRequestId_fkey" FOREIGN KEY ("flowRequestId") REFERENCES "FlowRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Flow" ADD CONSTRAINT "Flow_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
