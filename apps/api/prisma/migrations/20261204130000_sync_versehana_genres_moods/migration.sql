-- Synchronize selectable metadata with the original VerseHana catalogue.
-- Existing records and song/artist relationships are preserved.

INSERT INTO "Genre" ("id", "name", "slug", "description") VALUES
  ('versehana_genre_electronic', 'Electronic', 'electronic', NULL),
  ('versehana_genre_hip_hop', 'Hip Hop', 'hip-hop', NULL),
  ('versehana_genre_pop', 'Pop', 'pop', NULL),
  ('versehana_genre_rock', 'Rock', 'rock', NULL),
  ('versehana_genre_rnb', 'R&B', 'r-and-b', NULL),
  ('versehana_genre_jazz', 'Jazz', 'jazz', NULL),
  ('versehana_genre_classical', 'Classical', 'classical', NULL),
  ('versehana_genre_lo_fi', 'Lo-Fi', 'lo-fi', NULL),
  ('versehana_genre_metal', 'Metal', 'metal', NULL),
  ('versehana_genre_indie', 'Indie', 'indie', NULL)
ON CONFLICT ("slug") DO UPDATE SET
  "name" = EXCLUDED."name",
  "description" = NULL;

INSERT INTO "Mood" ("id", "name", "slug", "description") VALUES
  ('versehana_mood_happy', 'Happy', 'happy', NULL),
  ('versehana_mood_calm', 'Calm', 'calm', NULL),
  ('versehana_mood_rain', 'Rain', 'rain', NULL),
  ('versehana_mood_night', 'Night', 'night', NULL),
  ('versehana_mood_love', 'Love', 'love', NULL),
  ('versehana_mood_focus', 'Focus', 'focus', NULL),
  ('versehana_mood_party', 'Party', 'party', NULL),
  ('versehana_mood_sad', 'Sad', 'sad', NULL)
ON CONFLICT ("slug") DO UPDATE SET
  "name" = EXCLUDED."name",
  "description" = NULL;
