-- Separate product/SKU mapping and price book for the Otomax provider.
-- Only products with no Digiflazz SKU can be mapped, preserving the existing provider catalogue.
CREATE TABLE IF NOT EXISTS otomax_product_mappings (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL UNIQUE REFERENCES products(id) ON DELETE CASCADE,
  provider_sku TEXT NOT NULL UNIQUE,
  cost_price INTEGER NOT NULL CHECK(cost_price >= 0),
  selling_price INTEGER NOT NULL CHECK(selling_price >= cost_price),
  status TEXT NOT NULL DEFAULT 'inactive' CHECK(status IN ('active','inactive')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_otomax_products_status
  ON otomax_product_mappings(status, updated_at DESC);
