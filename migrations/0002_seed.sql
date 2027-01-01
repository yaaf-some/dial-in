-- Curated recipes. Each one sits inside the v2 targets for its roast.
INSERT INTO recipes
  (id, slug, name, method, roast, dose_g, yield_g, time_s, temp_c, grind_note, tasting_notes, created_at)
VALUES
  ('everyday-51', 'everyday-51', 'Everyday Basket', 'espresso_51', 'medium', 15, 32, 28, 93, 'Fine, like powdered sugar with a little grit. The home-machine baseline.', 'Milk chocolate, hazelnut, soft orange', '2026-12-01T08:00:00.000Z'),
  ('night-shift-51', 'night-shift-51', 'Night Shift', 'espresso_51', 'medium_dark', 15, 29, 28, 91, 'One step coarser than a medium roast; darker beans shatter into more fines.', 'Cocoa, brown sugar, toasted walnut', '2026-12-01T08:00:00.000Z'),
  ('bright-side-58', 'bright-side-58', 'Bright Side', 'espresso_58', 'light', 18.5, 43, 28, 95, 'Very fine. Dense light beans need the extra surface and the longer ratio.', 'Apricot, black tea, lemon peel', '2026-12-01T08:00:00.000Z'),
  ('old-school-58', 'old-school-58', 'Old School Ristretto', 'espresso_58', 'dark', 19, 33, 26, 89, 'Medium-fine. Keep it short and cool so the roast stays sweet.', 'Dark chocolate, molasses, cedar', '2026-12-01T08:00:00.000Z'),
  ('slow-morning-aeropress', 'slow-morning-aeropress', 'Slow Morning', 'aeropress', 'light', 15, 235, 120, 94, 'Medium-fine, like table salt. Stir once, then press gently.', 'Jasmine, peach, raw honey', '2026-12-01T08:00:00.000Z'),
  ('desk-press-aeropress', 'desk-press-aeropress', 'Desk Press', 'aeropress', 'medium_dark', 16, 216, 105, 87, 'Medium, like coarse table salt. Cooler water keeps the bitterness down.', 'Caramel, almond, dried fig', '2026-12-01T08:00:00.000Z');

-- Sample shots, kept by the daily prune. score, engine_version and advice_summary are
-- what the engine returns for these inputs; seed.test.ts fails when they drift apart.
INSERT INTO shots
  (id, recipe_id, method, roast, dose_g, yield_g, time_s, temp_c, perceived_taste, engine_version, score, advice_summary, is_seeded, created_at)
VALUES
  ('seed-shot-1', 'everyday-51', 'espresso_51', 'medium', 15, 32, 28, 93, 'balanced', 'v1-stable', 100, 'Every number is on target, so change nothing.', 1, '2026-12-28T07:42:00.000Z'),
  ('seed-shot-2', 'everyday-51', 'espresso_51', 'medium', 15, 36, 21, 93, 'sour', 'v1-stable', 74, 'Stop the shot at about 32 g; a ratio of 1:2.4 tends to taste thin.', 1, '2026-12-28T07:31:00.000Z'),
  ('seed-shot-3', 'night-shift-51', 'espresso_51', 'medium_dark', 15, 31, 30, 94, 'bitter', 'v2-canary', 89, 'Lower the water to about 91 °C; 94 °C extracts too much.', 1, '2026-12-27T21:05:00.000Z'),
  ('seed-shot-4', 'bright-side-58', 'espresso_58', 'light', 18.5, 43, 28, 95, 'balanced', 'v2-canary', 100, 'Every number is on target, so change nothing.', 1, '2026-12-27T09:18:00.000Z'),
  ('seed-shot-5', 'bright-side-58', 'espresso_58', 'light', 18.5, 38, 27, 92, 'sour', 'v2-canary', 84, 'Let the shot run to about 43 g; a ratio of 1:2.1 tends to taste strong.', 1, '2026-12-27T09:06:00.000Z'),
  ('seed-shot-6', 'old-school-58', 'espresso_58', 'dark', 19, 30, 39, 90, 'astringent', 'v1-stable', 38, 'Let the shot run to about 39 g; a ratio of 1:1.6 tends to taste strong.', 1, '2026-12-26T15:24:00.000Z'),
  ('seed-shot-7', 'desk-press-aeropress', 'aeropress', 'medium_dark', 16, 216, 105, 87, 'balanced', 'v2-canary', 100, 'Every number is on target, so change nothing.', 1, '2026-12-26T10:50:00.000Z'),
  ('seed-shot-8', 'slow-morning-aeropress', 'aeropress', 'light', 15, 235, 80, 94, 'hollow', 'v1-stable', 86, 'Steep for about 113 s; this brew was 33 s too short.', 1, '2026-12-25T08:12:00.000Z');
