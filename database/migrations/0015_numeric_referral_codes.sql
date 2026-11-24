-- Store unique six-digit numeric referral codes for all members.
ALTER TABLE users ADD COLUMN referral_code TEXT;

WITH ranked_users AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS row_number
  FROM users
)
UPDATE users
SET referral_code = (
  SELECT printf('%06d', row_number)
  FROM ranked_users
  WHERE ranked_users.id = users.id
)
WHERE referral_code IS NULL;

CREATE UNIQUE INDEX idx_users_referral_code
  ON users(referral_code)
  WHERE referral_code IS NOT NULL;
