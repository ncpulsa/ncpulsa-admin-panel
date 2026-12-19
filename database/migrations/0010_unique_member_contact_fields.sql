-- Reject duplicate account identifiers without deleting or modifying existing member data.
-- Username and email are compared case-insensitively.
-- Indonesian phone numbers are canonicalized so 08..., 628..., and +628... match.
CREATE TRIGGER IF NOT EXISTS users_unique_contact_before_insert
BEFORE INSERT ON users
BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM users u WHERE lower(trim(u.username))=lower(trim(NEW.username)))
    THEN RAISE(ABORT,'DUPLICATE_USERNAME') END;
  SELECT CASE WHEN NEW.email IS NOT NULL AND trim(NEW.email)<>'' AND EXISTS(SELECT 1 FROM users u WHERE lower(trim(u.email))=lower(trim(NEW.email)))
    THEN RAISE(ABORT,'DUPLICATE_EMAIL') END;
  SELECT CASE WHEN NEW.phone IS NOT NULL AND trim(NEW.phone)<>'' AND EXISTS(
    SELECT 1 FROM users u WHERE
      CASE
        WHEN u.phone IS NULL OR trim(u.phone)='' THEN NULL
        WHEN substr(replace(replace(replace(replace(replace(replace(trim(u.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,1)='0'
          THEN '+62'||substr(replace(replace(replace(replace(replace(replace(trim(u.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),2)
        WHEN substr(replace(replace(replace(replace(replace(replace(trim(u.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,2)='62'
          THEN '+'||replace(replace(replace(replace(replace(replace(trim(u.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
        ELSE '+62'||replace(replace(replace(replace(replace(replace(trim(u.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
      END = CASE
  WHEN NEW.phone IS NULL OR trim(NEW.phone) = '' THEN NULL
  WHEN substr(replace(replace(replace(replace(replace(replace(trim(NEW.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,1) = '0'
    THEN '+62' || substr(replace(replace(replace(replace(replace(replace(trim(NEW.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),2)
  WHEN substr(replace(replace(replace(replace(replace(replace(trim(NEW.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,2) = '62'
    THEN '+' || replace(replace(replace(replace(replace(replace(trim(NEW.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
  ELSE '+62' || replace(replace(replace(replace(replace(replace(trim(NEW.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
END
  ) THEN RAISE(ABORT,'DUPLICATE_PHONE') END;
END;

CREATE TRIGGER IF NOT EXISTS users_unique_contact_before_update
BEFORE UPDATE OF username,email,phone ON users
BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM users u WHERE u.id<>NEW.id AND lower(trim(u.username))=lower(trim(NEW.username)))
    THEN RAISE(ABORT,'DUPLICATE_USERNAME') END;
  SELECT CASE WHEN NEW.email IS NOT NULL AND trim(NEW.email)<>'' AND EXISTS(SELECT 1 FROM users u WHERE u.id<>NEW.id AND lower(trim(u.email))=lower(trim(NEW.email)))
    THEN RAISE(ABORT,'DUPLICATE_EMAIL') END;
  SELECT CASE WHEN NEW.phone IS NOT NULL AND trim(NEW.phone)<>'' AND EXISTS(
    SELECT 1 FROM users u WHERE u.id<>NEW.id AND
      CASE
        WHEN u.phone IS NULL OR trim(u.phone)='' THEN NULL
        WHEN substr(replace(replace(replace(replace(replace(replace(trim(u.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,1)='0'
          THEN '+62'||substr(replace(replace(replace(replace(replace(replace(trim(u.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),2)
        WHEN substr(replace(replace(replace(replace(replace(replace(trim(u.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,2)='62'
          THEN '+'||replace(replace(replace(replace(replace(replace(trim(u.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
        ELSE '+62'||replace(replace(replace(replace(replace(replace(trim(u.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
      END = CASE
  WHEN NEW.phone IS NULL OR trim(NEW.phone) = '' THEN NULL
  WHEN substr(replace(replace(replace(replace(replace(replace(trim(NEW.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,1) = '0'
    THEN '+62' || substr(replace(replace(replace(replace(replace(replace(trim(NEW.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),2)
  WHEN substr(replace(replace(replace(replace(replace(replace(trim(NEW.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.',''),1,2) = '62'
    THEN '+' || replace(replace(replace(replace(replace(replace(trim(NEW.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
  ELSE '+62' || replace(replace(replace(replace(replace(replace(trim(NEW.phone),' ',''),'-',''),'+',''),'(',''),')',''),'.','')
END
  ) THEN RAISE(ABORT,'DUPLICATE_PHONE') END;
END;
