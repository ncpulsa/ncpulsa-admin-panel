-- Runtime switch for Digiflazz real-money transactions.
-- Catalog synchronization remains independent and continues in Production catalog mode.
CREATE TABLE IF NOT EXISTS provider_runtime_settings (
  provider TEXT PRIMARY KEY,
  production_enabled INTEGER NOT NULL DEFAULT 0 CHECK (production_enabled IN (0, 1)),
  updated_by TEXT,
  updated_at TEXT NOT NULL
);

INSERT INTO provider_runtime_settings(provider, production_enabled, updated_by, updated_at)
VALUES ('digiflazz', 0, NULL, CURRENT_TIMESTAMP)
ON CONFLICT(provider) DO NOTHING;
