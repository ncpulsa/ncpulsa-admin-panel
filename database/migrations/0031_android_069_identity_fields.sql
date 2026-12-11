-- Add encrypted identity fields required by Android member API 0.6.69 (192).
-- Raw NIK and KTP name are never stored in plaintext. Existing HMAC uniqueness remains intact.
ALTER TABLE member_identity_verifications ADD COLUMN nik_encrypted TEXT;
ALTER TABLE member_identity_verifications ADD COLUMN ktp_name_encrypted TEXT;
ALTER TABLE member_identity_verifications ADD COLUMN ocr_status TEXT;
ALTER TABLE member_identity_verifications ADD COLUMN ocr_confidence REAL;
ALTER TABLE member_identity_verifications ADD COLUMN privacy_consent_at TEXT;
