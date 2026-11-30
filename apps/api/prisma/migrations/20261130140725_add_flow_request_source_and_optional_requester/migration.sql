-- CreateEnum
CREATE TYPE "FlowRequestSource" AS ENUM ('USER', 'ADMIN');

-- AlterTable
ALTER TABLE "SongRequest" ADD COLUMN     "source" "FlowRequestSource" NOT NULL DEFAULT 'USER',
ALTER COLUMN "requesterUserId" DROP NOT NULL;
