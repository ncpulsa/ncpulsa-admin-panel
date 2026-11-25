-- Store the Digiflazz webhook HMAC secret encrypted at rest in D1.
-- Encryption uses the existing SESSION_SECRET key; never return the ciphertext or plaintext to the admin UI.
ALTER TABLE provider_runtime_settings ADD COLUMN webhook_secret_encrypted TEXT;
