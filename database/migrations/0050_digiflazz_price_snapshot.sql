-- Store the latest verified Digiflazz price list as one compact row.
-- The Worker refreshes it in the background every five minutes, avoiding hundreds of D1 row writes per poll.
CREATE TABLE IF NOT EXISTS provider_price_snapshots (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  prices_json TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
