-- Additive cashier POS storage. This migration is intentionally NOT applied automatically.
-- It does not alter existing member transactions, wallet ledger, or provider tables.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS cashier_quotes (
  id TEXT PRIMARY KEY,
  cashier_admin_id TEXT NOT NULL REFERENCES admins(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  destination TEXT NOT NULL,
  selling_price INTEGER NOT NULL CHECK(selling_price > 0),
  cost_price INTEGER NOT NULL CHECK(cost_price >= 0),
  payment_method TEXT NOT NULL CHECK(payment_method IN ('cash','member_wallet')),
  member_id TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','consumed','expired','cancelled')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  consumed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_cashier_quotes_owner_date
  ON cashier_quotes(cashier_admin_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cashier_quotes_expiry
  ON cashier_quotes(status, expires_at);

CREATE TABLE IF NOT EXISTS cashier_sales (
  id TEXT PRIMARY KEY,
  cashier_admin_id TEXT NOT NULL REFERENCES admins(id),
  quote_id TEXT NOT NULL UNIQUE REFERENCES cashier_quotes(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  destination TEXT NOT NULL,
  payment_method TEXT NOT NULL CHECK(payment_method IN ('cash','member_wallet')),
  member_id TEXT REFERENCES users(id),
  selling_price INTEGER NOT NULL CHECK(selling_price > 0),
  cost_price INTEGER NOT NULL CHECK(cost_price >= 0),
  profit INTEGER NOT NULL,
  cash_received INTEGER CHECK(cash_received IS NULL OR cash_received >= 0),
  change_amount INTEGER NOT NULL DEFAULT 0 CHECK(change_amount >= 0),
  status TEXT NOT NULL DEFAULT 'created' CHECK(status IN ('created','queued','pending','success','failed','cancelled','unknown')),
  provider_ref TEXT UNIQUE,
  provider_serial TEXT,
  provider_message TEXT,
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(cashier_admin_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_cashier_sales_owner_date
  ON cashier_sales(cashier_admin_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cashier_sales_status_date
  ON cashier_sales(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cashier_sales_member_date
  ON cashier_sales(member_id, created_at DESC);

-- A challenge is created/approved by the member's authenticated session in a
-- separate member-facing flow. Cashier endpoints only receive an opaque token.
-- Token hashes are stored, never raw authorization tokens.
CREATE TABLE IF NOT EXISTS cashier_member_authorizations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  member_id TEXT NOT NULL REFERENCES users(id),
  quote_id TEXT NOT NULL REFERENCES cashier_quotes(id),
  amount INTEGER NOT NULL CHECK(amount > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','consumed','expired','revoked')),
  expires_at TEXT NOT NULL,
  approved_at TEXT,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cashier_member_auth_quote
  ON cashier_member_authorizations(quote_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_cashier_member_auth_member
  ON cashier_member_authorizations(member_id, created_at DESC);
