ALTER TABLE products ADD COLUMN provider_active INTEGER NOT NULL DEFAULT 1 CHECK(provider_active IN (0,1));
CREATE INDEX IF NOT EXISTS idx_products_provider_active ON products(provider_active);
