-- Admin-controlled entitlement flag. Default is off to preserve every existing product.
ALTER TABLE products ADD COLUMN requires_identity_verification INTEGER NOT NULL DEFAULT 0
  CHECK(requires_identity_verification IN (0,1));
