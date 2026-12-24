import { Hono } from 'hono';
import type { Env } from './types';
import { audit, decryptSecret } from './security';

type Vars = { admin: any };
const router = new Hono<{ Bindings: Env; Variables: Vars }>();
const BASE = 'https://api.digiflazz.com/v1';

async function credentials(db: D1Database, secret: string) {
  const row = await db.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?')
    .bind('digiflazz', 'api_credentials').first<any>();
  let cfg: any = {};
  try { cfg = JSON.parse(String(row?.config_json || '{}')); } catch {}
  const username = typeof cfg.username === 'string' ? cfg.username.trim() : '';
  const key = cfg.developmentKeyEncrypted ? await decryptSecret(String(cfg.developmentKeyEncrypted), secret) : '';
  return { username, key };
}
async function productionCredentials(db: D1Database, secret: string) {
  // Reuse the same Production credentials already stored by the Digiflazz catalog.
  // Do not create or read a second credential record, and never fall back to Development.
  const row = await db.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?')
    .bind('digiflazz-catalog', 'production').first<any>();
  let cfg: any = {};
  try { cfg = JSON.parse(String(row?.config_json || '{}')); } catch {}
  const username = typeof cfg.username === 'string' ? cfg.username.trim() : '';
  const key = cfg.apiKeyEncrypted ? await decryptSecret(String(cfg.apiKeyEncrypted), secret) : '';
  return { username, key };
}
async function depositProductionEnabled(db: D1Database) {
  const row = await db.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?')
    .bind('digiflazz', 'deposit-production').first<any>();
  let config: any = {};
  try { config = JSON.parse(String(row?.config_json || '{}')); } catch {}
  return config.enabled === true;
}

function md5(input: string) {
  const bytes = new TextEncoder().encode(input), len = bytes.length, words: number[] = [];
  for (let i = 0; i < len; i++) words[i >> 2] = (words[i >> 2] || 0) | (bytes[i] << ((i % 4) * 8));
  words[len >> 2] = (words[len >> 2] || 0) | (0x80 << ((len % 4) * 8));
  words[(((len + 8) >> 6) << 4) + 14] = len * 8;
  let a0 = 0x67452301 | 0, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476 | 0;
  const shifts = [7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0);
  for (let offset = 0; offset < words.length; offset += 16) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number, g: number, s: number;
      if (i < 16) { F = (B & C) | (~B & D); g = i; s = shifts[i % 4]; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; s = shifts[4 + i % 4]; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; s = shifts[8 + i % 4]; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; s = shifts[12 + i % 4]; }
      const x = (A + F + K[i] + (words[offset + g] || 0)) | 0;
      const rot = (x << s) | (x >>> (32 - s));
      A = D; D = C; C = B; B = (B + rot) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  return [a0,b0,c0,d0].map(v => [0,8,16,24].map(n => ((v >>> n) & 255).toString(16).padStart(2,'0')).join('')).join('');
}

function safeRef(value: unknown) {
  const ref = String(value || '').trim();
  return /^[A-Za-z0-9._-]{3,50}$/.test(ref) ? ref : '';
}
function validText(value: unknown, max = 120) {
  const text = String(value ?? '').trim();
  return text.length > 0 && text.length <= max ? text : '';
}
async function logRequest(c: any, ref: string, status: number, raw: string, started: number, mode = 'development') {
  await c.env.DB.prepare('INSERT INTO provider_request_logs(id,provider,mode,request_ref,http_status,response_body,duration_ms,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), 'digiflazz-api', mode, ref.slice(0,120), status, raw.slice(0,8000), Date.now() - started, new Date().toISOString()).run();
}
async function send(c: any, endpoint: string, payload: any, ref: string, mode = 'development') {
  const started = Date.now();
  let response: Response, raw = '';
  try {
    response = await fetch(BASE + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    });
    raw = await response.text();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Network error';
    await logRequest(c, ref, 0, JSON.stringify({ error: message }), started, mode);
    return { ok: false, status: 502, data: null, error: 'Tidak dapat menghubungi Digiflazz', detail: message, networkError: true };
  }
  let parsed: any = null;
  try { parsed = JSON.parse(raw); } catch {}
  await logRequest(c, ref, response.status, raw, started, mode);
  if (!response.ok || !parsed || parsed.data === undefined) {
    return { ok: false, status: 502, data: parsed?.data ?? null, error: String(parsed?.data?.message || parsed?.message || 'Respons Digiflazz tidak valid'), upstreamStatus: response.status, rc: parsed?.data?.rc || parsed?.rc || null };
  }
  return { ok: true, status: response.status, data: parsed.data, error: null, rc: parsed.data?.rc || null };
}
async function ready(c: any): Promise<{ error: string | null; cfg: { username: string; key: string } | null }> {
  const cfg = await credentials(c.env.DB, c.env.SESSION_SECRET);
  if (!cfg.username || !cfg.key) return { error: 'Username dan Development Key Digiflazz belum disimpan.', cfg: null };
  return { error: null, cfg };
}
function sign(cfg: { username: string; key: string }, suffix: string) {
  return md5(cfg.username + cfg.key + suffix);
}
async function prior(c: any, ref: string) {
  return await c.env.DB.prepare('SELECT created_at,response_body FROM provider_request_logs WHERE provider=? AND request_ref=? ORDER BY created_at DESC LIMIT 1')
    .bind('digiflazz-api', ref).first();
}
async function duplicateGuard(c: any, ref: string) {
  const old = await prior(c, ref);
  if (!old) return null;
  return c.json({ error: 'Ref ID sudah pernah digunakan. Gunakan ID transaksi baru agar tidak terjadi transaksi ganda.', ref_id: ref }, 409);
}

