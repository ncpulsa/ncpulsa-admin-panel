-- Preserve each member override's own margin across provider-cost increases and decreases.
CREATE TABLE IF NOT EXISTS user_price_product_margins (
  user_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  markup_amount INTEGER NOT NULL CHECK (markup_amount >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_user_price_product_margins_product
  ON user_price_product_margins(product_id);

-- Snapshot current member override margins before any future provider-cost change.
INSERT OR IGNORE INTO user_price_product_margins(user_id, product_id, markup_amount, created_at, updated_at)
SELECT up.user_id, up.product_id, MAX(0, up.selling_price - p.cost_price), datetime('now'), datetime('now')
FROM user_prices up
JOIN products p ON p.id = up.product_id
WHERE up.selling_price >= p.cost_price;
