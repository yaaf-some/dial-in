-- The advice now follows the taste, so two sample shots answer differently. Their numbers
-- and scores are unchanged. seed.test.ts checks them against the engine.
UPDATE shots SET advice_summary = 'Grind a touch finer and aim for 29 s; the shot ran 8 s fast.'
  WHERE id = 'seed-shot-2' AND is_seeded = 1;
UPDATE shots SET advice_summary = 'Grind clearly coarser and aim for 27 s; the shot ran 12 s slow.'
  WHERE id = 'seed-shot-6' AND is_seeded = 1;
