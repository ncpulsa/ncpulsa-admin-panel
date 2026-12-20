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
