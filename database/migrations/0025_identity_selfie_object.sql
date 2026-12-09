-- Store both private object keys for admin review; clients never receive public URLs.
ALTER TABLE member_identity_verifications ADD COLUMN selfie_object_key TEXT;
