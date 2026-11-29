/*
  Warnings:

  - You are about to drop the column `albumId` on the `Song` table. All the data in the column will be lost.
  - You are about to drop the `Album` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `AlbumArtist` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "AlbumArtist" DROP CONSTRAINT "AlbumArtist_albumId_fkey";

-- DropForeignKey
ALTER TABLE "AlbumArtist" DROP CONSTRAINT "AlbumArtist_artistId_fkey";

-- DropForeignKey
ALTER TABLE "Song" DROP CONSTRAINT "Song_albumId_fkey";

-- DropIndex
DROP INDEX "Song_albumId_idx";

-- AlterTable
ALTER TABLE "Song" DROP COLUMN "albumId";

-- DropTable
DROP TABLE "Album";

-- DropTable
DROP TABLE "AlbumArtist";

-- DropEnum
DROP TYPE "AlbumStatus";
