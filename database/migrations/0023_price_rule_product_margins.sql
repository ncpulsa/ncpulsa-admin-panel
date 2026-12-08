-- Preserve each product's original margin for shared absolute/manual pricing rules.
CREATE TABLE IF NOT EXISTS price_rule_product_margins (
  rule_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  markup_amount INTEGER NOT NULL CHECK (markup_amount >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (rule_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_price_rule_product_margins_product
  ON price_rule_product_margins(product_id);

-- Capture the current effective margin before future provider-cost changes.
INSERT OR IGNORE INTO price_rule_product_margins(rule_id, product_id, markup_amount, created_at, updated_at)
SELECT pr.id, p.id, MAX(0, pr.markup_value - p.cost_price), datetime('now'), datetime('now')
FROM price_rules pr
JOIN products p ON
  (pr.scope = 'level')
  OR (pr.scope = 'product' AND pr.scope_id = p.id)
  OR (pr.scope = 'category' AND pr.scope_id = p.category_id)
  OR (pr.scope = 'brand' AND pr.scope_id = p.brand)
  OR (pr.scope = 'default')
WHERE pr.markup_type = 'manual';
