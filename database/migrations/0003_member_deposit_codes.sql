-- Member deposit requests with server-generated transfer codes.
-- Existing deposits remain intact; legacy rows keep NULL for the new fields.
ALTER TABLE deposits ADD COLUMN base_amount INTEGER;
ALTER TABLE deposits ADD COLUMN unique_code TEXT;
ALTER TABLE deposits ADD COLUMN expires_at TEXT;
CREATE INDEX IF NOT EXISTS idx_deposits_user_created ON deposits(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deposits_code_status_expiry ON deposits(unique_code, status, expires_at);