router.get('/outbound-ip', async c => {
  try {
    // api4.ipify.org is IPv4-only, so this tests an IPv4 outbound path specifically.
    const upstream = await fetch('https://api4.ipify.org?format=json', { headers: { Accept: 'application/json' } });
    if (!upstream.ok) return c.json({ ok: false, error: 'Layanan pemeriksaan IPv4 tidak merespons.', family: 4 }, 502);
    const data: any = await upstream.json();
    const ip = String(data?.ip || '').trim();
    const parts = ip.split('.');
    const validIPv4 = parts.length === 4 && parts.every(part => /^\\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255);
    if (!validIPv4) return c.json({ ok: false, error: 'Worker belum mendapatkan alamat IPv4 outbound.', family: 4 }, 502);
    c.header('Cache-Control', 'no-store');
    return c.json({ ok: true, ip, family: 4, static: false, note: 'IPv4 yang terlihat saat pemeriksaan ini. Cloudflare Workers tidak menjamin IP ini tetap untuk koneksi berikutnya.' });
  } catch {
    return c.json({ ok: false, error: 'Gagal memeriksa jalur IPv4 keluar Worker.', family: 4 }, 502);
  }
});

router.post('/balance', async c => {
  const r = await ready(c); if (r.error || !r.cfg) return c.json({ error: r.error || 'Kredensial Digiflazz belum siap.' }, 400);
  const { cfg } = r;
  const result = await send(c, '/cek-saldo', { cmd: 'deposit', username: cfg.username, sign: sign(cfg, 'depo') }, 'balance');
  if (!result.ok) return c.json({ ok: false, error: result.error, rc: result.rc, upstreamStatus: result.upstreamStatus }, result.status as any);
  await audit(c, 'provider.digiflazz.balance_checked', 'provider', 'digiflazz', { mode: 'development' });
  return c.json({ ok: true, mode: 'development', deposit: result.data.deposit, message: result.data.message || 'Saldo berhasil dibaca', rc: result.rc });
});

router.post('/price-list', async c => {
  const r = await ready(c); if (r.error || !r.cfg) return c.json({ error: r.error || 'Kredensial Digiflazz belum siap.' }, 400);
  const b = await c.req.json().catch(() => ({}));
  const type = b.product_type === 'postpaid' ? 'pasca' : 'prepaid';
  const payload: any = { cmd: type, username: r.cfg.username, sign: sign(r.cfg, 'pricelist') };
  for (const key of ['code','category','brand','type']) {
    if (b[key] !== undefined && b[key] !== '') {
      const value = validText(b[key], 100);
      if (!value) return c.json({ error: 'Filter ' + key + ' tidak valid' }, 400);
      payload[key] = value;
    }
  }
  const result = await send(c, '/price-list', payload, 'price-list:' + type + ':' + (payload.code || payload.category || payload.brand || 'all'));
  if (!result.ok) return c.json({ error: result.error, rc: result.rc, upstreamStatus: result.upstreamStatus }, result.status as any);
  if (!Array.isArray(result.data)) return c.json({ error: 'Format daftar harga tidak sesuai dokumentasi Digiflazz' }, 502);
  return c.json({ ok: true, product_type: type, count: result.data.length, items: result.data });
});

