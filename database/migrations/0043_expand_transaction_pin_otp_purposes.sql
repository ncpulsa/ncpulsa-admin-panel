-- Expand transaction PIN OTP purposes to match the existing backend flows.
-- Rebuild only the OTP challenge table and copy every row unchanged.
-- No users, PIN hashes, wallet balances, transactions, or identity records are modified.

CREATE TABLE member_transaction_pin_otps_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('setup', 'reset', 'setup_email', 'reset_email', 'disable')),
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  used_at TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO member_transaction_pin_otps_new
  (id, user_id, purpose, code_hash, expires_at, attempts, used_at, created_at)
SELECT id, user_id, purpose, code_hash, expires_at, attempts, used_at, created_at
FROM member_transaction_pin_otps;

DROP TABLE member_transaction_pin_otps;
ALTER TABLE member_transaction_pin_otps_new RENAME TO member_transaction_pin_otps;

CREATE INDEX IF NOT EXISTS idx_member_transaction_pin_otps_user
  ON member_transaction_pin_otps(user_id, created_at DESC);
