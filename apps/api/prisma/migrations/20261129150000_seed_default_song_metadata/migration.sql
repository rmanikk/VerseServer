INSERT INTO "Genre" ("id", "name", "slug") VALUES
  ('seed_genre_pop', 'Pop', 'pop'),
  ('seed_genre_rock', 'Rock', 'rock'),
  ('seed_genre_hip_hop', 'Hip-Hop', 'hip-hop'),
  ('seed_genre_rnb', 'R&B', 'r-and-b'),
  ('seed_genre_folk', 'Folk', 'folk'),
  ('seed_genre_indie', 'Indie', 'indie'),
  ('seed_genre_electronic', 'Electronic', 'electronic'),
  ('seed_genre_classical', 'Classical', 'classical'),
  ('seed_genre_jazz', 'Jazz', 'jazz'),
  ('seed_genre_soul', 'Soul', 'soul'),
  ('seed_genre_acoustic', 'Acoustic', 'acoustic'),
  ('seed_genre_alternative', 'Alternative', 'alternative'),
  ('seed_genre_country', 'Country', 'country'),
  ('seed_genre_metal', 'Metal', 'metal'),
  ('seed_genre_reggae', 'Reggae', 'reggae'),
  ('seed_genre_traditional', 'Traditional', 'traditional')
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "Mood" ("id", "name", "slug") VALUES
  ('seed_mood_happy', 'Happy', 'happy'),
  ('seed_mood_sad', 'Sad', 'sad'),
  ('seed_mood_calm', 'Calm', 'calm'),
  ('seed_mood_romantic', 'Romantic', 'romantic'),
  ('seed_mood_energetic', 'Energetic', 'energetic'),
  ('seed_mood_melancholic', 'Melancholic', 'melancholic'),
  ('seed_mood_peaceful', 'Peaceful', 'peaceful'),
  ('seed_mood_motivational', 'Motivational', 'motivational'),
  ('seed_mood_nostalgic', 'Nostalgic', 'nostalgic'),
  ('seed_mood_dreamy', 'Dreamy', 'dreamy'),
  ('seed_mood_focus', 'Focus', 'focus'),
  ('seed_mood_party', 'Party', 'party'),
  ('seed_mood_spiritual', 'Spiritual', 'spiritual'),
  ('seed_mood_hopeful', 'Hopeful', 'hopeful')
ON CONFLICT ("slug") DO NOTHING;
