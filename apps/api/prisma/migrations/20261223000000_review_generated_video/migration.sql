-- AlterTable
ALTER TABLE "FlowAiJob" ADD COLUMN     "reviewAccepted" BOOLEAN,
ADD COLUMN     "reviewReason" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedByAdminId" TEXT;

-- CreateIndex
CREATE INDEX "FlowAiJob_reviewedByAdminId_idx" ON "FlowAiJob"("reviewedByAdminId");

-- AddForeignKey
ALTER TABLE "FlowAiJob" ADD CONSTRAINT "FlowAiJob_reviewedByAdminId_fkey" FOREIGN KEY ("reviewedByAdminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
