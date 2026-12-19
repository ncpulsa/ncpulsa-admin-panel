-- Short-lived authentication OTP challenges for member login and registration.
-- Existing accounts, sessions, wallets, and PIN OTP records are not modified.
CREATE TABLE IF NOT EXISTS member_auth_otp_challenges (
  id TEXT PRIMARY KEY,
  flow TEXT NOT NULL CHECK (flow IN ('login','register')),
  identifier TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_member_auth_otp_identifier
  ON member_auth_otp_challenges(flow, identifier, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_member_auth_otp_expiry
  ON member_auth_otp_challenges(expires_at);

-- Database-level guard: at most one unused challenge per flow and identifier.
-- This also rejects concurrent requests that race after the D1 batch invalidation.
CREATE UNIQUE INDEX IF NOT EXISTS idx_member_auth_otp_one_active
  ON member_auth_otp_challenges(flow, identifier)
  WHERE used_at IS NULL;
