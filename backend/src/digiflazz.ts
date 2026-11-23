import { Hono } from 'hono';
import type { Env } from './types';
import { getDigiflazzCredentials, verifyDigiflazzWebhook, logDigiflazzRequest } from './digiflazz-service';
import { settleTransaction } from './transaction-settlement';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();

router.post('/webhook', async c => {
  const raw = await c.req.text();
  const signature = c.req.header('X-Hub-Signature') || '';
  const secret = String(c.env.DIGIFLAZZ_WEBHOOK_SECRET || '');
  if (!secret) return c.text('WEBHOOK NOT CONFIGURED', 503);
  if (!(await verifyDigiflazzWebhook(raw, signature, secret))) return c.text('UNAUTHORIZED', 401);

  let payload: any;
  try { payload = JSON.parse(raw); } catch { return c.text('INVALID JSON', 400); }
  // Digiflazz sends a non-transaction ping event when a webhook is configured.
  // It has no transaction side effects and is acknowledged separately.
  if (payload?.sed && payload?.hook_id) return c.text('OK');
  const data = payload?.data;
  if (!data || typeof data !== 'object') return c.text('INVALID PAYLOAD', 400);
  const refId = String(data.ref_id || '').trim();
  const sku = String(data.buyer_sku_code || '').trim();
  const customerNo = String(data.customer_no || '').trim();
  if (!refId || !sku || !customerNo) return c.text('MISSING TRANSACTION FIELDS', 400);

  const userAgent = String(c.req.header('User-Agent') || '');
  const isPostpaid = userAgent.includes('Digiflazz-Pasca-Hookshot');
  const tx = isPostpaid
    ? await c.env.DB.prepare(`SELECT t.id,t.status,t.destination,p.provider_sku
        FROM postpaid_inquiries pi
        JOIN transactions t ON t.id=pi.paid_transaction_id
        JOIN products p ON p.id=t.product_id
        WHERE pi.inquiry_ref=?`).bind(refId).first<any>()
    : await c.env.DB.prepare(`SELECT t.id,t.status,t.destination,p.provider_sku
        FROM transactions t JOIN products p ON p.id=t.product_id
        WHERE t.provider_ref=? AND p.product_type='prepaid'`).bind(refId).first<any>();
  if (!tx) return c.text('UNKNOWN TRANSACTION', 404);
  if (String(tx.provider_sku) !== sku || String(tx.destination) !== customerNo) return c.text('TRANSACTION MISMATCH', 409);

  const statusText = String(data.status || '').toLowerCase();
  const rc = String(data.rc || '');
  const status = statusText === 'sukses' || statusText === 'success' || rc === '00'
    ? 'success'
    : statusText === 'gagal' || statusText === 'failed' || rc === '02'
      ? 'failed'
      : 'pending';
  await logDigiflazzRequest(c.env.DB, refId, 200, raw, 0);
  if (tx.status === 'pending' && (status === 'success' || status === 'failed')) {
    await settleTransaction(
      c.env.DB, String(tx.id), status,
      data.sn ? String(data.sn) : null,
      String(data.message || data.status || 'Status diterima melalui webhook Digiflazz'),
      'digiflazz_webhook', c.env
    );
  }
  return c.text('OK');
});

router.get('/webhook/status', async c => {
  const cfg = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  const secretConfigured = String(c.env.DIGIFLAZZ_WEBHOOK_SECRET || '').length > 0;
  return c.json({
    ok: true,
    provider: 'Digiflazz Buyer API',
    endpoint: new URL('/api/provider/digiflazz/webhook', c.req.url).toString(),
    credentialsConfigured: cfg.configured,
    webhookSecretConfigured: secretConfigured,
    ready: cfg.configured && secretConfigured,
    note: 'Webhook harus memakai secret yang sama dengan DIGIFLAZZ_WEBHOOK_SECRET pada Worker.'
  });
});

export default router;
