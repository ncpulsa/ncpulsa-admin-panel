-- Store a compact full provider catalogue response from the scheduled five-minute fetch.
-- The admin's manual import consumes this cache and does not call Digiflazz twice.
CREATE TABLE IF NOT EXISTS provider_catalog_snapshots (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  catalog_json TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
