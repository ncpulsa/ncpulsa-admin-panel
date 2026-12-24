-- Dedicated lifecycle tracking for Admin Digiflazz Buyer Deposit tickets.
-- This table is intentionally separate from member deposits, transactions, wallets and shared provider logs.
CREATE TABLE IF NOT EXISTS digiflazz_deposit_tickets (
  ref_id TEXT PRIMARY KEY CHECK (ref_id GLOB 'nc[0-9][0-9][0-9][0-9][0-9]'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','success','failed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT,
  failure_stage TEXT CHECK (failure_stage IN ('ticket_creation','payment'))
);
CREATE INDEX IF NOT EXISTS idx_digiflazz_deposit_tickets_retention
  ON digiflazz_deposit_tickets(status, resolved_at);
