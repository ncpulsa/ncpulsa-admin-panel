-- Mark Play Store review accounts explicitly so the API can enforce read-only access.
ALTER TABLE users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0 CHECK(is_demo IN (0,1));
CREATE INDEX IF NOT EXISTS idx_users_demo_status ON users(is_demo,status);