router.post('/prepaid', async c => {
  const r = await ready(c); if (r.error || !r.cfg) return c.json({ error: r.error || 'Kredensial Digiflazz belum siap.' }, 400);
  const b = await c.req.json().catch(() => ({}));
  const sku = validText(b.buyer_sku_code, 100), customer = validText(b.customer_no, 100), ref = safeRef(b.ref_id);
  if (!sku || !customer || !ref) return c.json({ error: 'Kode produk, nomor tujuan, dan Ref ID valid wajib diisi.' }, 400);
  const dup = await duplicateGuard(c, ref); if (dup) return dup;
  const payload = { username: r.cfg.username, buyer_sku_code: sku, customer_no: customer, ref_id: ref, sign: sign(r.cfg, ref), testing: true };
  const result = await send(c, '/transaction', payload, ref);
  if (!result.ok) return c.json({ error: result.error, rc: result.rc, upstreamStatus: result.upstreamStatus }, result.status as any);
  await audit(c, 'provider.digiflazz.prepaid_submitted', 'provider', ref, { sku, mode: 'development', status: result.data?.status });
  return c.json({ ok: true, mode: 'development', data: result.data });
});

router.post('/prepaid/status', async c => {
  const r = await ready(c); if (r.error || !r.cfg) return c.json({ error: r.error || 'Kredensial Digiflazz belum siap.' }, 400);
  const b = await c.req.json().catch(() => ({})), ref = safeRef(b.ref_id);
  if (!ref) return c.json({ error: 'Ref ID tidak valid.' }, 400);
  const old = await prior(c, ref);
  if (!old) return c.json({ error: 'Ref ID tidak ditemukan di riwayat NcPulsa.' }, 404);
  const age = Date.now() - new Date(old.created_at).getTime();
  if (age > 90 * 86400000) return c.json({ error: 'Cek status prabayar lebih dari 90 hari dapat membuat transaksi baru. Permintaan dibatalkan.' }, 410);
  if (age < 60000) return c.json({ error: 'Tunggu minimal 1 menit sebelum cek status transaksi yang sama.' }, 429);
  let previous: any = {}; try { previous = JSON.parse(String(old.response_body || '{}')); } catch {}
  const sku = validText(b.buyer_sku_code || previous?.request?.buyer_sku_code, 100);
  const customer = validText(b.customer_no || previous?.request?.customer_no, 100);
  if (!sku || !customer) return c.json({ error: 'Data SKU/nomor untuk pengecekan tidak tersedia. Periksa transaksi.' }, 400);
  const result = await send(c, '/transaction', { username: r.cfg.username, buyer_sku_code: sku, customer_no: customer, ref_id: ref, sign: sign(r.cfg, ref), testing: true }, ref);
  if (!result.ok) return c.json({ error: result.error, rc: result.rc, upstreamStatus: result.upstreamStatus }, result.status as any);
  return c.json({ ok: true, mode: 'development', data: result.data });
});

router.post('/postpaid/inquiry', async c => {
  const r = await ready(c); if (r.error || !r.cfg) return c.json({ error: r.error || 'Kredensial Digiflazz belum siap.' }, 400);
  const b = await c.req.json().catch(() => ({}));
  const sku = validText(b.buyer_sku_code, 100), customer = validText(b.customer_no, 120), ref = safeRef(b.ref_id);
  if (!sku || !customer || !ref) return c.json({ error: 'Kode produk, nomor pelanggan, dan Ref ID valid wajib diisi.' }, 400);
  const dup = await duplicateGuard(c, 'inq:' + ref); if (dup) return dup;
  const payload = { commands: 'inq-pasca', username: r.cfg.username, buyer_sku_code: sku, customer_no: customer, ref_id: ref, sign: sign(r.cfg, ref), testing: true };
  const result = await send(c, '/transaction', payload, 'inq:' + ref);
  if (!result.ok) return c.json({ error: result.error, rc: result.rc, upstreamStatus: result.upstreamStatus }, result.status as any);
  return c.json({ ok: true, mode: 'development', data: result.data });
});

