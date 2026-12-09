-- Automatically require approved identity verification for the five named e-wallet brands
-- and products in explicitly named digital-wallet categories.
-- Existing product history, prices, status, and transactions are untouched.
UPDATE products
SET requires_identity_verification = 1
WHERE lower(replace(replace(trim(COALESCE(brand,'')), ' ', ''), '-', '')) IN
  ('dana', 'ovo', 'gopay', 'shopeepay', 'linkaja')
   OR category_id IN (
     SELECT id FROM categories
     WHERE lower(replace(replace(trim(name), ' ', ''), '-', '')) IN
       ('ewallet', 'emoney', 'dompetdigital', 'uangelektronik')
   );
