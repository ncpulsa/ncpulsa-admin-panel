import type { Env } from './types';
import {
  getDigiflazzCredentials,
  requestDigiflazzPrepaid,
  requestDigiflazzPostpaidStatus,
  parseDigiflazzPayment,
  extractDigiflazzPostpaidCustomerName,
  logDigiflazzRequest,
  reserveDigiflazzStatusCheck
} from './digiflazz-service';
import { settleTransaction } from './transaction-settlement';

// This is status reconciliation only: it reuses the original provider_ref and never creates a new order.
const MAX_PER_TICK = 5;
const MIN_AGE_MS = 60_000;
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

export async function reconcilePendingDigiflazzTransactions(env: Env): Promise<void> {
  const gate = await env.DB.prepare(
    "SELECT production_enabled FROM provider_runtime_settings WHERE provider='digiflazz'"
  ).first<any>();
  if (Number(gate?.production_enabled || 0) !== 1) return;

  const credentials = await getDigiflazzCredentials(env.DB, env.SESSION_SECRET);
  if (!credentials.configured) {
    console.warn('DIGIFLAZZ_AUTO_RECHECK_SKIPPED: production credentials are not configured');
    return;
  }

  const now = Date.now();
  const oldestAllowed = new Date(now - MAX_AGE_MS).toISOString();
  const newestAllowed = new Date(now - MIN_AGE_MS).toISOString();
  const candidates = await env.DB.prepare(`
    SELECT t.id,t.provider_ref,t.destination,t.created_at,p.provider_sku,p.product_type,
      pi.id AS postpaid_inquiry_id,pi.inquiry_ref
    FROM transactions t
    JOIN products p ON p.id=t.product_id
    LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id
    WHERE t.status='pending'
      AND t.provider_mode='production'
      AND t.provider_ref IS NOT NULL AND t.provider_ref<>''
      AND t.destination IS NOT NULL AND t.destination<>''
      AND p.provider_sku IS NOT NULL AND p.provider_sku<>''
      AND julianday(t.created_at) BETWEEN julianday(?) AND julianday(?)
      AND NOT EXISTS (
        SELECT 1 FROM provider_request_logs l
        WHERE l.provider='digiflazz-api' AND l.mode='production'
          AND l.request_ref='status-check:' || CASE
            WHEN lower(p.product_type)='postpaid' THEN COALESCE(pi.inquiry_ref,t.provider_ref)
            ELSE t.provider_ref END
          AND julianday(l.created_at) > julianday('now') - (1.0 / 1440.0)
      )
    ORDER BY t.created_at ASC
    LIMIT ?
  `).bind(oldestAllowed, newestAllowed, MAX_PER_TICK).all<any>();

  const rows = candidates.results || [];
  if (!rows.length) return;

  await Promise.all(rows.map(async (tx: any) => {
    // Atomic one-minute reservation also coordinates with the admin's manual recheck button.
    const postpaid = String(tx.product_type || '').toLowerCase() === 'postpaid';
    // Postpaid status checks must reuse the original inquiry reference, not the
    // locally allocated transaction number. This is the same reference used by pay-pasca.
    const refId = postpaid ? String(tx.inquiry_ref || '') : String(tx.provider_ref);
    if (!refId) return;
    const reserved = await reserveDigiflazzStatusCheck(env.DB, refId);
    if (!reserved) return;

    const started = Date.now();
    const logRef = 'status-check:' + refId;
    try {
      const outcome: any = postpaid
        ? await requestDigiflazzPostpaidStatus(credentials, String(tx.provider_sku), String(tx.destination), refId, env)
        : await requestDigiflazzPrepaid(credentials, String(tx.provider_sku), String(tx.destination), refId, env);
      await logDigiflazzRequest(env.DB, logRef, outcome.httpStatus, outcome.raw, Date.now() - started);
      const parsed = outcome.parsed || parseDigiflazzPayment(outcome.httpStatus, outcome.raw);

      // Only a confirmed successful provider status may replace the masked inquiry
      // name. Pending/failed responses must never overwrite the existing customer name.
      if (postpaid && parsed.status === 'success' && tx.postpaid_inquiry_id) {
        const customerName = extractDigiflazzPostpaidCustomerName(outcome.raw);
        if (customerName) {
          await env.DB.prepare('UPDATE postpaid_inquiries SET customer_name=?,updated_at=? WHERE id=? AND paid_transaction_id=?')
            .bind(customerName, new Date().toISOString(), tx.postpaid_inquiry_id, tx.id).run();
        }
      }

      if (parsed.status === 'success' || parsed.status === 'failed') {
        const changed = await settleTransaction(
          env.DB,
          String(tx.id),
          parsed.status,
          parsed.serialNumber,
          parsed.message || 'Status otomatis diperbarui dari Digiflazz',
          'digiflazz_response',
          env
        );
        console.log('DIGIFLAZZ_AUTO_RECHECK_SETTLED', JSON.stringify({
          transactionId: tx.id,
          providerStatus: parsed.status,
          changed
        }));
      } else {
        console.log('DIGIFLAZZ_AUTO_RECHECK_PENDING', JSON.stringify({
          transactionId: tx.id,
          providerStatus: parsed.status
        }));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal menghubungi Digiflazz';
      await logDigiflazzRequest(
        env.DB,
        logRef,
        0,
        'AUTO_STATUS_CHECK_ERROR: ' + message.slice(0, 1000),
        Date.now() - started
      ).catch(() => undefined);
      console.error('DIGIFLAZZ_AUTO_RECHECK_ERROR', JSON.stringify({
        transactionId: tx.id,
        message: message.slice(0, 300)
      }));
    }
  }));
}
