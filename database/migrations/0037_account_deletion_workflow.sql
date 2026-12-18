-- Account deletion requests and one-time email verification codes.
CREATE TABLE IF NOT EXISTS account_deletion_codes (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at TEXT NOT NULL,
 used_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_deletion_codes_user_created ON account_deletion_codes(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS account_deletion_requests (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, reason TEXT,
 status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN('requested','approved','rejected','completed')),
 admin_note TEXT, requested_at TEXT NOT NULL, reviewed_at TEXT, completed_at TEXT, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_status_date ON account_deletion_requests(status,requested_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_account_deletion_requests_one_open ON account_deletion_requests(user_id) WHERE status IN('requested','approved');
