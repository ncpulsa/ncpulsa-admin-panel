import { sendTransactionPush } from './firebase-push';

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
    db.prepare('INSERT OR IGNORE INTO commissions(id,user_id,transaction_id,amount,status,created_at) SELECT ?,u.upline_id,t.id,CAST(t.profit*COALESCE(rl.commission_rate,0)/100 AS INTEGER),"approved",? FROM transactions t JOIN users u ON u.id=t.user_id LEFT JOIN reseller_levels rl ON rl.name=(SELECT level FROM users WHERE id=u.upline_id) WHERE t.id=? AND t.status="success" AND u.upline_id IS NOT NULL')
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
