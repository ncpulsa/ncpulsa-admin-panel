import { Hono } from 'hono';
import type { Env } from './types';
import { getDigiflazzCredentials, verifyDigiflazzWebhook, logDigiflazzRequest } from './digiflazz-service';
import { settleTransaction } from './transaction-settlement';
import { decryptSecret } from './security';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();

function equalSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function classifyWebhook(data: any): 'success' | 'failed' | 'pending' | 'unknown' {
  const status = String(data?.status || '').trim().toLowerCase();
  const rc = String(data?.rc || '').trim();
  // Prefer the explicit status. Do not let an inconsistent rc=00 override Pending/Gagal.
  if (status === 'sukses' || status === 'success') return 'success';
  if (status === 'gagal' || status === 'failed') return 'failed';
  if (status === 'pending' || status === 'proses' || status === 'process') return 'pending';
  // Use response code only when status is absent.
  if (!status && rc === '00') return 'success';
  if (!status && rc === '02') return 'failed';
  if (!status && rc === '03') return 'pending';
  return 'unknown';
}

router.post('/webhook', async c => {
  // Read once and preserve the exact bytes-as-text for HMAC verification.
  const raw = await c.req.text();
  let payload: any;
  try { payload = JSON.parse(raw); } catch { return c.text('INVALID JSON', 400); }

  const secretRow = await c.env.DB.prepare("SELECT webhook_secret_encrypted FROM provider_runtime_settings WHERE provider='digiflazz'").first<any>().catch(() => null);
  let secret = '';
  if (secretRow?.webhook_secret_encrypted) {
    try { secret = await decryptSecret(String(secretRow.webhook_secret_encrypted), c.env.SESSION_SECRET); }
    catch { return c.text('WEBHOOK SECRET DECRYPTION FAILED', 503); }
  } else {
    // Backward compatibility while the admin migrates from the Worker secret.
    secret = String(c.env.DIGIFLAZZ_WEBHOOK_SECRET || '');
  }
  if (!secret) return c.text('WEBHOOK NOT CONFIGURED', 503);

  // Digiflazz ping is a separate setup handshake. Its documented payload has no
  // X-Hub-Signature requirement; authenticate the echoed secret and hook metadata.
  if (payload && typeof payload === 'object' && payload.sed && payload.hook_id && payload.hook) {
    const hook = payload.hook;
    const expectedUrl = new URL('/api/provider/digiflazz/webhook', c.req.url).toString();
    const idRow = await c.env.DB.prepare("SELECT webhook_id FROM provider_runtime_settings WHERE provider='digiflazz'").first<any>();
    const expectedId = String(idRow?.webhook_id || '');
    const pingValid =
      !!expectedId && String(payload.hook_id) === expectedId &&
      equalSecret(String(hook.secret || ''), secret) &&
      String(hook.url || '').replace(/\/$/, '') === expectedUrl.replace(/\/$/, '') &&
      String(hook.type || '').toLowerCase() === 'application/json' &&
      Number(hook.status) === 1 &&
      String(payload.sed).length >= 4;
    return pingValid ? c.text('OK', 200) : c.text('INVALID WEBHOOK PING', 401);
  }

  const signature = c.req.header('X-Hub-Signature') || '';
  if (!(await verifyDigiflazzWebhook(raw, signature, secret))) return c.text('UNAUTHORIZED', 401);

  const event = String(c.req.header('X-Digiflazz-Event') || '').trim().toLowerCase();
  if (!['create', 'update'].includes(event)) return c.text('UNSUPPORTED EVENT', 400);

  // Match the documented Digiflazz user-agent names case-insensitively and
  // tolerate an optional suffix added by an upstream proxy.
  const userAgent = String(c.req.header('User-Agent') || '').trim().toLowerCase();
  const isPostpaid = userAgent.startsWith('digiflazz-pasca-hookshot');
  const isPrepaid = userAgent.startsWith('digiflazz-hookshot') && !isPostpaid;

  const data = payload?.data;
  if (!data || typeof data !== 'object') return c.text('INVALID PAYLOAD', 400);
  const refId = String(data.ref_id || '').trim();
  const sku = String(data.buyer_sku_code || '').trim();
  const customerNo = String(data.customer_no || '').trim();

  // Keep an authenticated delivery trace even when it cannot be matched or
  // settled. This makes callback failures visible in the admin provider logs.
  await logDigiflazzRequest(
    c.env.DB,
    'webhook:' + (refId || 'unknown') + ':' + event,
    200,
    raw,
    0
  );

  if (!isPostpaid && !isPrepaid) return c.text('UNSUPPORTED USER-AGENT', 400);
  if (!refId || !sku || !customerNo) return c.text('MISSING TRANSACTION FIELDS', 400);

  const tx = isPostpaid
    ? await c.env.DB.prepare(`SELECT t.id,t.status,t.destination,p.provider_sku
        FROM postpaid_inquiries pi
        JOIN transactions t ON t.id=pi.paid_transaction_id
        JOIN products p ON p.id=t.product_id
        WHERE pi.inquiry_ref=? AND t.provider_mode='production' AND p.product_type='postpaid'`)
        .bind(refId).first<any>()
    : await c.env.DB.prepare(`SELECT t.id,t.status,t.destination,p.provider_sku
        FROM transactions t JOIN products p ON p.id=t.product_id
        WHERE t.provider_ref=? AND t.provider_mode='production' AND p.product_type='prepaid'`)
        .bind(refId).first<any>();

  if (!tx) return c.text('UNKNOWN TRANSACTION', 404);
  if (String(tx.provider_sku) !== sku || String(tx.destination) !== customerNo)
    return c.text('TRANSACTION MISMATCH', 409);

  const status = classifyWebhook(data);
  // A valid but non-terminal provider update is acknowledged without settlement.
  if (status === 'unknown' || status === 'pending') {
    return c.text('OK', 200);
  }

  if (String(tx.status).toLowerCase() === 'pending') {
    const changed = await settleTransaction(
      c.env.DB, String(tx.id), status,
      data.sn ? String(data.sn) : null,
      String(data.message || data.status || 'Status diterima melalui webhook Digiflazz'),
      'digiflazz_webhook', c.env
    );
    if (!changed) {
      // A simultaneous callback/status-check may already have settled it.
      // Re-read to distinguish an idempotent duplicate from an unexpected state.
      await c.env.DB.prepare('SELECT status FROM transactions WHERE id=?').bind(String(tx.id)).first<any>();
    }
  }
  // Duplicate/out-of-order events are acknowledged; settlement is idempotent
  // because settleTransaction updates only transactions still marked pending.
  return c.text('OK', 200);
});

