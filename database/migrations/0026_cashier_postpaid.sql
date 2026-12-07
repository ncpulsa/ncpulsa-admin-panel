-- Dedicated postpaid inquiry snapshots for cashier POS. Additive and not applied automatically.
CREATE TABLE IF NOT EXISTS cashier_postpaid_inquiries (
  id TEXT PRIMARY KEY,
  cashier_admin_id TEXT NOT NULL REFERENCES admins(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  quote_id TEXT UNIQUE REFERENCES cashier_quotes(id),
  sale_id TEXT UNIQUE REFERENCES cashier_sales(id),
  provider_sku TEXT NOT NULL,
  destination TEXT NOT NULL,
  inquiry_ref TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK(status IN ('success','failed','pending','unknown','paid')),
  customer_name TEXT,
  bill_amount INTEGER,
  admin_fee INTEGER,
  total_amount INTEGER,
  provider_cost INTEGER,
  selling_price INTEGER,
  payment_method TEXT NOT NULL CHECK(payment_method IN ('cash','member_wallet')),
  member_id TEXT REFERENCES users(id),
  bill_period TEXT,
  tariff TEXT,
  provider_message TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cashier_postpaid_owner_date
  ON cashier_postpaid_inquiries(cashier_admin_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cashier_postpaid_status_expiry
  ON cashier_postpaid_inquiries(status, expires_at);
