-- Persistent numeric transaction references shared by member and admin flows.
-- Preserve the highest existing numeric reference if the migration is rerun.
CREATE TABLE IF NOT EXISTS transaction_sequences (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_value INTEGER NOT NULL CHECK (next_value >= 1)
);

INSERT OR IGNORE INTO transaction_sequences (id, next_value)
SELECT
  1,
  COALESCE(
    MAX(
      CASE
        WHEN provider_ref <> ''
         AND provider_ref NOT GLOB '*[^0-9]*'
        THEN CAST(provider_ref AS INTEGER)
        ELSE 0
      END
    ),
    0
  ) + 1
FROM transactions;