router.get('/webhook/status', async c => {
  const cfg = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  const secretRow = await c.env.DB.prepare("SELECT webhook_secret_encrypted FROM provider_runtime_settings WHERE provider='digiflazz'").first<any>().catch(() => null);
  const secretConfigured = Boolean(secretRow?.webhook_secret_encrypted) || String(c.env.DIGIFLAZZ_WEBHOOK_SECRET || '').length > 0;
  const idRow = await c.env.DB.prepare("SELECT webhook_id FROM provider_runtime_settings WHERE provider='digiflazz'").first<any>().catch(() => null);
  const webhookId = String(idRow?.webhook_id || '');
  const webhookIdConfigured = webhookId.length >= 4;
  return c.json({
    ok: true,
    provider: 'Digiflazz Buyer API',
    endpoint: new URL('/api/provider/digiflazz/webhook', c.req.url).toString(),
    credentialsConfigured: cfg.configured,
    webhookSecretConfigured: secretConfigured,
    webhookIdConfigured,
    webhookId: webhookId || null,
    ready: cfg.configured && secretConfigured && webhookIdConfigured,
    authentication: {
      ping: 'echoed secret + hook URL + application/json + active status',
      transaction: 'HMAC-SHA1 over raw request body using X-Hub-Signature'
    },
    note: 'ID dan Secret HMAC-SHA1 dapat diatur dari panel NcPulsa. Secret disimpan terenkripsi di D1.'
  });
});

export default router;
