-- Allocate sequential NC usernames to newly registered Google members only.
-- Seed after any existing NC<number> username so manual usernames are not overwritten.
CREATE TABLE IF NOT EXISTS google_username_sequence (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_value INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO google_username_sequence (id, last_value)
SELECT 1,
  COALESCE(MAX(CAST(SUBSTR(username, 3) AS INTEGER)), 0)
FROM users
WHERE UPPER(username) GLOB 'NC[0-9]*'
  AND SUBSTR(username, 3) <> ''
  AND SUBSTR(username, 3) NOT GLOB '*[^0-9]*';