router.post('/postpaid/pay', async c => {
  const r = await ready(c); if (r.error || !r.cfg) return c.json({ error: r.error || 'Kredensial Digiflazz belum siap.' }, 400);
  const b = await c.req.json().catch(() => ({}));
  const sku = validText(b.buyer_sku_code, 100), customer = validText(b.customer_no, 120), ref = safeRef(b.ref_id);
  if (!sku || !customer || !ref) return c.json({ error: 'Kode produk, nomor pelanggan, dan Ref ID valid wajib diisi.' }, 400);
  const inquiry = await prior(c, 'inq:' + ref);
  if (!inquiry) return c.json({ error: 'Tagihan belum dicek di NcPulsa. Lakukan inquiry dahulu.' }, 409);
  let inquiryResponse: any = {}; try { inquiryResponse = JSON.parse(String(inquiry.response_body || '{}')); } catch {}
  const inquiryData = inquiryResponse?.data;
  if (!inquiryData || !['sukses','success'].includes(String(inquiryData.status || '').toLowerCase())) return c.json({ error: 'Inquiry belum berstatus sukses. Jangan bayar sebelum data tagihan valid.', inquiry_status: inquiryData?.status || 'unknown' }, 409);
  const age = Date.now() - new Date(inquiry.created_at).getTime();
  if (age > 24 * 60 * 60 * 1000 || new Date(inquiry.created_at).toDateString() !== new Date().toDateString())
    return c.json({ error: 'Tagihan hanya dapat dibayar pada tanggal yang sama dengan tanggal inquiry. Silakan cek tagihan ulang.' }, 409);
  const dup = await duplicateGuard(c, 'pay:' + ref); if (dup) return dup;
  const payload = { commands: 'pay-pasca', username: r.cfg.username, buyer_sku_code: sku, customer_no: customer, ref_id: ref, sign: sign(r.cfg, ref), testing: true };
  const result = await send(c, '/transaction', payload, 'pay:' + ref);
  if (!result.ok) return c.json({ error: result.error, rc: result.rc, upstreamStatus: result.upstreamStatus }, result.status as any);
  await audit(c, 'provider.digiflazz.postpaid_paid', 'provider', ref, { mode: 'development', status: result.data?.status });
  return c.json({ ok: true, mode: 'development', data: result.data });
});

router.post('/postpaid/status', async c => {
  const r = await ready(c); if (r.error || !r.cfg) return c.json({ error: r.error || 'Kredensial Digiflazz belum siap.' }, 400);
  const b = await c.req.json().catch(() => ({}));
  const sku = validText(b.buyer_sku_code, 100), customer = validText(b.customer_no, 120), ref = safeRef(b.ref_id);
  if (!sku || !customer || !ref) return c.json({ error: 'Kode produk, nomor pelanggan, dan Ref ID wajib diisi.' }, 400);
  const old = await prior(c, 'pay:' + ref);
  if (!old) return c.json({ error: 'Pembayaran dengan Ref ID tersebut tidak ditemukan.' }, 404);
  const age = Date.now() - new Date(old.created_at).getTime();
  if (age > 90 * 86400000) return c.json({ error: 'Cek status pascabayar lebih dari 90 hari tidak tersedia.' }, 410);
  if (age < 60000) return c.json({ error: 'Tunggu minimal 1 menit sebelum cek status transaksi yang sama.' }, 429);
  const result = await send(c, '/transaction', { commands: 'status-pasca', username: r.cfg.username, buyer_sku_code: sku, customer_no: customer, ref_id: ref, sign: sign(r.cfg, ref), testing: true }, 'status:' + ref);
  if (!result.ok) return c.json({ error: result.error, rc: result.rc, upstreamStatus: result.upstreamStatus }, result.status as any);
  return c.json({ ok: true, mode: 'development', data: result.data });
});

router.get('/deposit-production', async c => {
  const configured = await productionCredentials(c.env.DB, c.env.SESSION_SECRET);
  return c.json({ enabled: await depositProductionEnabled(c.env.DB), productionKeyConfigured: !!configured.key });
});

