import type { Env } from './types';
import { getDigiflazzCredentials, requestDigiflazzPrepaid, logDigiflazzRequest } from './digiflazz-service';
import { settleTransaction } from './transaction-settlement';

/**
 * Reconcile a small batch of old pending prepaid orders.
 * The same ref_id is used as the original request; this is a status inquiry,
 * not a new transaction. Settlement remains idempotent in settleTransaction.
 */
export async function reconcilePendingDigiflazz(env: Env): Promise<void> {
  const enabled = await env.DB.prepare(
    "SELECT production_enabled FROM provider_runtime_settings WHERE provider='digiflazz'"
  ).first<any>().catch(() => null);
  if (Number(enabled?.production_enabled || 0) !== 1) return;

  const credentials = await getDigiflazzCredentials(env.DB, env.SESSION_SECRET);
  if (!credentials.configured) return;

  // At most two checks per five-minute cron run to protect the provider relay
  // and avoid bursts. Revisit each reference no more often than every 4 minutes.
  const pending = await env.DB.prepare(`
    SELECT t.id,t.provider_ref,t.destination,t.created_at,p.provider_sku
    FROM transactions t
    JOIN products p ON p.id=t.product_id
    WHERE t.status='pending'
      AND t.provider_mode='production'
      AND lower(p.product_type)='prepaid'
      AND t.provider_ref IS NOT NULL AND t.provider_ref<>''
      AND datetime(t.created_at) >= datetime('now','-90 days')
      AND datetime(t.created_at) <= datetime('now','-2 minutes')
      AND NOT EXISTS (
        SELECT 1 FROM provider_request_logs l
        WHERE l.provider='digiflazz-api'
          AND l.request_ref=t.provider_ref
          AND datetime(l.created_at) > datetime('now','-4 minutes')
      )
    ORDER BY t.created_at ASC
    LIMIT 2
  `).all<any>();

  for (const tx of pending.results || []) {
    const started = Date.now();
    try {
      const outcome = await requestDigiflazzPrepaid(
        credentials,
        String(tx.provider_sku || ''),
        String(tx.destination || ''),
        String(tx.provider_ref),
        env
      );
      await logDigiflazzRequest(env.DB, String(tx.provider_ref), outcome.httpStatus, outcome.raw, Date.now() - started);
      if (outcome.parsed.status === 'success' || outcome.parsed.status === 'failed') {
        const changed = await settleTransaction(
          env.DB, String(tx.id), outcome.parsed.status, outcome.parsed.serialNumber,
          outcome.parsed.message, 'digiflazz_response', env
        );
        console.log('DIGIFLAZZ_AUTO_RECONCILE', JSON.stringify({
          ref: String(tx.provider_ref), result: outcome.parsed.status,
          settled: changed
        }));
      }
    } catch (error) {
      await logDigiflazzRequest(
        env.DB, String(tx.provider_ref), 0,
        'AUTO_STATUS_CHECK_ERROR: ' + (error instanceof Error ? error.message.slice(0, 500) : 'unknown_error'),
        Date.now() - started
      ).catch(() => undefined);
      console.error('DIGIFLAZZ_AUTO_RECONCILE_ERROR', String(tx.provider_ref),
        error instanceof Error ? error.message : 'unknown_error');
    }
  }
}
