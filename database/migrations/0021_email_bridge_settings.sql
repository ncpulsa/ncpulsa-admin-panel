CREATE TABLE IF NOT EXISTS email_bridge_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  bridge_url TEXT NOT NULL,
  smtp_user TEXT NOT NULL,
  smtp_password_encrypted TEXT NOT NULL,
  bridge_secret_encrypted TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
