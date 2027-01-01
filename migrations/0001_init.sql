CREATE TABLE recipes (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('espresso_51', 'espresso_58', 'aeropress')),
  roast TEXT NOT NULL CHECK (roast IN ('light', 'medium', 'medium_dark', 'dark')),
  dose_g REAL NOT NULL,
  yield_g REAL NOT NULL,
  time_s INTEGER NOT NULL,
  temp_c INTEGER NOT NULL,
  grind_note TEXT NOT NULL,
  tasting_notes TEXT NOT NULL,
  is_curated INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE shots (
  id TEXT PRIMARY KEY,
  recipe_id TEXT REFERENCES recipes(id) ON DELETE SET NULL,
  method TEXT NOT NULL CHECK (method IN ('espresso_51', 'espresso_58', 'aeropress')),
  roast TEXT NOT NULL CHECK (roast IN ('light', 'medium', 'medium_dark', 'dark')),
  dose_g REAL NOT NULL,
  yield_g REAL NOT NULL,
  time_s INTEGER NOT NULL,
  temp_c INTEGER NOT NULL,
  perceived_taste TEXT NOT NULL CHECK (perceived_taste IN ('sour', 'balanced', 'bitter', 'hollow', 'astringent')),
  engine_version TEXT NOT NULL, -- 'v1-stable' or 'v2-canary'
  score INTEGER NOT NULL,
  advice_summary TEXT NOT NULL,
  is_seeded INTEGER NOT NULL DEFAULT 0, -- 1 = protected from daily Cron prune
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_shots_created_at ON shots(created_at DESC);
