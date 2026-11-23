import { Hono } from 'hono';
import { audit, decryptSecret, encryptSecret } from './security';
import type { Env } from './types';
import { settleOtomaxTransaction, requestOtomax, requestOtomaxPostpaid, parseOtomaxInquiry, parseOtomaxReportedBalance } from './otomax-service';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
const PROVIDER = 'otomax';
const MODE = 'buyer_credentials';
const ENDPOINT = 'https://api.digiflazz.com/v1/buyer/otomax/transaction';

async function readConfig(db: D1Database, secret: string) {
  const row = await db.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?')
    .bind(PROVIDER, MODE).first<any>();
  let config: any = {};
  try { config = JSON.parse(String(row?.config_json || '{}')); } catch {}
  const dec = async (value: unknown) => value ? decryptSecret(String(value), secret) : '';
  return {
    id: String(config.id || ''),
    user: String(config.user || ''),
    productionPin: await dec(config.productionPinEncrypted),
    productionPass: await dec(config.productionPassEncrypted),
    productionConfigured: !!(config.productionPinEncrypted && config.productionPassEncrypted),
  };
}

router.get('/status', async c => {
  const cfg = await readConfig(c.env.DB, c.env.SESSION_SECRET);
  const relayUrl = String(c.env.NCPULSA_RELAY_URL || '').trim();
  let relayHttps = false;
  try { relayHttps = new URL(relayUrl).protocol === 'https:'; } catch {}
  const allowedIps = String(c.env.OTOMAX_CALLBACK_IPS || '').split(',').map(value => value.trim()).filter(Boolean);
  const callbackReady = String(c.env.OTOMAX_CALLBACK_TOKEN || '').length >= 32 || allowedIps.length > 0;
  const checks = {
    workerProductionGate: c.env.OTOMAX_PRODUCTION_ENABLED === 'true',
    partnerIdAndUser: !!(cfg.id && cfg.user),
    productionCredentials: cfg.productionConfigured,
    relayHttpsUrl: relayHttps,
    relaySharedSecret: !!String(c.env.NCPULSA_RELAY_SECRET || ''),
    callbackSecurity: callbackReady
  };
  const allWorkerChecksReady = Object.values(checks).every(Boolean);
  return c.json({
    ok: true,
    provider: 'Otomax Buyer Production',
    state: allWorkerChecksReady ? 'manual_relay_verification' : 'not_ready',
    primaryRouteActive: false,
    workerChecksReady: allWorkerChecksReady,
    checks,
    relayPhpGate: 'not_verifiable_from_worker',
    message: allWorkerChecksReady
      ? 'Konfigurasi Worker lengkap. Pengunci Production pada PHP relay tetap harus diverifikasi di server relay.'
      : 'Jalur provider belum siap. Periksa komponen yang berstatus belum siap.',
    checkedAt: new Date().toISOString()
  });
});

router.get('/credentials', async c => {
  const cfg = await readConfig(c.env.DB, c.env.SESSION_SECRET);
  return c.json({
    id: cfg.id, user: cfg.user,
    productionConfigured: cfg.productionConfigured,
    endpoint: ENDPOINT,
    mode: 'production'
  });
});

router.post('/credentials', async c => {
  const body = await c.req.json<any>().catch(() => ({}));
  const id = String(body.id || '').trim();
  const user = String(body.user || '').trim();
  if (!/^[a-zA-Z0-9_.-]{3,80}$/.test(id) || !/^[a-zA-Z0-9_.-]{3,80}$/.test(user))
    return c.json({ error: 'ID Mitra dan User Otomax wajib diisi (3–80 karakter).' }, 400);
  for (const key of ['productionPin', 'productionPass']) {
    if (body[key] !== undefined && (typeof body[key] !== 'string' || body[key].length > 256))
      return c.json({ error: 'Format kredensial Otomax tidak valid.' }, 400);
  }
  const oldRow = await c.env.DB.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?')
    .bind(PROVIDER, MODE).first<any>();
  let config: any = {};
  try { config = JSON.parse(String(oldRow?.config_json || '{}')); } catch {}
  config.id = id; config.user = user;
  delete config.developmentPinEncrypted; delete config.developmentPassEncrypted;
  for (const [field, encrypted] of [
    ['productionPin', 'productionPinEncrypted'],
    ['productionPass', 'productionPassEncrypted']
  ]) {
    const value = body[field];
    if (typeof value === 'string' && value.trim())
      config[encrypted] = await encryptSecret(value.trim(), c.env.SESSION_SECRET);
  }
  const now = new Date().toISOString();
  await c.env.DB.prepare('INSERT INTO provider_settings(id,provider,mode,config_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(provider,mode) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at')
    .bind('otomax-buyer-credentials', PROVIDER, MODE, JSON.stringify(config), now).run();
  await audit(c, 'provider.otomax.credentials_updated', 'provider', PROVIDER, {
    idUpdated: true, userUpdated: true,
    productionUpdated: !!(body.productionPin?.trim() && body.productionPass?.trim())
  });
  const saved = await readConfig(c.env.DB, c.env.SESSION_SECRET);
  return c.json({
    ok: true, id: saved.id, user: saved.user,
    productionConfigured: saved.productionConfigured
  });
});





