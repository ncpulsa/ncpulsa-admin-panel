import type { D1Database } from '@cloudflare/workers-types';
import type { DigiflazzState } from './digiflazz-service';

export type CashierSettlementResult =
  | { changed: true; status: DigiflazzState; refunded: boolean }
  | { changed: false; status: string; refunded: false };

/**
 * Apply a provider result to the separate POS ledger.
 * A confirmed failure refunds member-wallet sales in the same D1 batch as the
 * terminal status transition. Cash sales are never credited to a member wallet.
 * Pending/unknown outcomes never refund and never create another provider order.
 */
export async function settleCashierSale(
  db: D1Database,
  saleId: string,
  providerState: DigiflazzState,
  serialNumber: string | null,
  message: string,
  now: string
): Promise<CashierSettlementResult> {
  if (!saleId || !['success','failed','pending','unknown'].includes(providerState)) {
    throw new Error('Invalid cashier settlement input');
  }
  const current = await db.prepare(
    'SELECT id,status,payment_method,member_id,selling_price FROM cashier_sales WHERE id=?'
  ).bind(saleId).first<{id:string;status:string;payment_method:string;member_id:string|null;selling_price:number}>();
  if (!current) throw new Error('Cashier sale not found');

  if (['success','failed','cancelled'].includes(current.status)) {
    return {changed:false,status:current.status,refunded:false};
  }

  const safeMessage = String(message || '').slice(0,1000);
  if (providerState !== 'failed' || current.payment_method !== 'member_wallet') {
    const update = await db.prepare(`
      UPDATE cashier_sales SET status=?,provider_serial=COALESCE(?,provider_serial),
        provider_message=?,updated_at=?
      WHERE id=? AND status IN ('created','queued','pending','unknown')
    `).bind(providerState,serialNumber,safeMessage,now,saleId).run();
    if (Number(update.meta?.changes || 0) !== 1) {
      const latest = await db.prepare('SELECT status FROM cashier_sales WHERE id=?').bind(saleId).first<{status:string}>();
      return {changed:false,status:latest?.status || 'unknown',refunded:false};
    }
    return {changed:true,status:providerState,refunded:false};
  }

  // Failure + member wallet: terminal transition, balance credit and unique
  // refund ledger row are one transaction. D1 rolls back the batch on SQL error.
  const refundId = crypto.randomUUID();
  const results = await db.batch([
    db.prepare(`
      UPDATE cashier_sales SET status='failed',provider_serial=COALESCE(?,provider_serial),
        provider_message=?,updated_at=?
      WHERE id=? AND payment_method='member_wallet' AND member_id IS NOT NULL
        AND status IN ('created','queued','pending','unknown')
        AND EXISTS(SELECT 1 FROM wallets w WHERE w.user_id=cashier_sales.member_id)
    `).bind(serialNumber,safeMessage,now,saleId),
    db.prepare(`
      UPDATE wallets SET balance=balance+?,updated_at=?
      WHERE user_id=(SELECT member_id FROM cashier_sales WHERE id=? AND status='failed' AND updated_at=?)
        AND changes()=1
    `).bind(current.selling_price,now,saleId,now),
    db.prepare(`
      INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at)
      SELECT ?,s.member_id,s.selling_price,'credit','cashier_sale_refund',s.id,
        'Pengembalian saldo untuk transaksi kasir gagal',?
      FROM cashier_sales s
      WHERE s.id=? AND s.status='failed' AND s.updated_at=? AND changes()=1
    `).bind(refundId,now,saleId,now)
  ]);
  if (results.every(r => Number(r.meta?.changes || 0) === 1)) {
    return {changed:true,status:'failed',refunded:true};
  }
  const latest = await db.prepare('SELECT status FROM cashier_sales WHERE id=?').bind(saleId).first<{status:string}>();
  return {changed:false,status:latest?.status || 'unknown',refunded:false};
}
