-- Add a simple product-level promo marker. Existing products remain non-promo by default.
ALTER TABLE products ADD COLUMN is_promo INTEGER NOT NULL DEFAULT 0 CHECK(is_promo IN (0,1));
