ALTER TABLE notifications ADD COLUMN read_at TEXT;
CREATE INDEX IF NOT EXISTS idx_notifications_member_created ON notifications(user_id,created_at DESC);
