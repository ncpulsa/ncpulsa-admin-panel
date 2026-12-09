CREATE TABLE IF NOT EXISTS google_drive_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  client_id TEXT NOT NULL,
  client_secret_encrypted TEXT NOT NULL,
  refresh_token_encrypted TEXT,
  google_email TEXT,
  folder_id TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS google_drive_oauth_states (
  state_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_google_drive_oauth_states_expiry
  ON google_drive_oauth_states(expires_at);
