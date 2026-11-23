import { Hono } from 'hono';
import { audit, decryptSecret, encryptSecret } from './security';
import type { Env } from './types';

const router = new Hono<{ Bindings: Env }>();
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
    mode: 'development'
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

router.post('/test', async c => {
  const cfg = await readConfig(c.env.DB, c.env.SESSION_SECRET);
  if (!cfg.id || !cfg.user || !cfg.developmentPin || !cfg.developmentPass)
    return c.json({ error: 'Simpan ID, User, Development PIN, dan Development Password Otomax terlebih dahulu.' }, 400);
  const idtrx = 'NCPTEST' + Date.now().toString(36).toUpperCase();
  const params = new URLSearchParams({
    id: cfg.id, pin: cfg.developmentPin, user: cfg.user, pass: cfg.developmentPass,
    kodeproduk: 'S1', tujuan: '087800001230', idtrx, testing: 'true'
  });
  const started = Date.now();
  let response: Response;
  let raw = '';
  try {
    response = await fetch(ENDPOINT + '?' + params.toString(), { method: 'GET', headers: { 'Accept': 'text/plain' } });
    raw = await response.text();
  } catch {
    return c.json({ ok: false, error: 'Tidak dapat menghubungi endpoint Otomax Digiflazz.' }, 502);
  }
  const normalized = raw.toLowerCase();
  const status = /berhasil|sukses/.test(normalized) ? 'success' :
    /gagal|failed/.test(normalized) ? 'failed' :
    /pending|proses|diproses|request/.test(normalized) ? 'pending' : 'unknown';
  const httpStatus = response.status;
  await c.env.DB.prepare('INSERT INTO provider_request_logs(id,provider,mode,request_ref,http_status,response_body,duration_ms,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), 'digiflazz-otomax', 'development', idtrx, httpStatus, raw.slice(0, 2000), Date.now() - started, new Date().toISOString()).run();
  await audit(c, 'provider.otomax.connection_tested', 'provider', PROVIDER, { httpStatus, status });
  return c.json({
    ok: response.ok && status !== 'unknown',
    mode: 'development',
    http_status: httpStatus,
    status,
    idtrx,
    message: raw.slice(0, 1000) || 'Respons Otomax kosong',
    note: 'Pengujian memakai testing=true dan nomor uji resmi Digiflazz; tidak mengirim transaksi production.'
  }, response.ok && status !== 'unknown' ? 200 : 502);
});

router.get('/logs', async c => {
  const rows = await c.env.DB.prepare('SELECT id,mode,request_ref,http_status,response_body,duration_ms,created_at FROM provider_request_logs WHERE provider=? ORDER BY created_at DESC LIMIT 50')
    .bind('digiflazz-otomax').all();
  return c.json({ items: rows.results });
});

export default router;
