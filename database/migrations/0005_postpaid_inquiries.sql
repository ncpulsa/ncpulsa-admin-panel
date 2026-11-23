-- Persist postpaid inquiry snapshots so payment uses the exact bill returned by Otomax.
CREATE TABLE IF NOT EXISTS postpaid_inquiries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  provider_sku TEXT NOT NULL,
  destination TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  inquiry_ref TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK(status IN ('success','failed','pending','unknown','paid','expired')),
  customer_name TEXT,
  bill_amount INTEGER,
  admin_fee INTEGER,
  total_amount INTEGER,
  provider_cost INTEGER,
  customer_amount INTEGER,
  raw_response TEXT,
  expires_at TEXT,
  paid_transaction_id TEXT REFERENCES transactions(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_postpaid_inquiries_user_date ON postpaid_inquiries(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_postpaid_inquiries_status_expiry ON postpaid_inquiries(status,expires_at);
