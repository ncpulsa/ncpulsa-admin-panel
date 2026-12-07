import type { D1Database } from '@cloudflare/workers-types';

export type CashierReservationInput = {
  saleId: string; cashierId: string; quoteId: string; idempotencyKey: string;
  now: string; paymentMethod: 'cash' | 'member_wallet';
  cashReceived?: number; authorizationId?: string;
};
export type CashierReservationResult =
  | { ok: true; duplicate: boolean; saleId: string; providerRef: string }
  | { ok: false; reason: 'invalid_input' | 'quote_unavailable' | 'payment_not_authorized' | 'insufficient_balance' | 'reservation_conflict' | 'shift_not_open' };

export function isValidCashierReservationInput(x: CashierReservationInput): boolean {
  if (!x.saleId || !x.cashierId || !x.quoteId ||
      !/^[A-Za-z0-9_-]{8,80}$/.test(x.idempotencyKey) || !Number.isFinite(Date.parse(x.now))) return false;
  return x.paymentMethod === 'cash'
    ? Number.isSafeInteger(x.cashReceived) && Number(x.cashReceived) >= 0 && !x.authorizationId
    : !!x.authorizationId && x.authorizationId.length <= 80 && x.cashReceived === undefined;
}

/**
 * Persist one sale reservation before provider submission. The first statement
 * allocates the shared provider reference only when the quote/payment preconditions
 * hold. Every following mutation is guarded by changes()=1. Never call a provider
 * unless this function returns ok=true.
 */
