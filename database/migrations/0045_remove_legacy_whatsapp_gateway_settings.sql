-- Remove the deprecated WhatsApp Gateway configuration table.
-- WhatsApp Customer Service and WhatsApp OTP use separate tables and remain unchanged.
DROP TABLE IF EXISTS whatsapp_gateway_settings;
