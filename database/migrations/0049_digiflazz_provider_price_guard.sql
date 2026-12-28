-- Cache the provider's latest verified unit price beside the five-minute health snapshot.
-- Existing rows remain NULL until the next successful scheduled price-list refresh.
ALTER TABLE provider_product_health ADD COLUMN provider_price INTEGER;
