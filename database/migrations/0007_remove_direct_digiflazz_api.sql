-- Remove credentials and mode/whitelist settings used only by the retired direct Buyer API.
-- Otomax Buyer credentials are stored separately under provider='otomax'.
DELETE FROM provider_settings WHERE provider = 'digiflazz';
