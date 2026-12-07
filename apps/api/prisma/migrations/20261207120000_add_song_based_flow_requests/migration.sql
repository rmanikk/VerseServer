-- Allow admin-created Flow requests to reference an existing catalogue song.
ALTER TABLE "FlowRequest"
  ALTER COLUMN "youtubeUrl" DROP NOT NULL;

ALTER TABLE "FlowRequest"
  ADD COLUMN "songId" TEXT;

CREATE INDEX "FlowRequest_songId_idx"
  ON "FlowRequest"("songId");

ALTER TABLE "FlowRequest"
  ADD CONSTRAINT "FlowRequest_songId_fkey"
  FOREIGN KEY ("songId")
  REFERENCES "Song"("id")
  ON DELETE SET NULL
  ON UPDATE CASCADE;