router.post('/deposit-production', async c => {
  const admin = c.get('admin');
  if (!admin || !['Super Admin', 'Developer'].includes(String(admin.role || ''))) return c.json({ error: 'Pengaturan Production hanya tersedia untuk Super Admin atau Developer.' }, 403);
  const body = await c.req.json().catch(() => ({}));
  if (typeof body.enabled !== 'boolean') return c.json({ error: 'Status Production tidak valid.' }, 400);
  if (body.enabled) {
    const cfg = await productionCredentials(c.env.DB, c.env.SESSION_SECRET);
    if (!cfg.username || !cfg.key) return c.json({ error: 'Username dan Production Key Digiflazz wajib disimpan sebelum mengaktifkan tiket Production.' }, 400);
  }
  const now = new Date().toISOString();
  await c.env.DB.prepare('INSERT INTO provider_settings(id,provider,mode,config_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(provider,mode) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at')
    .bind('digiflazz-deposit-production', 'digiflazz', 'deposit-production', JSON.stringify({ enabled: body.enabled }), now).run();
  await audit(c, 'provider.digiflazz.deposit_production_changed', 'provider', 'digiflazz', { enabled: body.enabled });
  return c.json({ ok: true, enabled: body.enabled });
});

router.post('/deposit', async c => {
  const admin = c.get('admin');
  if (!admin || !['Super Admin', 'Developer'].includes(String(admin.role || ''))) {
    return c.json({ error: 'Pembuatan tiket deposit Digiflazz hanya tersedia untuk Super Admin atau Developer.' }, 403);
  }
  if (!(await depositProductionEnabled(c.env.DB))) return c.json({ error: 'Tiket deposit Digiflazz Production belum diaktifkan. Tidak ada tiket yang dibuat.' }, 403);
  const cfg = await productionCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!cfg.username || !cfg.key) return c.json({ error: 'Username dan Production Key Digiflazz belum disimpan.' }, 400);
  const b = await c.req.json().catch(() => ({}));
  const accountType = b.account_type === 'individual' || b.account_type === 'company' ? b.account_type : ''
  const allowedBanks: Record<string, string[]> = {
    individual: ['Flip', 'ShopeePay'],
    company: ['BCA', 'MANDIRI', 'BRI', 'BNI']
  };
  const amount = Math.trunc(Number(b.amount)), bank = validText(b.bank, 40), owner = validText(b.owner_name, 100);
  if (!accountType) return c.json({ error: 'Pilih jenis akun Digiflazz: Perorangan atau Perusahaan.' }, 400);
  if (!Number.isSafeInteger(amount) || amount < 200000 || amount > 1000000000 || !bank || !allowedBanks[accountType].includes(bank) || !owner)
    return c.json({ error: 'Nominal minimal Rp200.000, metode pembayaran sesuai jenis akun, dan nama pemilik wajib valid.' }, 400);

  // Generate a short, human-readable Ref ID on the server. The atomic reservation
  // makes collisions safe even when two requests are submitted concurrently.
  let ref = '';
  let reserved = false;
  for (let attempt = 0; attempt < 20 && !reserved; attempt++) {
    const random = new Uint32Array(1);
    crypto.getRandomValues(random);
    ref = 'nc' + String(random[0] % 100000).padStart(5, '0');
    const reservationRef = 'deposit-reservation:' + ref;
    const reservation = await c.env.DB.prepare(
      "INSERT INTO provider_request_logs(id,provider,mode,request_ref,http_status,response_body,duration_ms,created_at) " +
      "SELECT ?, 'digiflazz-api', 'production', ?, 102, ?, 0, ? " +
      "WHERE NOT EXISTS (SELECT 1 FROM provider_request_logs WHERE provider='digiflazz-api' AND request_ref=?)"
    ).bind(crypto.randomUUID(), reservationRef, JSON.stringify({ state: 'request_reserved', message: 'Permintaan tiket deposit sedang diproses.' }),
      new Date().toISOString(), reservationRef).run();
    reserved = reservation.meta.changes > 0;
  }
  if (!reserved) return c.json({ error: 'Gagal membuat Ref ID unik. Silakan coba kembali.' }, 503);
  const result = await send(c, '/deposit', { username: cfg.username, amount, Bank: bank, owner_name: owner, sign: sign(cfg, 'deposit') }, 'deposit:' + ref, 'production');
  const createdAt = new Date().toISOString();
  if (!result.ok) {
    // A network exception leaves the provider outcome unknown. Keep the ticket
    // pending so an operator can verify it before assigning a final status.
    if (result.networkError) {
      return c.json({
        error: result.error,
        detail: result.detail,
        ref_id: ref,
        deposit_status: 'pending',
        outcome: 'unknown'
      }, result.status as any);
    }
    await c.env.DB.prepare(
      "INSERT INTO digiflazz_deposit_tickets(ref_id,status,created_at,updated_at,resolved_at,failure_stage) VALUES(?,'failed',?,?,?,'ticket_creation')"
    ).bind(ref, createdAt, createdAt, createdAt).run();
    return c.json({ error: result.error, ref_id: ref, rc: result.rc, upstreamStatus: result.upstreamStatus }, result.status as any);
  }
  if (String(result.rc || '') !== '00') {
    await c.env.DB.prepare(
      "INSERT INTO digiflazz_deposit_tickets(ref_id,status,created_at,updated_at,resolved_at,failure_stage) VALUES(?,'failed',?,?,?,'ticket_creation')"
    ).bind(ref, createdAt, createdAt, createdAt).run();
    return c.json({
      error: String(result.data?.message || result.data?.error || 'Digiflazz belum mengonfirmasi pembuatan tiket deposit.'),
      ref_id: ref,
      rc: result.rc,
      data: result.data
    }, 502);
  }
  await c.env.DB.prepare(
    "INSERT INTO digiflazz_deposit_tickets(ref_id,status,created_at,updated_at) VALUES(?,'pending',?,?)"
  ).bind(ref, createdAt, createdAt).run();
  await audit(c, 'provider.digiflazz.deposit_ticket_created', 'provider', ref, { amount, accountType, bank });
  return c.json({ ok: true, mode: 'production', ref_id: ref, account_type: accountType, data: result.data, deposit_status: 'pending' });
});

