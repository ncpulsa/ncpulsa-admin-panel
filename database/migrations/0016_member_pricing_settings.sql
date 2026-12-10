-- Persistent member-level profit settings for prepaid and postpaid products.
-- NULL means keep the existing product/price-rule margin until the member configures it.
CREATE TABLE IF NOT EXISTS member_pricing_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  prepaid_profit INTEGER,
  postpaid_profit INTEGER,
  updated_at TEXT NOT NULL
);