router.get('/callback', async c => {
  const expected = String(c.env.OTOMAX_CALLBACK_TOKEN || '');
  const supplied = String(c.req.query('token') || '');
  const tokenEnabled = expected.length >= 32;
  const allowedIps = String(c.env.OTOMAX_CALLBACK_IPS || '').split(',').map((value: string) => value.trim()).filter(Boolean);
  const sourceIp = String(c.req.header('CF-Connecting-IP') || '');

  // Provider-compatible base URL mode: without a token, a verified source-IP
  // allowlist is mandatory. If both controls are configured, both must pass.
  if (!tokenEnabled && allowedIps.length === 0) return c.text('CALLBACK NOT CONFIGURED', 503);
  if (allowedIps.length && (!sourceIp || !allowedIps.includes(sourceIp))) return c.text('FORBIDDEN SOURCE', 403);
  if (tokenEnabled) {
    if (supplied.length !== expected.length) return c.text('UNAUTHORIZED', 401);
    let diff = 0;
    for (let i = 0; i < supplied.length; i++) diff |= supplied.charCodeAt(i) ^ expected.charCodeAt(i);
    if (diff !== 0) return c.text('UNAUTHORIZED', 401);
  }

  const q = c.req.query();
  const required = ['serverid', 'clientid', 'statuscode', 'kp', 'msisdn', 'msg'];
  if (required.some(key => q[key] === undefined || q[key] === '') || q.sn === undefined) return c.text('INVALID', 400);
  if (q.statuscode !== '1' && q.statuscode !== '2') return c.text('INVALID STATUS', 400);
  const maxLengths: Record<string, number> = { serverid: 128, clientid: 128, kp: 100, msisdn: 32, sn: 256, msg: 1000 };
  if (Object.entries(maxLengths).some(([key, max]) => String(q[key] || '').length > max))
    return c.text('INVALID FIELD LENGTH', 400);

  const tx = await c.env.DB.prepare('SELECT t.id,t.status,t.destination,p.provider_sku FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.provider_ref=?')
    .bind(String(q.clientid)).first<any>();
  if (!tx) return c.text('UNKNOWN TRANSACTION', 404);
  if (String(q.kp) !== String(tx.provider_sku) || String(q.msisdn) !== String(tx.destination)) return c.text('CALLBACK MISMATCH', 409);
  // Settle before recording the callback. If settlement fails, the provider can retry
  // and the retry will not be discarded as a duplicate callback.
  if (tx.status === 'pending') {
    await settleOtomaxTransaction(
      c.env.DB, String(tx.id), q.statuscode === '1' ? 'success' : 'failed',
      String(q.sn || '') || null, String(q.msg || ''), 'otomax_callback', c.env
    );
  }

  const now = new Date().toISOString();
  const payload = {
    serverid: q.serverid, clientid: q.clientid, statuscode: q.statuscode,
    kp: q.kp, msisdn: q.msisdn, sn: q.sn, msg: q.msg
  };
  await c.env.DB.prepare(
    'INSERT OR IGNORE INTO provider_callbacks(id,serverid,clientid,statuscode,kp,msisdn,sn,msg,payload,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)'
  ).bind(crypto.randomUUID(), String(q.serverid), String(q.clientid), String(q.statuscode),
    String(q.kp), String(q.msisdn), String(q.sn), String(q.msg), JSON.stringify(payload).slice(0, 8000), now).run();
  return c.text('OK');
});

router.get('/callback/status', async c => {
  const callbackTokenLength = String(c.env.OTOMAX_CALLBACK_TOKEN || '').length;
  const tokenConfigured = callbackTokenLength >= 32;
  const allowedIps = String(c.env.OTOMAX_CALLBACK_IPS || '').split(',').map(value => value.trim()).filter(Boolean);
  const [recent, totals] = await Promise.all([
    c.env.DB.prepare('SELECT id,serverid,clientid,statuscode,kp,msisdn,sn,msg,created_at FROM provider_callbacks ORDER BY created_at DESC LIMIT 25').all<any>(),
    c.env.DB.prepare("SELECT COUNT(*) total, SUM(CASE WHEN statuscode='1' THEN 1 ELSE 0 END) success, SUM(CASE WHEN statuscode='2' THEN 1 ELSE 0 END) failed, MAX(created_at) last_received FROM provider_callbacks WHERE created_at >= ?").bind(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()).first<any>()
  ]);
  return c.json({
    ok: true,
    endpoint: new URL('/api/provider/otomax/callback', c.req.url).toString(),
    tokenConfigured,
    tokenLengthValid: tokenConfigured,
    ipWhitelistEnabled: allowedIps.length > 0,
    callbackReady: tokenConfigured || allowedIps.length > 0,
    authMode: tokenConfigured && allowedIps.length ? 'token+ip' : tokenConfigured ? 'token' : allowedIps.length ? 'ip_allowlist' : 'not_configured',
    allowedIpCount: allowedIps.length,
    recent: recent.results || [],
    last24Hours: {
      total: Number(totals?.total || 0),
      success: Number(totals?.success || 0),
      failed: Number(totals?.failed || 0),
      lastReceived: totals?.last_received || null
    }
  });
});

router.get('/balance', async c => {
  const rows = await c.env.DB.prepare('SELECT response_body,created_at FROM provider_request_logs WHERE provider IN (?,?) ORDER BY created_at DESC LIMIT 100')
    .bind('otomax', 'digiflazz-otomax').all<any>();
  for (const row of rows.results || []) {
    const balance = parseOtomaxReportedBalance(String(row.response_body || ''));
    if (balance !== null) return c.json({ ok: true, live: false, balance, observed_at: row.created_at, source: 'otomax_response' });
  }
  return c.json({ ok: true, live: false, balance: null, observed_at: null, source: null, message: 'Belum ada respons Otomax yang memuat saldo. Otomax Buyer tidak menyediakan endpoint cek saldo mandiri.' });
});

router.get('/logs', async c => {
  const rows = await c.env.DB.prepare('SELECT id,mode,request_ref,http_status,response_body,duration_ms,created_at FROM provider_request_logs WHERE provider IN (?,?) ORDER BY created_at DESC LIMIT 50')
    .bind('otomax', 'digiflazz-otomax').all();
  return c.json({ items: rows.results });
});

export default router;
