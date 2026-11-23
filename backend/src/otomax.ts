import { Hono } from 'hono';
import { audit, decryptSecret, encryptSecret } from './security';
import type { Env } from './types';
import { settleOtomaxTransaction, requestOtomax, requestOtomaxPostpaid, parseOtomaxInquiry } from './otomax-service';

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
    developmentPin: await dec(config.developmentPinEncrypted),
    developmentPass: await dec(config.developmentPassEncrypted),
    productionPin: await dec(config.productionPinEncrypted),
    productionPass: await dec(config.productionPassEncrypted),
    developmentConfigured: !!(config.developmentPinEncrypted && config.developmentPassEncrypted),
    productionConfigured: !!(config.productionPinEncrypted && config.productionPassEncrypted),
  };
}

router.get('/credentials', async c => {
  const cfg = await readConfig(c.env.DB, c.env.SESSION_SECRET);
  return c.json({
    id: cfg.id, user: cfg.user,
    developmentConfigured: cfg.developmentConfigured,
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
  for (const key of ['developmentPin', 'developmentPass', 'productionPin', 'productionPass']) {
    if (body[key] !== undefined && (typeof body[key] !== 'string' || body[key].length > 256))
      return c.json({ error: 'Format kredensial Otomax tidak valid.' }, 400);
  }
  const oldRow = await c.env.DB.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?')
    .bind(PROVIDER, MODE).first<any>();
  let config: any = {};
  try { config = JSON.parse(String(oldRow?.config_json || '{}')); } catch {}
  config.id = id; config.user = user;
  for (const [field, encrypted] of [
    ['developmentPin', 'developmentPinEncrypted'],
    ['developmentPass', 'developmentPassEncrypted'],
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
    developmentUpdated: !!(body.developmentPin?.trim() && body.developmentPass?.trim()),
    productionUpdated: !!(body.productionPin?.trim() && body.productionPass?.trim())
  });
  const saved = await readConfig(c.env.DB, c.env.SESSION_SECRET);
  return c.json({
    ok: true, id: saved.id, user: saved.user,
    developmentConfigured: saved.developmentConfigured,
    productionConfigured: saved.productionConfigured
  });
});

router.post('/test', async c => c.json({ error: 'Mode testing dinonaktifkan. Gunakan pemeriksaan saldo Production; tidak ada transaksi uji yang dikirim.' }, 410));



router.post('/test-postpaid-inquiry', async c => c.json({ error: 'Inquiry uji dinonaktifkan. Inquiry hanya dijalankan untuk tagihan pelanggan yang sebenarnya.' }, 410));

router.get('/callback', async c => {
  const expected = String(c.env.OTOMAX_CALLBACK_TOKEN || '');
  const supplied = String(c.req.query('token') || '');
  if (!expected) return c.text('CALLBACK NOT CONFIGURED', 503);
  const allowedIps = String(c.env.OTOMAX_CALLBACK_IPS || '').split(',').map((value: string) => value.trim()).filter(Boolean);
  const sourceIp = String(c.req.header('CF-Connecting-IP') || '');
  if (allowedIps.length && !allowedIps.includes(sourceIp)) return c.text('FORBIDDEN SOURCE', 403);
  if (supplied.length !== expected.length) return c.text('UNAUTHORIZED', 401);
  let diff = 0;
  for (let i = 0; i < supplied.length; i++) diff |= supplied.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return c.text('UNAUTHORIZED', 401);

  const q = c.req.query();
  const required = ['serverid', 'clientid', 'statuscode', 'kp', 'msisdn', 'msg'];
  if (required.some(key => q[key] === undefined || q[key] === '') || q.sn === undefined) return c.text('INVALID', 400);
  if (q.statuscode !== '1' && q.statuscode !== '2') return c.text('INVALID STATUS', 400);

  const tx = await c.env.DB.prepare('SELECT t.id,t.status,t.destination,p.provider_sku FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.provider_ref=?')
    .bind(String(q.clientid)).first<any>();
  if (!tx) return c.text('UNKNOWN TRANSACTION', 404);
  if (String(q.kp) !== String(tx.provider_sku) || String(q.msisdn) !== String(tx.destination)) return c.text('CALLBACK MISMATCH', 409);
  const now = new Date().toISOString();
  const payload = {
    serverid: q.serverid, clientid: q.clientid, statuscode: q.statuscode,
    kp: q.kp, msisdn: q.msisdn, sn: q.sn, msg: q.msg
  };
  const inserted = await c.env.DB.prepare(
    'INSERT OR IGNORE INTO provider_callbacks(id,serverid,clientid,statuscode,kp,msisdn,sn,msg,payload,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)'
  ).bind(crypto.randomUUID(), String(q.serverid), String(q.clientid), String(q.statuscode),
    String(q.kp), String(q.msisdn), String(q.sn), String(q.msg), JSON.stringify(payload).slice(0, 8000), now).run();
  if (!inserted.meta.changes) return c.text('OK');
  if (tx.status === 'pending') {
    await settleOtomaxTransaction(
      c.env.DB, String(tx.id), q.statuscode === '1' ? 'success' : 'failed',
      String(q.sn || '') || null, String(q.msg || ''), 'otomax_callback'
    );
  }
  return c.text('OK');
});

router.get('/logs', async c => {
  const rows = await c.env.DB.prepare('SELECT id,mode,request_ref,http_status,response_body,duration_ms,created_at FROM provider_request_logs WHERE provider=? ORDER BY created_at DESC LIMIT 50')
    .bind('digiflazz-otomax').all();
  return c.json({ items: rows.results });
});

export default router;
