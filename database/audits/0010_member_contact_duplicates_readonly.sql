-- READ-ONLY audit for existing duplicate member identifiers.
-- Run against the production D1 database BEFORE applying migration 0010.
-- This script does not update, delete, or otherwise modify member records.

WITH normalized AS (
  SELECT
    id,
    username,
    email,
    phone,
    lower(trim(username)) AS username_key,
    CASE
      WHEN email IS NULL OR trim(email) = '' THEN NULL
      ELSE lower(trim(email))
    END AS email_key,
    CASE
      WHEN phone IS NULL OR trim(phone) = '' THEN NULL
      WHEN substr(replace(replace(replace(replace(replace(replace(trim(phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,1) = '0'
        THEN '+62' || substr(replace(replace(replace(replace(replace(replace(trim(phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),2)
      WHEN substr(replace(replace(replace(replace(replace(replace(trim(phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,2) = '62'
        THEN '+' || replace(replace(replace(replace(replace(replace(trim(phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
      ELSE '+62' || replace(replace(replace(replace(replace(replace(trim(phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
    END AS phone_key
  FROM users
),
duplicate_groups AS (
  SELECT 'USERNAME' AS identifier_type, username_key AS identifier_key,
         COUNT(*) AS member_count,
         group_concat(id, ', ') AS member_ids,
         group_concat(username, ', ') AS current_values
  FROM normalized
  GROUP BY username_key
  HAVING COUNT(*) > 1

  UNION ALL

  SELECT 'EMAIL', email_key, COUNT(*),
         group_concat(id, ', '), group_concat(email, ', ')
  FROM normalized
  WHERE email_key IS NOT NULL
  GROUP BY email_key
  HAVING COUNT(*) > 1

  UNION ALL

  SELECT 'PHONE', phone_key, COUNT(*),
         group_concat(id, ', '), group_concat(phone, ', ')
  FROM normalized
  WHERE phone_key IS NOT NULL
  GROUP BY phone_key
  HAVING COUNT(*) > 1
)
SELECT identifier_type, identifier_key, member_count, member_ids, current_values
FROM duplicate_groups
ORDER BY identifier_type, identifier_key;
