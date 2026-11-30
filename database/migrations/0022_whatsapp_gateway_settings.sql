CREATE TABLE IF NOT EXISTS whatsapp_gateway_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  gateway_url TEXT NOT NULL,
  gateway_secret_encrypted TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