export async function reserveCashierSale(db: D1Database, x: CashierReservationInput): Promise<CashierReservationResult> {
  if (!isValidCashierReservationInput(x)) return { ok: false, reason: 'invalid_input' };
  const findDuplicate = () => db.prepare(
    'SELECT id,quote_id,provider_ref FROM cashier_sales WHERE cashier_admin_id=? AND idempotency_key=?'
  ).bind(x.cashierId, x.idempotencyKey).first<{id:string;quote_id:string;provider_ref:string|null}>();
  const old = await findDuplicate();
  if (old) return old.quote_id === x.quoteId && old.provider_ref
    ? {ok:true,duplicate:true,saleId:old.id,providerRef:old.provider_ref}
    : {ok:false,reason:'reservation_conflict'};

  const activeShift = await db.prepare(
    "SELECT id FROM cashier_shifts WHERE cashier_admin_id=? AND status='open' ORDER BY opened_at DESC LIMIT 1"
  ).bind(x.cashierId).first<{id:string}>();
  if (!activeShift) return {ok:false,reason:'shift_not_open'};
  const shiftId = activeShift.id;

  const quote = await db.prepare(
    'SELECT selling_price,payment_method,member_id,status,expires_at FROM cashier_quotes WHERE id=? AND cashier_admin_id=?'
  ).bind(x.quoteId,x.cashierId).first<{selling_price:number;payment_method:string;member_id:string|null;status:string;expires_at:string}>();
  if (!quote || quote.status !== 'open' || quote.payment_method !== x.paymentMethod ||
      Date.parse(quote.expires_at) <= Date.parse(x.now)) return {ok:false,reason:'quote_unavailable'};
  if (x.paymentMethod === 'cash' && Number(x.cashReceived) < Number(quote.selling_price))
    return {ok:false,reason:'invalid_input'};
  if (x.paymentMethod === 'member_wallet' && !quote.member_id)
    return {ok:false,reason:'payment_not_authorized'};

  try {
    let results: D1Result[];
    if (x.paymentMethod === 'cash') {
      results = await db.batch([
        db.prepare(`UPDATE transaction_sequences SET next_value=next_value+1
          WHERE id=1 AND EXISTS(SELECT 1 FROM cashier_quotes q
            WHERE q.id=? AND q.cashier_admin_id=? AND q.status='open'
              AND q.payment_method='cash' AND q.member_id IS NULL AND q.expires_at>?
              AND EXISTS(SELECT 1 FROM cashier_shifts sh WHERE sh.id=? AND sh.cashier_admin_id=q.cashier_admin_id AND sh.status='open')
              AND NOT EXISTS(SELECT 1 FROM cashier_sales s
                WHERE s.cashier_admin_id=q.cashier_admin_id AND s.idempotency_key=?))`)
          .bind(x.quoteId,x.cashierId,x.now,shiftId,x.idempotencyKey),
        db.prepare(`UPDATE cashier_quotes SET status='consumed',consumed_at=?
          WHERE id=? AND cashier_admin_id=? AND status='open'
            AND payment_method='cash' AND member_id IS NULL AND expires_at>? AND changes()=1`)
          .bind(x.now,x.quoteId,x.cashierId,x.now),
        db.prepare(`INSERT INTO cashier_sales(
          id,cashier_admin_id,shift_id,quote_id,product_id,destination,payment_method,member_id,
          selling_price,cost_price,profit,cash_received,change_amount,status,provider_ref,
          idempotency_key,created_at,updated_at)
          SELECT ?,q.cashier_admin_id,?,q.id,q.product_id,q.destination,q.payment_method,NULL,
            q.selling_price,q.cost_price,q.selling_price-q.cost_price,?,?-q.selling_price,
            'created',(SELECT CAST(next_value-1 AS TEXT) FROM transaction_sequences WHERE id=1),
            ?,?,? FROM cashier_quotes q
          WHERE q.id=? AND q.cashier_admin_id=? AND q.status='consumed'
            AND q.consumed_at=? AND changes()=1`)
          .bind(x.saleId,shiftId,x.cashReceived,x.cashReceived,x.idempotencyKey,x.now,x.now,x.quoteId,x.cashierId,x.now)
      ]);
    } else {
      results = await db.batch([
        db.prepare(`UPDATE transaction_sequences SET next_value=next_value+1
          WHERE id=1 AND EXISTS(
            SELECT 1 FROM cashier_quotes q
            JOIN cashier_member_authorizations a ON a.quote_id=q.id AND a.member_id=q.member_id
            JOIN wallets w ON w.user_id=q.member_id
            WHERE q.id=? AND q.cashier_admin_id=? AND q.status='open'
              AND q.payment_method='member_wallet' AND q.member_id IS NOT NULL AND q.expires_at>?
              AND EXISTS(SELECT 1 FROM cashier_shifts sh WHERE sh.id=? AND sh.cashier_admin_id=q.cashier_admin_id AND sh.status='open')
              AND a.id=? AND a.status='approved' AND a.amount=q.selling_price AND a.expires_at>?
              AND w.balance>=q.selling_price
              AND NOT EXISTS(SELECT 1 FROM cashier_sales s
                WHERE s.cashier_admin_id=q.cashier_admin_id AND s.idempotency_key=?))`)
          .bind(x.quoteId,x.cashierId,x.now,shiftId,x.authorizationId,x.now,x.idempotencyKey),
        db.prepare(`UPDATE wallets SET balance=balance-(SELECT selling_price FROM cashier_quotes WHERE id=?),updated_at=?
          WHERE user_id=(SELECT member_id FROM cashier_quotes WHERE id=? AND cashier_admin_id=? AND status='open')
            AND balance>=(SELECT selling_price FROM cashier_quotes WHERE id=?)
            AND EXISTS(SELECT 1 FROM cashier_member_authorizations
              WHERE id=? AND quote_id=? AND status='approved' AND expires_at>?
                AND amount=(SELECT selling_price FROM cashier_quotes WHERE id=?))
            AND changes()=1`)
          .bind(x.quoteId,x.now,x.quoteId,x.cashierId,x.quoteId,x.authorizationId,x.quoteId,x.now,x.quoteId),
        db.prepare(`UPDATE cashier_member_authorizations SET status='consumed',consumed_at=?
          WHERE id=? AND quote_id=? AND status='approved' AND expires_at>? AND changes()=1`)
          .bind(x.now,x.authorizationId,x.quoteId,x.now),
        db.prepare(`UPDATE cashier_quotes SET status='consumed',consumed_at=?
          WHERE id=? AND cashier_admin_id=? AND status='open'
            AND payment_method='member_wallet' AND expires_at>? AND changes()=1`)
          .bind(x.now,x.quoteId,x.cashierId,x.now),
        db.prepare(`INSERT INTO cashier_sales(
          id,cashier_admin_id,shift_id,quote_id,product_id,destination,payment_method,member_id,
          selling_price,cost_price,profit,cash_received,change_amount,status,provider_ref,
          idempotency_key,created_at,updated_at)
          SELECT ?,q.cashier_admin_id,?,q.id,q.product_id,q.destination,q.payment_method,q.member_id,
            q.selling_price,q.cost_price,q.selling_price-q.cost_price,NULL,0,'created',
            (SELECT CAST(next_value-1 AS TEXT) FROM transaction_sequences WHERE id=1),
            ?,?,? FROM cashier_quotes q
          WHERE q.id=? AND q.cashier_admin_id=? AND q.status='consumed'
            AND q.consumed_at=? AND changes()=1`)
          .bind(x.saleId,shiftId,x.idempotencyKey,x.now,x.now,x.quoteId,x.cashierId,x.now),
        db.prepare(`INSERT INTO wallet_ledger(
          id,user_id,amount,direction,reference_type,reference_id,description,created_at)
          SELECT ?,s.member_id,-s.selling_price,'debit','cashier_sale_purchase',s.id,
            'Pembayaran transaksi loket NcPulsa',?
          FROM cashier_sales s WHERE s.id=? AND s.status='created' AND changes()=1`)
          .bind(crypto.randomUUID(),x.now,x.saleId)
      ]);
    }
    if (results.some(r => Number(r.meta?.changes || 0) !== 1)) {
      const duplicate = await findDuplicate();
      if (duplicate?.provider_ref && duplicate.quote_id === x.quoteId) return {ok:true,duplicate:true,saleId:duplicate.id,providerRef:duplicate.provider_ref};
      if (duplicate) return {ok:false,reason:'reservation_conflict'};
      if (x.paymentMethod === 'member_wallet') {
        const auth = await db.prepare('SELECT status,expires_at FROM cashier_member_authorizations WHERE id=? AND quote_id=?')
          .bind(x.authorizationId,x.quoteId).first<{status:string;expires_at:string}>();
        if (!auth || auth.status!=='approved' || Date.parse(auth.expires_at)<=Date.parse(x.now))
          return {ok:false,reason:'payment_not_authorized'};
        const q = await db.prepare('SELECT member_id,selling_price FROM cashier_quotes WHERE id=?')
          .bind(x.quoteId).first<{member_id:string;selling_price:number}>();
        const w = q?.member_id ? await db.prepare('SELECT balance FROM wallets WHERE user_id=?').bind(q.member_id).first<{balance:number}>():null;
        if (q && w && Number(w.balance)<Number(q.selling_price)) return {ok:false,reason:'insufficient_balance'};
      }
      return {ok:false,reason:'quote_unavailable'};
    }
    const sale = await db.prepare('SELECT provider_ref FROM cashier_sales WHERE id=? AND cashier_admin_id=?')
      .bind(x.saleId,x.cashierId).first<{provider_ref:string|null}>();
    if (!sale?.provider_ref) return {ok:false,reason:'reservation_conflict'};
    return {ok:true,duplicate:false,saleId:x.saleId,providerRef:sale.provider_ref};
  } catch {
    const duplicate = await findDuplicate();
    if (duplicate?.provider_ref && duplicate.quote_id === x.quoteId) return {ok:true,duplicate:true,saleId:duplicate.id,providerRef:duplicate.provider_ref};
    return {ok:false,reason:'reservation_conflict'};
  }
}


/** Only created means the durable reservation exists but provider dispatch has not begun. */
export function isCashierSaleSafeToResume(status: string): boolean {
  return status === 'created';
}
