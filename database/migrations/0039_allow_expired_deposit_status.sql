-- Allow the existing automatic 24-hour deposit expiry workflow to use status='expired'.
-- Rebuild the table because SQLite cannot alter a CHECK constraint in place.
-- All existing deposit rows and the established indexes are preserved.
CREATE TABLE deposits_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK(amount>0),
  method TEXT NOT NULL DEFAULT 'bank_transfer',
  proof_key TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','approved','rejected','cancelled','expired')),
  admin_note TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  reference_code TEXT,
  updated_at TEXT,
  base_amount INTEGER,
  unique_code TEXT,
  expires_at TEXT
);

INSERT INTO deposits_new (
  id,user_id,amount,method,proof_key,status,admin_note,reviewed_at,
  created_at,reference_code,updated_at,base_amount,unique_code,expires_at
)
SELECT
  id,user_id,amount,method,proof_key,status,admin_note,reviewed_at,
  created_at,reference_code,updated_at,base_amount,unique_code,expires_at
FROM deposits;

DROP TABLE deposits;
ALTER TABLE deposits_new RENAME TO deposits;

CREATE INDEX idx_deposits_status_date ON deposits(status,created_at DESC);
CREATE UNIQUE INDEX idx_deposits_reference ON deposits(reference_code) WHERE reference_code IS NOT NULL;
CREATE INDEX idx_deposits_user_created ON deposits(user_id,created_at DESC);
CREATE INDEX idx_deposits_code_status_expiry ON deposits(unique_code,status,expires_at);
