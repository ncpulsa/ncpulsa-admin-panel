-- H2H reseller credentials. Secrets are encrypted at rest and shown only once at creation.
CREATE TABLE IF NOT EXISTS h2h_api_credentials (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  api_key_prefix TEXT NOT NULL,
  api_key_hash TEXT NOT NULL UNIQUE,
  api_secret_encrypted TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','revoked')),
  webhook_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_h2h_credentials_status ON h2h_api_credentials(status);

CREATE TABLE IF NOT EXISTS h2h_reseller_prices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  selling_price INTEGER NOT NULL CHECK(selling_price>=0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id,product_id)
);
CREATE INDEX IF NOT EXISTS idx_h2h_prices_user ON h2h_reseller_prices(user_id,product_id);
