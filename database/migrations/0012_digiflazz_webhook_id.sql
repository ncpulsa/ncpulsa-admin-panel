-- Store the registered Digiflazz webhook ID in NcPulsa D1 so admins can configure it in-panel.
ALTER TABLE provider_runtime_settings ADD COLUMN webhook_id TEXT;
