-- Public price-list visibility is opt-in; existing products remain private by default.
ALTER TABLE products ADD COLUMN public_enabled INTEGER NOT NULL DEFAULT 0 CHECK(public_enabled IN (0,1));
CREATE INDEX IF NOT EXISTS idx_products_public_catalog ON products(public_enabled,status,provider_active,category_id);
