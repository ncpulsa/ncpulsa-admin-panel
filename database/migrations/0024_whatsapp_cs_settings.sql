CREATE TABLE IF NOT EXISTS whatsapp_cs_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  phone_number TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Keep the currently configured CS contact working after the APK stops embedding it.
-- Super Admin can replace this value from the WhatsApp CS panel at any time.
INSERT OR IGNORE INTO whatsapp_cs_settings(id, phone_number, updated_at)
VALUES(1, '6285373821225', CURRENT_TIMESTAMP);
