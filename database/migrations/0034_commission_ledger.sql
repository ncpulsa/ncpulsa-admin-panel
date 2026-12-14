-- Permanent commission accounting ledger.
-- Schema-only: does not backfill legacy commissions, create wallet entries,
-- or change any existing wallet/commission balances.
-- Writes must remain atomic and idempotent with transaction settlement.

CREATE TABLE IF NOT EXISTS commission_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('earned', 'redeemed', 'adjustment')),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  note TEXT,
  created_at TEXT NOT NULL,
  CHECK (
    (entry_type = 'earned' AND amount > 0) OR
    (entry_type = 'redeemed' AND amount < 0) OR
    (entry_type = 'adjustment' AND amount <> 0)
  )
);

-- Intentionally no foreign key: transaction cleanup must not erase
-- permanent commission accounting history.
CREATE INDEX IF NOT EXISTS idx_commission_ledger_user_created
  ON commission_ledger(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_commission_ledger_reference
  ON commission_ledger(reference_type, reference_id);

CREATE INDEX IF NOT EXISTS idx_commission_ledger_user_type
  ON commission_ledger(user_id, entry_type, created_at DESC);