router.get('/deposit-tickets', async c => {
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 50)));
  const rows = await c.env.DB.prepare(
    'SELECT ref_id,status,created_at,updated_at,resolved_at FROM digiflazz_deposit_tickets ORDER BY created_at DESC LIMIT ?'
  ).bind(limit).all();
  return c.json({ items: rows.results });
});

router.patch('/deposit-tickets/:ref/status', async c => {
  const admin = c.get('admin');
  if (!admin || !['Super Admin', 'Developer'].includes(String(admin.role || ''))) {
    return c.json({ error: 'Penandaan status deposit hanya tersedia untuk Super Admin atau Developer.' }, 403);
  }
  const ref = String(c.req.param('ref') || '');
  if (!/^nc\d{5}$/i.test(ref)) return c.json({ error: 'Ref ID deposit tidak valid.' }, 400);
  const body = await c.req.json().catch(() => ({}));
  const status = String(body.status || '').toLowerCase();
  if (!['success', 'failed'].includes(status)) {
    return c.json({ error: 'Status akhir hanya boleh success atau failed.' }, 400);
  }
  const now = new Date().toISOString();
  const changed = await c.env.DB.prepare(
    'UPDATE digiflazz_deposit_tickets SET status=?,resolved_at=?,updated_at=?,failure_stage=? WHERE ref_id=? AND status=\'pending\''
  ).bind(status, now, now, status === 'failed' ? 'payment' : null, ref).run();
  if (!changed.meta.changes) {
    const existing = await c.env.DB.prepare(
      'SELECT status,resolved_at FROM digiflazz_deposit_tickets WHERE ref_id=?'
    ).bind(ref).first<any>();
    if (!existing) return c.json({ error: 'Riwayat tiket deposit tidak ditemukan.' }, 404);
    if (existing.status === status) return c.json({ ok: true, status: existing.status, resolved_at: existing.resolved_at, unchanged: true });
    return c.json({ error: 'Status tiket sudah final dan tidak dapat diubah.' }, 409);
  }
  await audit(c, 'provider.digiflazz.deposit_ticket_status_changed', 'provider', ref, { status, resolved_at: now });
  return c.json({ ok: true, ref_id: ref, status, resolved_at: now });
});

router.get('/logs', async c => {
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 30)));
  const rows = await c.env.DB.prepare(
    "SELECT l.id,l.mode,l.request_ref,l.http_status,l.response_body,l.duration_ms,l.created_at," +
    "t.status AS deposit_status,t.resolved_at AS deposit_resolved_at,t.failure_stage AS deposit_failure_stage " +
    "FROM provider_request_logs l LEFT JOIN digiflazz_deposit_tickets t " +
    "ON l.request_ref IN ('deposit:' || t.ref_id, 'deposit-ticket:' || t.ref_id) " +
    "WHERE l.provider=? ORDER BY l.created_at DESC LIMIT ?"
  ).bind('digiflazz-api', limit).all();
  return c.json({ items: rows.results });
});

