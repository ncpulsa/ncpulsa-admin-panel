-- Upgrade: business workflows, idempotency, price overrides and reconciliation.
ALTER TABLE transactions ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_idempotency ON transactions(idempotency_key) WHERE idempotency_key IS NOT NULL;
ALTER TABLE transactions ADD COLUMN provider_mode TEXT NOT NULL DEFAULT 'development';
ALTER TABLE transactions ADD COLUMN initiated_by_admin_id TEXT REFERENCES admins(id);
ALTER TABLE deposits ADD COLUMN reference_code TEXT;
ALTER TABLE deposits ADD COLUMN updated_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_reference ON deposits(reference_code) WHERE reference_code IS NOT NULL;
ALTER TABLE promotions ADD COLUMN description TEXT;
ALTER TABLE promotions ADD COLUMN product_ids_json TEXT;
CREATE TABLE IF NOT EXISTS promotion_redemptions(
 id TEXT PRIMARY KEY, promotion_id TEXT NOT NULL REFERENCES promotions(id), user_id TEXT NOT NULL REFERENCES users(id), transaction_id TEXT NOT NULL REFERENCES transactions(id), discount_amount INTEGER NOT NULL CHECK(discount_amount>=0), created_at TEXT NOT NULL,
 UNIQUE(promotion_id,transaction_id)
);
CREATE TABLE IF NOT EXISTS commission_withdrawals(
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), amount INTEGER NOT NULL CHECK(amount>0), status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','approved','rejected','paid')), admin_note TEXT, created_at TEXT NOT NULL, reviewed_at TEXT
);
CREATE TABLE IF NOT EXISTS price_history(
 id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id), user_id TEXT REFERENCES users(id), old_price INTEGER, new_price INTEGER NOT NULL, source TEXT NOT NULL, changed_by TEXT REFERENCES admins(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS transaction_status_history(
 id TEXT PRIMARY KEY, transaction_id TEXT NOT NULL REFERENCES transactions(id), old_status TEXT, new_status TEXT NOT NULL, source TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scheduled_jobs(
 id TEXT PRIMARY KEY, job_type TEXT NOT NULL, schedule TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)), config_json TEXT, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_commissions_user_status ON commissions(user_id,status,created_at DESC);
ALTER TABLE products ADD COLUMN provider_active INTEGER NOT NULL DEFAULT 1 CHECK(provider_active IN(0,1));
ALTER TABLE products ADD COLUMN provider_stock INTEGER;
ALTER TABLE products ADD COLUMN provider_unlimited_stock INTEGER NOT NULL DEFAULT 1 CHECK(provider_unlimited_stock IN(0,1));
ALTER TABLE products ADD COLUMN provider_description TEXT;
ALTER TABLE price_history ADD COLUMN price_kind TEXT NOT NULL DEFAULT 'selling' CHECK(price_kind IN('cost','selling'));
