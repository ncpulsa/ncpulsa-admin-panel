-- Server-authoritative cashier shifts. Additive only; NOT applied to any database.
-- Existing member transaction tables and balances are untouched.
INSERT OR IGNORE INTO permissions(id,code,description)
VALUES('p-cashier-shift-manage','cashier.shift.manage','Membuka, menutup, dan melihat shift kasir milik sendiri');

INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT 'role-cashier',id FROM permissions WHERE code='cashier.shift.manage';

CREATE TABLE IF NOT EXISTS cashier_shifts (
  id TEXT PRIMARY KEY,
  cashier_admin_id TEXT NOT NULL REFERENCES admins(id),
  opening_cash INTEGER NOT NULL CHECK(opening_cash >= 0),
  closing_cash INTEGER CHECK(closing_cash IS NULL OR closing_cash >= 0),
  expected_cash INTEGER CHECK(expected_cash IS NULL OR expected_cash >= 0),
  cash_difference INTEGER,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
  opened_at TEXT NOT NULL,
  closed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK((status='open' AND closed_at IS NULL AND closing_cash IS NULL) OR
        (status='closed' AND closed_at IS NOT NULL AND closing_cash IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cashier_shifts_one_open_per_cashier
  ON cashier_shifts(cashier_admin_id) WHERE status='open';
CREATE INDEX IF NOT EXISTS idx_cashier_shifts_owner_date
  ON cashier_shifts(cashier_admin_id, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_cashier_shifts_status_date
  ON cashier_shifts(status, opened_at DESC);

ALTER TABLE cashier_sales ADD COLUMN shift_id TEXT REFERENCES cashier_shifts(id);
CREATE INDEX IF NOT EXISTS idx_cashier_sales_shift_status
  ON cashier_sales(shift_id, status, payment_method);
