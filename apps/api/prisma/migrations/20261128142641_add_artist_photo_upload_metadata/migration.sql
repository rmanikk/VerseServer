-- AlterTable
ALTER TABLE "ArtistApplication" ADD COLUMN     "photoContentType" TEXT,
ADD COLUMN     "photoFileSizeBytes" BIGINT,
ADD COLUMN     "photoUploadKey" TEXT;
