import { sendTransactionPush } from './firebase-push';
import { fixedReferralCommissionAmount, parseFixedReferralCommissionAmounts, REFERRAL_MIN_PURCHASE } from './referral-commission';

function jakartaDay(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function jakartaDayExpiry(date: Date): string {
  const day = jakartaDay(date);
  const [year, month, dayNumber] = day.split('-').map(Number);
  // Jakarta is UTC+7; the end of the local calendar day is next midnight minus one millisecond.
  return new Date(Date.UTC(year, month - 1, dayNumber + 1) - 7 * 60 * 60 * 1000).toISOString();
}

export async function settleTransaction(
  db: D1Database,
  transactionId: string,
  status: 'success' | 'failed',
  serialNumber: string | null,
  message: string,
  source: 'digiflazz_response' | 'digiflazz_webhook' | 'manual_admin',
  env?: import('./types').Env
): Promise<boolean> {
  const now = new Date().toISOString();
  let commissionAmount = 0;
  if (status === 'success') {
    const referralContext = await db.prepare(
      'SELECT referrer.level referrer_level,t.selling_price FROM transactions t JOIN users owner ON owner.id=t.user_id LEFT JOIN users referrer ON referrer.id=owner.upline_id WHERE t.id=? AND owner.upline_id IS NOT NULL'
    ).bind(transactionId).first<{ referrer_level: string | null; selling_price: number }>();
    const settingsRow = await db.prepare(
      'SELECT config_json FROM provider_settings WHERE provider=? AND mode=?'
    ).bind('referral_commission', 'fixed_amounts').first<{ config_json: string | null }>();
    const amounts = parseFixedReferralCommissionAmounts(settingsRow?.config_json || null);
    commissionAmount = fixedReferralCommissionAmount(
      referralContext?.referrer_level,
      Number(referralContext?.selling_price || 0),
      amounts
    );
  }
  const result = await db.batch([
    db.prepare('UPDATE transactions SET status=?,serial_number=?,provider_message=?,updated_at=? WHERE id=? AND status="pending"')
      .bind(status, serialNumber, message.slice(0, 1000), now, transactionId),
    db.prepare('INSERT INTO transaction_status_history(id,transaction_id,old_status,new_status,source,note,created_at) SELECT ?,?,"pending",?,?,?,? WHERE changes()=1')
      .bind(crypto.randomUUID(), transactionId, status, source, message.slice(0, 500), now),
    db.prepare('INSERT INTO notifications(id,user_id,title,message,channel,status,created_at) SELECT ?,user_id,?,?, "in_app","queued",? FROM transactions WHERE id=? AND status=? AND updated_at=? AND changes()=1')
      .bind(crypto.randomUUID(), status === 'success' ? 'Transaksi berhasil' : 'Transaksi gagal',
        status === 'success' ? 'Pesanan berhasil diproses.' : 'Pesanan gagal. Saldo dikembalikan ke wallet.',
        now, transactionId, status, now),
    db.prepare('UPDATE wallets SET balance=balance+(SELECT selling_price FROM transactions WHERE id=?),updated_at=? WHERE user_id=(SELECT user_id FROM transactions WHERE id=?) AND ?="failed" AND EXISTS(SELECT 1 FROM transaction_status_history WHERE transaction_id=? AND new_status="failed" AND created_at=?) AND NOT EXISTS(SELECT 1 FROM wallet_ledger WHERE reference_type="transaction_refund" AND reference_id=?)')
      .bind(transactionId, now, transactionId, status, transactionId, now, transactionId),
    db.prepare('INSERT OR IGNORE INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) SELECT ?,user_id,selling_price,"credit","transaction_refund",?,"Refund transaksi provider gagal",? FROM transactions WHERE id=? AND status="failed" AND updated_at=? AND NOT EXISTS(SELECT 1 FROM wallet_ledger WHERE reference_type="transaction_refund" AND reference_id=?) AND changes()=1')
      .bind(crypto.randomUUID(), transactionId, now, transactionId, now, transactionId),
    db.prepare('INSERT OR IGNORE INTO commissions(id,user_id,transaction_id,amount,status,created_at) SELECT ?,u.upline_id,t.id,?,"approved",? FROM transactions t JOIN users u ON u.id=t.user_id WHERE t.id=? AND t.status="success" AND t.selling_price>=? AND u.upline_id IS NOT NULL AND ? > 0 AND EXISTS(SELECT 1 FROM transaction_status_history h WHERE h.transaction_id=t.id AND h.new_status="success" AND h.created_at=?)')
      .bind(crypto.randomUUID(), commissionAmount, now, transactionId, REFERRAL_MIN_PURCHASE, commissionAmount, now),
    db.prepare(`INSERT OR IGNORE INTO commission_ledger(id,user_id,entry_type,amount,reference_type,reference_id,idempotency_key,note,created_at)
      SELECT ?,cm.user_id,'earned',cm.amount,'transaction',cm.transaction_id,
        'earned:'||cm.transaction_id||':'||cm.user_id,'Komisi referral transaksi berhasil',?
      FROM commissions cm JOIN transactions t ON t.id=cm.transaction_id
      WHERE cm.transaction_id=? AND cm.status='approved' AND cm.amount>0 AND t.status='success' AND changes()=1`)
      .bind(crypto.randomUUID(), now, transactionId)
  ]);
  const changed = Number(result[0]?.meta?.changes || 0) === 1;
  if (changed && env) {
    const owner = await db.prepare('SELECT user_id FROM transactions WHERE id=?').bind(transactionId).first<{user_id:string}>();
    if (owner?.user_id) {
      try { await sendTransactionPush(env, owner.user_id, transactionId, status); }
      catch (error) { console.error('TRANSACTION_PUSH_ERROR', error instanceof Error ? error.message : String(error)); }
    }
  }
  return changed;
}
