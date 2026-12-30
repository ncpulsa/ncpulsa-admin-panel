-- Additive metadata for configurable Member APK categories and E-Wallet providers.
ALTER TABLE categories ADD COLUMN icon_url TEXT;
ALTER TABLE categories ADD COLUMN parent_id TEXT REFERENCES categories(id) ON DELETE RESTRICT;
ALTER TABLE categories ADD COLUMN provider_key TEXT;
CREATE INDEX IF NOT EXISTS idx_categories_parent_status_order
  ON categories(parent_id,status,sort_order);
CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_provider_key
  ON categories(provider_key) WHERE provider_key IS NOT NULL AND provider_key<>'';