async function hmacSha1Hex(body: string, secret: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  return Array.from(sig, b => b.toString(16).padStart(2, '0')).join('');
}
router.post('/webhook', async c => {
  const secret = c.env.CALLBACK_SHARED_SECRET;
  if (!secret) return c.json({ error: 'Webhook secret belum dikonfigurasi.' }, 503);
  const raw = await c.req.text();
  const supplied = c.req.header('X-Hub-Signature') || '';
  const expected = 'sha1=' + await hmacSha1Hex(raw, secret);
  if (supplied.length !== expected.length)
    return c.json({ error: 'Signature webhook tidak valid.' }, 401);
  const a = new TextEncoder().encode(supplied), b = new TextEncoder().encode(expected);
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  if (diff !== 0) return c.json({ error: 'Signature webhook tidak valid.' }, 401);
  let body: any; try { body = JSON.parse(raw); } catch { return c.json({ error: 'Payload webhook bukan JSON.' }, 400); }
  if (body?.data?.ref_id) {
    const data = body.data, ref = String(data.ref_id), statusText = String(data.status || '').toLowerCase();
    const status = statusText === 'sukses' ? 'success' : statusText === 'gagal' ? 'failed' : 'pending';
    const event = c.req.header('X-Digiflazz-Event') || 'unknown';
    await c.env.DB.prepare('INSERT OR IGNORE INTO provider_callbacks(id,serverid,clientid,statuscode,kp,msisdn,sn,msg,payload,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), 'digiflazz-api', ref, event + ':' + status, String(data.buyer_sku_code || ''), String(data.customer_no || ''), String(data.sn || ''), String(data.message || ''), raw.slice(0,8000), new Date().toISOString()).run();
    const tx = await c.env.DB.prepare('SELECT * FROM transactions WHERE provider_ref=?').bind(ref).first();
    if (tx && tx.status === 'pending' && status !== 'pending') {
      const now = new Date().toISOString();
      const changed = await c.env.DB.prepare('UPDATE transactions SET status=?,serial_number=?,provider_message=?,updated_at=? WHERE id=? AND status="pending"')
        .bind(status, String(data.sn || ''), String(data.message || ''), now, tx.id).run();
      if (changed.meta.changes) {
        await c.env.DB.prepare('INSERT INTO transaction_status_history(id,transaction_id,old_status,new_status,source,note,created_at) VALUES(?,?,"pending",?,"digiflazz_webhook",?,?)')
          .bind(crypto.randomUUID(), tx.id, status, String(data.message || '').slice(0,500), now).run();
        if (status === 'failed') {
          const refunded = await c.env.DB.prepare('SELECT id FROM wallet_ledger WHERE reference_type=? AND reference_id=?').bind('transaction_refund', tx.id).first();
          if (!refunded) {
            await c.env.DB.batch([
              c.env.DB.prepare('INSERT INTO wallets(id,user_id,balance,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET balance=wallets.balance+excluded.balance,updated_at=excluded.updated_at')
                .bind(crypto.randomUUID(), tx.user_id, tx.selling_price, now),
              c.env.DB.prepare('INSERT OR IGNORE INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) VALUES(?,?,?,"credit","transaction_refund",?,"Refund transaksi Digiflazz gagal",?)')
                .bind(crypto.randomUUID(), tx.user_id, tx.selling_price, tx.id, now)
            ]);
          }
        } else if (status === 'success') {
          await c.env.DB.prepare('INSERT OR IGNORE INTO commissions(id,user_id,transaction_id,amount,status,created_at) SELECT ?,u.upline_id,CAST(?*COALESCE(rl.commission_rate,0)/100 AS INTEGER),"approved",? FROM users u LEFT JOIN reseller_levels rl ON rl.name=(SELECT level FROM users WHERE id=u.upline_id) WHERE u.id=? AND u.upline_id IS NOT NULL')
            .bind(crypto.randomUUID(), tx.profit, now, tx.user_id).run();
        }
      }
    }
  }
  return c.json({ ok: true });
});

export default router;
