-- Per-SKU Digiflazz health snapshots for member-visible availability.
CREATE TABLE IF NOT EXISTS provider_product_health (
  provider_sku TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK(status IN ('normal','gangguan','stok_habis','tidak_diketahui')),
  message TEXT,
  buyer_product_status INTEGER,
  seller_product_status INTEGER,
  stock INTEGER,
  unlimited_stock INTEGER,
  checked_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_provider_product_health_status
  ON provider_product_health(status, checked_at DESC);
CREATE TABLE IF NOT EXISTS provider_product_health_runs (
  bucket INTEGER PRIMARY KEY,
  status TEXT NOT NULL CHECK(status IN ('running','success','failed')),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  summary TEXT
);

-- Shared five-minute reservation prevents the scheduler and manual sync from
-- polling the official price-list endpoint in the same rate-limit window.
CREATE TABLE IF NOT EXISTS provider_price_list_locks (
  bucket INTEGER PRIMARY KEY,
  source TEXT NOT NULL,
  started_at TEXT NOT NULL
);

ALTER TABLE provider_product_health ADD COLUMN failure_until TEXT;
