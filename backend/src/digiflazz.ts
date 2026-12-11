import { Hono } from 'hono';
import type { Env } from './types';
import { getDigiflazzCredentials, verifyDigiflazzWebhook, logDigiflazzRequest, extractDigiflazzPostpaidCustomerName } from './digiflazz-service';
import { settleTransaction } from './transaction-settlement';
import { decryptSecret } from './security';
import { markDigiflazzProductFailure } from './product-health';

export const MAX_WEBHOOK_BODY_BYTES = 64 * 1024;

export async function readWebhookBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_WEBHOOK_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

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
  // Store only minimal diagnostic metadata. Never persist the raw callback body:
  // it contains customer numbers and other transaction data.
  const declaredLength = Number(c.req.header('Content-Length') || 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_WEBHOOK_BODY_BYTES)
    return c.text('PAYLOAD TOO LARGE', 413);
  let raw: string | null;
  try { raw = await readWebhookBody(c.req.raw); }
  catch { return c.text('INVALID BODY ENCODING', 400); }
  if (raw === null) return c.text('PAYLOAD TOO LARGE', 413);
  const event = String(c.req.header('X-Digiflazz-Event') || '').trim().toLowerCase();
  const userAgent = String(c.req.header('User-Agent') || '').trim().slice(0, 120);
  const signature = c.req.header('X-Hub-Signature') || '';
  const receivedAt = new Date().toISOString();
  const contentType = String(c.req.header('Content-Type') || '').slice(0, 100);
  const contentLength = Number(c.req.header('Content-Length') || 0) || raw.length;
  let payload: any = null;
  try { payload = JSON.parse(raw); } catch {
    await logDigiflazzRequest(c.env.DB, 'webhook:invalid-json', 400, JSON.stringify({
      type: 'webhook_diagnostic', result: 'rejected', reason: 'invalid_json',
      event: event || null, userAgent, signaturePresent: Boolean(signature),
      receivedAt, contentType, bodyBytes: raw.length, contentLength
    }), 0).catch(() => undefined);
    return c.text('INVALID JSON', 400);
  }

  // Log receipt before authentication and transaction lookup. This is deliberately
  // metadata-only: never persist raw JSON, customer_no, phone, SN, signature, or secret.
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : null;
  const refId = String(data?.ref_id || '').trim().slice(0, 128);
  const providerStatus = String(data?.status || '').trim().slice(0, 40);
  const rc = String(data?.rc || '').trim().slice(0, 20);
  const receiptMeta = {
    type: 'webhook_diagnostic', result: 'received', reason: 'callback_received_unverified',
    receivedAt, event: event || null, userAgent, signaturePresent: Boolean(signature),
    signatureFormatValid: /^(?:sha1=)?[a-f0-9]{40}$/i.test(signature.trim()),
    contentType, bodyBytes: raw.length, contentLength,
    payloadIsObject: !!payload && typeof payload === 'object' && !Array.isArray(payload),
    dataPresent: Boolean(data), refId: refId || null,
    providerStatus: providerStatus || null, rc: rc || null,
    classifiedStatus: data ? classifyWebhook(data) : 'unknown',
    skuPresent: Boolean(data?.buyer_sku_code), customerNoPresent: Boolean(data?.customer_no),
    serialNumberPresent: Boolean(data?.sn)
  };
  await logDigiflazzRequest(c.env.DB, 'webhook:received:' + (refId || 'unknown') + ':' + (event || 'no-event'), 100, JSON.stringify(receiptMeta), 0)
    .catch(error => console.error('DIGIFLAZZ_WEBHOOK_RECEIPT_LOG_ERROR', error instanceof Error ? error.message : String(error)));

  const secretRow = await c.env.DB.prepare("SELECT webhook_secret_encrypted FROM provider_runtime_settings WHERE provider='digiflazz'").first<any>().catch(() => null);
  let secret = '';
  if (secretRow?.webhook_secret_encrypted) {
    try { secret = await decryptSecret(String(secretRow.webhook_secret_encrypted), c.env.SESSION_SECRET); }
    catch {
      await logDigiflazzRequest(c.env.DB, 'webhook:secret-error', 503, JSON.stringify({
        type: 'webhook_diagnostic', result: 'rejected', reason: 'secret_decryption_failed',
        event: event || null, userAgent, signaturePresent: Boolean(signature)
      }), 0).catch(() => undefined);
      return c.text('WEBHOOK SECRET DECRYPTION FAILED', 503);
    }
  } else {
    secret = String(c.env.DIGIFLAZZ_WEBHOOK_SECRET || '');
  }
  if (!secret) {
    await logDigiflazzRequest(c.env.DB, 'webhook:not-configured', 503, JSON.stringify({
      type: 'webhook_diagnostic', result: 'rejected', reason: 'secret_not_configured',
      event: event || null, userAgent, signaturePresent: Boolean(signature)
    }), 0).catch(() => undefined);
    return c.text('WEBHOOK NOT CONFIGURED', 503);
  }

  // Digiflazz ping is a separate setup handshake; never record the echoed secret.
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
    await logDigiflazzRequest(c.env.DB, 'webhook:ping', pingValid ? 200 : 401, JSON.stringify({
      type: 'webhook_diagnostic', result: pingValid ? 'accepted' : 'rejected',
      reason: pingValid ? 'ping_valid' : 'ping_validation_failed'
    }), 0).catch(() => undefined);
    return pingValid ? c.text('OK', 200) : c.text('INVALID WEBHOOK PING', 401);
  }

  const safeRef = refId || 'unknown';
  const isPostpaid = userAgent.toLowerCase().startsWith('digiflazz-pasca-hookshot');
  const isPrepaid = userAgent.toLowerCase().startsWith('digiflazz-hookshot') && !isPostpaid;
  const diagnostic = async (httpStatus: number, result: string, reason: string, extra: Record<string, unknown> = {}) => {
    await logDigiflazzRequest(c.env.DB, 'webhook:' + safeRef + ':' + (event || 'no-event'), httpStatus, JSON.stringify({
      type: 'webhook_diagnostic', result, reason,
      event: event || null, userAgent, signaturePresent: Boolean(signature),
      receivedAt, contentType, bodyBytes: raw.length,
      refId: refId || null, providerStatus: providerStatus || null, rc: rc || null,
      classifiedStatus: data ? classifyWebhook(data) : 'unknown',
      productType: isPostpaid ? 'postpaid' : isPrepaid ? 'prepaid' : 'unknown',
      ...extra
    }), 0).catch(error => console.error('DIGIFLAZZ_WEBHOOK_LOG_ERROR', error instanceof Error ? error.message : String(error)));
  };

  const signatureValid = await verifyDigiflazzWebhook(raw, signature, secret);
  if (!signatureValid) {
    await diagnostic(401, 'rejected', 'invalid_or_missing_signature');
    return c.text('UNAUTHORIZED', 401);
  }

  if (!['create', 'update'].includes(event)) {
    await diagnostic(400, 'rejected', 'unsupported_event');
    return c.text('UNSUPPORTED EVENT', 400);
  }
  if (!isPostpaid && !isPrepaid) {
    await diagnostic(400, 'rejected', 'unsupported_user_agent');
    return c.text('UNSUPPORTED USER-AGENT', 400);
  }
  if (!data) {
    await diagnostic(400, 'rejected', 'missing_data_object');
    return c.text('INVALID PAYLOAD', 400);
  }
  const sku = String(data.buyer_sku_code || '').trim();
  const customerNo = String(data.customer_no || '').trim();
  if (!refId || !sku || !customerNo) {
    await diagnostic(400, 'rejected', 'missing_transaction_fields', { skuPresent: Boolean(sku), customerNoPresent: Boolean(customerNo) });
    return c.text('MISSING TRANSACTION FIELDS', 400);
  }

  let tx: any = null;
  try {
    tx = isPostpaid
      ? await c.env.DB.prepare(`SELECT t.id,t.status,t.destination,p.provider_sku,pi.id AS postpaid_inquiry_id
          FROM postpaid_inquiries pi
          JOIN transactions t ON t.id=pi.paid_transaction_id
          JOIN products p ON p.id=t.product_id
          WHERE pi.inquiry_ref=? AND t.provider_mode='production' AND p.product_type='postpaid'`)
          .bind(refId).first<any>()
      : await c.env.DB.prepare(`SELECT t.id,t.status,t.destination,p.provider_sku
          FROM transactions t JOIN products p ON p.id=t.product_id
          WHERE t.provider_ref=? AND t.provider_mode='production' AND p.product_type='prepaid'`)
          .bind(refId).first<any>();
  } catch (error) {
    await diagnostic(500, 'error', 'transaction_lookup_failed', {
      error: error instanceof Error ? error.message.slice(0, 240) : 'unknown_error'
    });
    return c.text('TRANSACTION LOOKUP FAILED', 500);
  }

  if (!tx) {
    await diagnostic(404, 'rejected', 'transaction_not_found');
    return c.text('UNKNOWN TRANSACTION', 404);
  }
  const storedProductSku = String(tx.provider_sku || '').trim();
  // SKU codes are case-insensitive identifiers; normalize both sides before comparing.
  const normalizedCallbackSku = sku.toUpperCase();
  const normalizedStoredProductSku = storedProductSku.toUpperCase();
  if (normalizedStoredProductSku !== normalizedCallbackSku || String(tx.destination) !== customerNo) {
    // SKU values are safe product identifiers; never log customerNo or the raw payload.
    // Include both sides of the comparison so an operator can identify whether the
    // callback SKU differs from the product SKU linked to this transaction.
    await diagnostic(409, 'rejected', 'transaction_data_mismatch', {
      skuMatches: normalizedStoredProductSku === normalizedCallbackSku,
      callbackSku: sku.slice(0, 100) || null,
      storedProductSku: storedProductSku.slice(0, 100) || null,
      customerNoMatches: String(tx.destination) === customerNo
    });
    return c.text('TRANSACTION MISMATCH', 409);
  }

  const status = classifyWebhook(data);
  if (status === 'unknown' || status === 'pending') {
    await diagnostic(200, 'accepted', status === 'pending' ? 'provider_still_pending' : 'provider_status_unrecognized', {
      classifiedStatus: status, transactionStatus: String(tx.status)
    });
    return c.text('OK', 200);
  }

  if (status === 'failed') {
    try {
      await markDigiflazzProductFailure(c.env.DB, sku, rc);
    } catch (healthError) {
      console.error('DIGIFLAZZ_WEBHOOK_PRODUCT_HEALTH_ERROR', healthError instanceof Error ? healthError.message : String(healthError));
    }
  }

  // A successful postpaid callback may contain the full subscriber name.
  // Only replace the inquiry name when the callback supplies an unmasked value;
  // never overwrite a stored name with a masked/empty provider value.
  if (isPostpaid && status === 'success' && tx.postpaid_inquiry_id) {
    const confirmedCustomerName = extractDigiflazzPostpaidCustomerName(raw);
    if (confirmedCustomerName) {
      await c.env.DB.prepare(
        'UPDATE postpaid_inquiries SET customer_name=?,updated_at=? WHERE id=? AND paid_transaction_id=?'
      ).bind(confirmedCustomerName, new Date().toISOString(), String(tx.postpaid_inquiry_id), String(tx.id)).run();
    }
  }

  let settled = false;
  if (String(tx.status).toLowerCase() === 'pending') {
    try {
      settled = await settleTransaction(
        c.env.DB, String(tx.id), status,
        data.sn ? String(data.sn) : null,
        String(data.message || data.status || 'Status diterima melalui webhook Digiflazz'),
        'digiflazz_webhook', c.env
      );
    } catch (error) {
      await diagnostic(500, 'error', 'settlement_failed', {
        classifiedStatus: status,
        error: error instanceof Error ? error.message.slice(0, 240) : 'unknown_error'
      });
      return c.text('SETTLEMENT FAILED', 500);
    }
  }
  await diagnostic(200, 'accepted', settled ? 'transaction_settled' : 'duplicate_or_already_settled', {
    classifiedStatus: status, transactionStatusBeforeCallback: String(tx.status), settlementChanged: settled
  });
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
