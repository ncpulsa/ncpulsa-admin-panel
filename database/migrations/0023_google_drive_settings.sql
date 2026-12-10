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

CREATE TABLE IF NOT EXISTS identity_verifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  ktp_file_id TEXT NOT NULL,
  selfie_file_id TEXT NOT NULL,
  ktp_mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  selfie_mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  nik_encrypted TEXT,
  ktp_name_encrypted TEXT,
  ocr_status TEXT NOT NULL DEFAULT 'pending',
  ocr_confidence REAL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  admin_note TEXT,
  submitted_at TEXT NOT NULL,
  reviewed_at TEXT,
  reviewed_by TEXT,
  privacy_consent_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_identity_verifications_status
  ON identity_verifications(status, submitted_at DESC);
