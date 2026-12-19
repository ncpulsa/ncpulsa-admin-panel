-- Enforce one account per username, email, and Indonesian mobile number.
-- Phone values are compared canonically so 08..., 628..., and +628... cannot be reused.
CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique_ci
ON users (lower(trim(username)));

CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique_ci
ON users (lower(trim(email)))
WHERE email IS NOT NULL AND trim(email) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique_canonical
ON users (
  CASE
    WHEN phone IS NULL OR trim(phone) = '' THEN NULL
    WHEN substr(replace(replace(replace(replace(replace(replace(trim(phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,1) = '0'
      THEN '+62' || substr(replace(replace(replace(replace(replace(replace(trim(phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),2)
    WHEN substr(replace(replace(replace(replace(replace(replace(trim(phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,2) = '62'
      THEN '+' || replace(replace(replace(replace(replace(replace(trim(phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
    ELSE '+62' || replace(replace(replace(replace(replace(replace(trim(phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
  END
)
WHERE phone IS NOT NULL AND trim(phone) <> '';
