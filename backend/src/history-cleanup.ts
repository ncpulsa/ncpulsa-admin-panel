import type { Env } from './types';

/**
 * Removes at most 500 terminal transactions older than 90 days per scheduled run.
 * Dependent operational history is removed first to satisfy D1 foreign keys.
 * Transactions with postpaid inquiries or commission records are retained so
 * their customer and reseller commission audit history is never discarded.
 * Wallet ledger entries and wallet balances are intentionally never modified.
 */
export async function cleanupExpiredTransactionHistory(env: Env): Promise<void> {
  const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const expired = `SELECT id FROM transactions
    WHERE status IN ('success', 'failed')
      AND datetime(created_at) < datetime(?)
      AND NOT EXISTS (
        SELECT 1 FROM postpaid_inquiries pi
        WHERE pi.paid_transaction_id = transactions.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM commissions cm
        WHERE cm.transaction_id = transactions.id
      )
    ORDER BY datetime(created_at) ASC
    LIMIT 500`;

  await env.DB.batch([
    env.DB.prepare(`DELETE FROM promotion_redemptions
      WHERE transaction_id IN (${expired})`).bind(cutoff),
    env.DB.prepare(`DELETE FROM transaction_status_history
      WHERE transaction_id IN (${expired})`).bind(cutoff),
    env.DB.prepare(`DELETE FROM transaction_logs
      WHERE transaction_id IN (${expired})`).bind(cutoff),
    env.DB.prepare(`DELETE FROM transactions
      WHERE id IN (${expired})`).bind(cutoff)
  ]);
}

/**
 * Authentication challenges contain short-lived OTP hashes and, for registration,
 * a pending password hash. Retain them briefly, then purge consumed or expired
 * records without touching member accounts, sessions, or financial history.
 */
export async function cleanupExpiredMemberAuthOtpChallenges(env: Env): Promise<void> {
  await env.DB.prepare(`DELETE FROM member_auth_otp_challenges
    WHERE (used_at IS NOT NULL AND datetime(used_at) < datetime('now', '-1 day'))
       OR datetime(expires_at) < datetime('now', '-1 day')`).run();
}

/**
 * Permanently removes cancelled, expired, and rejected deposits. Proof objects are deleted first;
 * if object storage is unavailable or deletion fails, the database row is retained
 * so cleanup can safely retry without leaving an orphaned proof file.
 * Approved and rejected deposits are never selected. Wallet balances and ledger rows
 * are not modified. Each run is bounded to 500 deposits.
 */
export async function cleanupTerminalDeposits(env: Env): Promise<void> {
  const rows = await env.DB.prepare(`SELECT id, proof_key FROM deposits
    WHERE status IN ('cancelled', 'expired', 'rejected')
    ORDER BY datetime(created_at) ASC
    LIMIT 500`).all<{ id: string; proof_key: string | null }>();
  const deletable: string[] = [];
  for (const row of rows.results || []) {
    if (row.proof_key) {
      if (!env.FILES) continue;
      try {
        await env.FILES.delete(row.proof_key);
      } catch {
        continue;
      }
    }
    deletable.push(row.id);
  }
  if (!deletable.length) return;
  const placeholders = deletable.map(() => '?').join(',');
  await env.DB.prepare(`DELETE FROM deposits WHERE status IN ('cancelled', 'expired', 'rejected') AND id IN (${placeholders})`)
    .bind(...deletable).run();
}
