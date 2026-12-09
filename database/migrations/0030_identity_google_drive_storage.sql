-- New KTP/selfie submissions are stored as private Google Drive file IDs.
-- Existing rows remain tagged as Firebase Storage to preserve access to previously uploaded documents.
ALTER TABLE member_identity_verifications
  ADD COLUMN storage_provider TEXT NOT NULL DEFAULT 'firebase_storage'
  CHECK(storage_provider IN ('firebase_storage','google_drive'));
