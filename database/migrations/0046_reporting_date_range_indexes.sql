-- Support inclusive UTC date-range scans used by admin reporting endpoints.
-- These indexes are intentionally limited to timestamp columns used for range filtering.
CREATE INDEX IF NOT EXISTS idx_transactions_created_at
  ON transactions(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_deposits_created_at
  ON deposits(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_commissions_created_at
  ON commissions(created_at DESC);
