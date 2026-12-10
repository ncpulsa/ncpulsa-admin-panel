-- Indexes for member referral and commission withdrawal queries.
CREATE INDEX IF NOT EXISTS idx_users_upline_created
  ON users(upline_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_commission_withdrawals_user_created
  ON commission_withdrawals(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_commission_withdrawals_status_created
  ON commission_withdrawals(status, created_at DESC);
