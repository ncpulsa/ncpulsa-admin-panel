-- One-time HMAC secret for member identity uniqueness. Encrypted with the Worker SESSION_SECRET.
-- The plaintext secret is never stored or returned by the API.
CREATE TABLE identity_security_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  secret_encrypted TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
