ALTER TABLE "Song" ADD COLUMN "lyrics" TEXT;

-- Preserve existing English lyrics as their own source text.
UPDATE "Song"
SET "lyrics" = "romanizedLyrics"
WHERE lower(coalesce("language", '')) IN ('en', 'english')
  AND "romanizedLyrics" IS NOT NULL;
