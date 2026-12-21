CREATE TABLE IF NOT EXISTS admin_push_tokens (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL DEFAULT 'android' CHECK (platform IN ('android')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_push_tokens_admin
  ON admin_push_tokens(admin_id);

CREATE INDEX IF NOT EXISTS idx_admin_push_tokens_updated
  ON admin_push_tokens(updated_at);
