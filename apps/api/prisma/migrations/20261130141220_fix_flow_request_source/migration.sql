-- AlterTable
ALTER TABLE "FlowRequest" ADD COLUMN     "source" "FlowRequestSource" NOT NULL DEFAULT 'USER',
ALTER COLUMN "requesterUserId" DROP NOT NULL;
