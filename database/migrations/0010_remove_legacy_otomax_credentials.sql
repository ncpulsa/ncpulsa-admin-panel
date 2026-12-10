-- Remove saved Otomax provider credentials now that Digiflazz is the only supported provider.
-- Historical request logs and transaction records are intentionally retained for audit.
DELETE FROM provider_settings WHERE provider = 'otomax';
