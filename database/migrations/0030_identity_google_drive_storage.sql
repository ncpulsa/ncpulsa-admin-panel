-- KTP/selfie submissions use private Google Drive file IDs only.
-- Firebase Storage is not an allowed identity-document storage provider.
ALTER TABLE member_identity_verifications
  ADD COLUMN storage_provider TEXT NOT NULL DEFAULT 'google_drive'
  CHECK(storage_provider = 'google_drive');
