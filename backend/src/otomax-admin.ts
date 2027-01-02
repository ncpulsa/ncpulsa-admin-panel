import { Hono } from 'hono';
import type { Env } from './types';
import { decryptSecret, encryptSecret } from './security';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
const DEFAULT_PATTERNS = [
  { id: 'success', label: 'Sukses', keyword: 'SUKSES', pattern: 'R#\\s*(?:(?<refid>\\d+)\\s+)?(?<product_code>[A-Za-z0-9]+)\\.(?<tujuan>\\d+) SUKSES\\. SN/Ref: (?<sn>.+?) Hrg (?<price>[.\\d]+)\\. Sal (?<balance>[.\\d]+)\\.', example: 'R# P20.86025345124 SUKSES. SN/Ref: 3903-2223-0388-6460-9419/ANWAR-USMAN/R1/1300VA/12,8. Hrg 20.210. Sal 317.714. @18/12 21:16:14.', status: 'success', enabled: true, priority: 10, replyTemplate: '' },
  { id: 'duplicate_success', label: 'Sudah pernah sukses', keyword: 'sdh pernah;status Sukses', pattern: '\\D*(?<tujuan>\\d+) sdh.*status Sukses\\. SN: (?<sn>.+)\\. Saldo', example: 'S5.082298633785 sdh pernah jam 07:21, status Sukses. SN: 0061003509502981. Saldo 449.252-5.525=449.252. Trx ke-2/hr: S5.2.082298633785.pin', status: 'success', enabled: true, priority: 20, replyTemplate: '' },
  { id: 'pending', label: 'Proses', keyword: 'akan segera diproses', pattern: '\\D*(?<tujuan>\\d+) akan segera diproses', example: 'SP10.081370941588 akan segera diproses. Hrg 10.150, Saldo lama/baru -352.866/-363.016. @18/12 21:16:59', status: 'pending', enabled: true, priority: 30, replyTemplate: '' },
  { id: 'still_processing', label: 'Masih dalam proses', keyword: 'masih dalam proses', pattern: '\\D*(?<tujuan>\\d+) masih dalam proses', example: 'S100.082150490027 masih dalam proses. Mohon ditunggu. Saldo 4.264.735', status: 'pending', enabled: true, priority: 35, replyTemplate: '' },
  { id: 'failed', label: 'Gagal', keyword: 'GAGAL;KET', pattern: 'R#(?<refid>\\d+).+\\.(?<tujuan>\\d+) GAGAL\\. KET:(?<keterangan>.+) Saldo', example: 'R#19905718 SM5.088884163707 GAGAL. KET: Nomor Tujuan Salah. Saldo 717.158 @20:25', status: 'failed', enabled: true, priority: 50, replyTemplate: 'keterangan=[keterangan]' },
  { id: 'customer_error', label: 'Tujuan salah', keyword: 'GAGAL;Nomor tujuan salah', pattern: '\\D*(?<tujuan>\\d+) GAGAL\\. Nomor tujuan salah\\.', example: 'VXCT3.085742310288 GAGAL. Nomor tujuan salah. () Saldo 364.463 @21:23', status: 'customer_error', enabled: true, priority: 40, replyTemplate: '' },
  { id: 'duplicate_customer_error', label: 'Sudah pernah tujuan salah', keyword: 'sdh pernah;status Tujuan Salah', pattern: '\\D*(?<tujuan>\\d+) sdh.*status Tujuan Salah', example: 'SH10.082325065732 sdh pernah jam 21:21, status Tujuan Salah. SN: . Saldo 364.463-10.095=364.463. Trx ke-2/hr: SH10.2.082325065732.pin', status: 'customer_error', enabled: true, priority: 25, replyTemplate: '' },
  { id: 'unknown', label: 'Sudah pernah menunggu jawaban', keyword: 'sdh pernah;status Menunggu Jawaban', pattern: '\\D*(?<tujuan>\\d+) sdh.* status Menunggu Jawaban', example: 'SM20.088210870413 sdh pernah jam 20:35, status Menunggu Jawaban. SN: . Saldo Saldo 605.513-=605.513. Trx ke-2/hr: SM20.2.088210870413.pin', status: 'pending', enabled: true, priority: 60, replyTemplate: '' }
] as const;

type StoredConfig = {
  enabled?: boolean;
  apiCenter?: string;
  memberId?: string;
  authMode?: 'sign' | 'pin_password';
  signEncrypted?: string;
  pinEncrypted?: string;
  passwordEncrypted?: string;
  pollIntervalSeconds?: number;
  responsePatterns?: Array<{ id: string; label: string; pattern: string; status: string; enabled: boolean; priority: number; replyTemplate?: string }>;
};

async function readConfig(db: D1Database): Promise<StoredConfig> {
  const row = await db.prepare("SELECT config_json FROM provider_settings WHERE provider='otomax' AND mode='connection'").first<any>();
  try { return row?.config_json ? JSON.parse(String(row.config_json)) as StoredConfig : {}; }
  catch { return {}; }
}
function validApiCenter(value: unknown): string {
  const raw = String(value || 'http://apirakan.com:9000/').trim();
  try {
    const url = new URL(raw);
    // Rakan has specified the IP Center by hostname. Keep the provider
    // endpoint stable and prevent accidental substitution with arbitrary IPs.
    if (url.protocol !== 'http:' || url.hostname.toLowerCase() !== 'apirakan.com' ||
        url.port !== '9000' || url.pathname !== '/' || url.search || url.hash ||
        url.username || url.password)
      throw new Error();
    return 'http://apirakan.com:9000/';
  } catch {
    throw new Error('IP Center Otomax harus menggunakan hostname resmi http://apirakan.com:9000/. Jangan mengganti dengan alamat IP.');
  }
}
function validatePatterns(value: unknown) {
  if (!Array.isArray(value) || value.length > 100) throw new Error('Daftar pola respons tidak valid (maksimal 100 pola).');
  return value.map((item: any, index: number) => {
    const id = String(item?.id || '').trim().slice(0, 48);
    const label = String(item?.label || '').trim().slice(0, 80);
    const pattern = String(item?.pattern || '').trim().slice(0, 240);
    const status = String(item?.status || '');
    const priority = Number(item?.priority ?? index + 1);
    if (!/^[a-zA-Z0-9_-]{1,48}$/.test(id) || !label || !pattern || !['success', 'pending', 'failed', 'customer_error', 'unknown'].includes(status) || !Number.isSafeInteger(priority) || priority < 0 || priority > 10000)
      throw new Error('Pola respons memiliki ID, label, regex, status, atau prioritas yang tidak valid.');
    try { new RegExp(pattern, 'i'); } catch { throw new Error('Regex tidak valid pada pola: ' + label); }
    const replyTemplate = String(item?.replyTemplate || '').slice(0, 240);
    const keyword = String(item?.keyword || '').trim().slice(0, 80);
    const example = String(item?.example || '').slice(0, 1000);
    return { id, label, keyword, pattern, example, status, enabled: item?.enabled !== false, priority, replyTemplate };
  });
}
router.get('/settings', async c => {
  const config = await readConfig(c.env.DB);
  return c.json({
    enabled: config.enabled === true,
    apiCenter: config.apiCenter || 'http://apirakan.com:9000/',
    memberIdConfigured: !!config.memberId,
    authMode: config.authMode || 'sign',
    signConfigured: !!config.signEncrypted,
    pinConfigured: !!config.pinEncrypted,
    passwordConfigured: !!config.passwordEncrypted,
    pollIntervalSeconds: Math.min(300, Math.max(30, Number(config.pollIntervalSeconds || 60))),
    responsePatterns: config.responsePatterns || DEFAULT_PATTERNS
  });
});
router.put('/settings', async c => {
  const actor = c.get('admin');
  if (!['Super Admin', 'Developer'].includes(String(actor?.role || '')))
    return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengubah koneksi Otomax.' }, 403);
  const body = await c.req.json<any>().catch(() => ({}));
  const current = await readConfig(c.env.DB);
  let apiCenter: string;
  try { apiCenter = body.apiCenter === undefined ? validApiCenter(current.apiCenter) : validApiCenter(body.apiCenter); }
  catch (error) { return c.json({ error: error instanceof Error ? error.message : 'IP Center tidak valid.' }, 400); }
  const authMode = body.authMode === undefined ? (current.authMode || 'sign') : body.authMode;
  if (!['sign', 'pin_password'].includes(authMode)) return c.json({ error: 'Metode autentikasi Otomax tidak valid.' }, 400);
  const memberId = body.memberId === undefined ? current.memberId : String(body.memberId).trim();
  if (memberId !== undefined && (memberId.length < 1 || memberId.length > 100)) return c.json({ error: 'Member ID tidak valid.' }, 400);
  const next: StoredConfig = {
    ...current, apiCenter, authMode, memberId,
    enabled: body.enabled === undefined ? current.enabled === true : body.enabled === true,
    pollIntervalSeconds: body.pollIntervalSeconds === undefined ? Number(current.pollIntervalSeconds || 60) : Number(body.pollIntervalSeconds),
    responsePatterns: current.responsePatterns || [...DEFAULT_PATTERNS]
  };
  if (!Number.isSafeInteger(next.pollIntervalSeconds) || Number(next.pollIntervalSeconds) < 30 || Number(next.pollIntervalSeconds) > 300)
    return c.json({ error: 'Interval pengecekan status harus 30–300 detik.' }, 400);
  try {
    if (body.responsePatterns !== undefined) next.responsePatterns = validatePatterns(body.responsePatterns);
  } catch (error) { return c.json({ error: error instanceof Error ? error.message : 'Pola respons tidak valid.' }, 400); }
  try {
    if (body.sign) next.signEncrypted = await encryptSecret(String(body.sign), c.env.SESSION_SECRET);
    if (body.pin) next.pinEncrypted = await encryptSecret(String(body.pin), c.env.SESSION_SECRET);
    if (body.password) next.passwordEncrypted = await encryptSecret(String(body.password), c.env.SESSION_SECRET);
  } catch { return c.json({ error: 'Gagal mengenkripsi kredensial Otomax.' }, 500); }
  if (body.clearSign === true) delete next.signEncrypted;
  if (body.clearPin === true) delete next.pinEncrypted;
  if (body.clearPassword === true) delete next.passwordEncrypted;
  if (next.enabled && (!next.memberId || (authMode === 'sign' ? !next.signEncrypted : (!next.pinEncrypted || !next.passwordEncrypted))))
    return c.json({ error: 'Koneksi belum lengkap. Lengkapi Member ID dan metode autentikasi sebelum mengaktifkan Otomax.' }, 400);
  const now = new Date().toISOString();
  await c.env.DB.prepare("INSERT INTO provider_settings(id,provider,mode,config_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(provider,mode) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at")
    .bind('otomax-connection', 'otomax', 'connection', JSON.stringify(next), now).run();
  await c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), String(actor.id), 'otomax.settings_updated', 'provider', 'otomax', JSON.stringify({ enabled: next.enabled === true, authMode, credentialsChanged: !!(body.sign || body.pin || body.password) }), now).run();
  return c.json({ ok: true, updatedAt: now });
});
router.post('/patterns/test', async c => {
  const body = await c.req.json<any>().catch(() => ({}));
  const sample = String(body.sample || '').slice(0, 2000);
  if (!sample) return c.json({ error: 'Masukkan contoh respons untuk diuji.' }, 400);
  const config = await readConfig(c.env.DB);
  let patterns: any[];
  try { patterns = body.responsePatterns === undefined ? (config.responsePatterns || [...DEFAULT_PATTERNS]) : validatePatterns(body.responsePatterns); }
  catch (error) { return c.json({ error: error instanceof Error ? error.message : 'Pola tidak valid.' }, 400); }
  for (const item of [...patterns].filter(p => p.enabled).sort((a,b) => a.priority-b.priority)) {
    try {
      if (new RegExp(item.pattern, 'i').test(sample)) return c.json({ matched: true, patternId: item.id, label: item.label, status: item.status });
    } catch { return c.json({ error: 'Regex tidak valid pada pola: ' + item.label }, 400); }
  }
  return c.json({ matched: false, status: 'unknown', message: 'Tidak ada pola yang cocok. Respons harus diperlakukan sebagai status belum diketahui, bukan gagal.' });
});

async function canManage(c: any): Promise<boolean> {
  const actor = c.get('admin');
  return ['Super Admin', 'Developer'].includes(String(actor?.role || ''));
}
router.get('/status', async c => {
  const config = await readConfig(c.env.DB);
  const relayUrl = String(c.env.OTOMAX_RELAY_URL || '').trim();
  const relaySecretConfigured = String(c.env.OTOMAX_RELAY_SECRET || '').length >= 32;
  let relayUrlConfigured = false;
  try {
    const url = new URL(relayUrl);
    relayUrlConfigured = url.protocol === 'https:' && url.pathname.endsWith('/otomax-relay.php') && !url.search && !url.hash;
  } catch { relayUrlConfigured = false; }
  const [mappingCount, activeMappingCount, recent] = await Promise.all([
    c.env.DB.prepare("SELECT COUNT(*) total FROM otomax_product_mappings").first<any>(),
    c.env.DB.prepare("SELECT COUNT(*) total FROM otomax_product_mappings WHERE status='active'").first<any>(),
    c.env.DB.prepare("SELECT http_status,created_at FROM provider_request_logs WHERE provider='otomax-api' ORDER BY created_at DESC LIMIT 1").first<any>()
  ]);
  const checks = {
    memberIdConfigured: !!config.memberId,
    authenticationConfigured: config.authMode === 'sign'
      ? !!config.signEncrypted
      : config.authMode === 'pin_password' && !!config.pinEncrypted && !!config.passwordEncrypted,
    relayUrlConfigured,
    relaySecretConfigured,
    providerHostnameValid: (() => { try { return validApiCenter(config.apiCenter) === 'http://apirakan.com:9000/'; } catch { return false; } })()
  };
  const configurationReady = Object.values(checks).every(Boolean);
  return c.json({
    ok: true,
    provider: 'Otomax',
    enabled: config.enabled === true,
    state: config.enabled === true && configurationReady ? 'configured' : 'not_ready',
    configurationReady,
    checks,
    relayReachability: 'not_checked',
    note: 'Status ini memeriksa kelengkapan konfigurasi, bukan memastikan koneksi TCP ke IP Center berhasil. Uji koneksi aktual tetap diperlukan.',
    products: { total: Number(mappingCount?.total || 0), active: Number(activeMappingCount?.total || 0) },
    lastRequest: recent ? { httpStatus: Number(recent.http_status || 0), createdAt: recent.created_at } : null,
    checkedAt: new Date().toISOString()
  });
});

router.get('/logs', async c => {
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 50)));
  const rows = await c.env.DB.prepare("SELECT id,mode,request_ref,http_status,response_body,duration_ms,created_at FROM provider_request_logs WHERE provider='otomax-api' ORDER BY created_at DESC LIMIT ?")
    .bind(limit).all<any>();
  return c.json({ items: rows.results || [], limit });
});

router.get('/products/available', async c => {
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 100)));
  const offset = Math.max(0, Number(c.req.query('offset') || 0));
  const [rows, total] = await Promise.all([
    c.env.DB.prepare(`SELECT p.id,p.name,p.provider_sku,p.product_type,p.status,cat.id category_id,cat.name category_name,cat.sort_order
      FROM products p JOIN categories cat ON cat.id=p.category_id
      WHERE p.status IN ('active','inactive') AND p.product_type='prepaid'
        AND cat.status='active'
        AND NOT EXISTS (SELECT 1 FROM otomax_product_mappings m WHERE m.product_id=p.id)
      ORDER BY cat.sort_order ASC,cat.name COLLATE NOCASE ASC,p.name COLLATE NOCASE ASC
      LIMIT ? OFFSET ?`).bind(limit, offset).all<any>(),
    c.env.DB.prepare(`SELECT COUNT(*) total FROM products p JOIN categories cat ON cat.id=p.category_id
      WHERE p.status IN ('active','inactive') AND p.product_type='prepaid'
        AND cat.status='active'
        AND NOT EXISTS (SELECT 1 FROM otomax_product_mappings m WHERE m.product_id=p.id)`).first<any>()
  ]);
  return c.json({ items: rows.results || [], total: Number(total?.total || 0), limit, offset });
});

router.post('/products/import-pricelist', async c => {
  if (!(await canManage(c))) return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengimpor harga Otomax.' }, 403);
  const body = await c.req.json<any>().catch(() => ({}));
  const items = Array.isArray(body.items) ? body.items : [];
  const apply = body.apply === true;
  if (!items.length || items.length > 500) return c.json({ error: 'Data pricelist harus berisi 1–500 baris.' }, 400);
  type PriceImportItem = { row: number; sku: string; costPrice: number };
  type PriceImportPreviewRow = {
    row: number; sku: string; costPrice: number; matched: boolean;
    previousCostPrice: number | null; sellingPrice: number | null; status: string | null;
    marginWarning: boolean; mappingId: string | null;
  };
  const normalized: PriceImportItem[] = items.map((item: any, index: number): PriceImportItem => ({
    row: index + 1, sku: String(item?.sku || '').trim(), costPrice: Number(item?.costPrice)
  }));
  const seen = new Set<string>(), duplicateRows = new Set<number>();
  for (const item of normalized) { const key=item.sku.toUpperCase(); if(key && seen.has(key)) duplicateRows.add(item.row); if(key) seen.add(key); }
  const invalid = normalized.filter(item => !/^[A-Za-z0-9._-]{1,100}$/.test(item.sku) || !Number.isSafeInteger(item.costPrice) || item.costPrice < 0 || duplicateRows.has(item.row));
  if (invalid.length) return c.json({ error: 'Ada SKU/harga tidak valid atau SKU duplikat dalam file.', invalidRows: invalid.map(x => x.row) }, 400);
  const skuList = [...new Set(normalized.map(x => x.sku))], placeholders = skuList.map(() => '?').join(',');
  const found = await c.env.DB.prepare(`SELECT id,provider_sku,cost_price,selling_price,status FROM otomax_product_mappings WHERE provider_sku IN (${placeholders})`).bind(...skuList).all<any>();
  const bySku = new Map((found.results || []).map((row: any) => [String(row.provider_sku).toUpperCase(), row]));
  const rows: PriceImportPreviewRow[] = normalized.map((item: PriceImportItem): PriceImportPreviewRow => {
    const mapping: any = bySku.get(item.sku.toUpperCase());
    return {
      row: item.row, sku: item.sku, costPrice: item.costPrice, matched: !!mapping,
      previousCostPrice: mapping ? Number(mapping.cost_price) : null,
      sellingPrice: mapping ? Number(mapping.selling_price) : null,
      status: mapping?.status ? String(mapping.status) : null,
      marginWarning: mapping ? item.costPrice > Number(mapping.selling_price) : false,
      mappingId: mapping?.id ? String(mapping.id) : null
    };
  });
  const matched=rows.filter(x=>x.matched), unmatched=rows.filter(x=>!x.matched);
  if (!apply) return c.json({ok:true,preview:true,total:rows.length,matched:matched.length,unmatched:unmatched.length,marginWarnings:matched.filter(x=>x.marginWarning).length,rows});
  if (!matched.length) return c.json({error:'Tidak ada SKU yang cocok dengan pemetaan OtomaX. Tidak ada harga yang diubah.',rows},409);
  const now=new Date().toISOString(), actor=c.get('admin');
  const statements=matched.map(item=>c.env.DB.prepare('UPDATE otomax_product_mappings SET cost_price=?,updated_at=? WHERE id=?').bind(item.costPrice,now,item.mappingId));
  statements.push(c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,created_at) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),String(actor.id),'otomax.pricelist_imported','provider','otomax',JSON.stringify({imported:matched.length,unmatched:unmatched.length,marginWarnings:matched.filter(x=>x.marginWarning).length}),now));
  await c.env.DB.batch(statements);
  return c.json({ok:true,applied:true,updated:matched.length,unmatched:unmatched.length,marginWarnings:matched.filter(x=>x.marginWarning).length,unmatchedRows:unmatched,note:'Hanya harga modal yang diperbarui. Harga jual, SKU, status produk, dan katalog Digiflazz tidak diubah.'});
});

router.get('/products', async c => {
  const rows = await c.env.DB.prepare(`SELECT m.id,m.product_id,m.provider_sku,m.cost_price,m.selling_price,m.status,m.created_at,m.updated_at,
    p.name,p.brand,p.category_id,p.product_type,p.status product_status,cat.name category_name
    FROM otomax_product_mappings m JOIN products p ON p.id=m.product_id
    JOIN categories cat ON cat.id=p.category_id ORDER BY m.created_at DESC`).all<any>();
  return c.json({ items: rows.results || [] });
});
router.post('/products', async c => {
  if (!(await canManage(c))) return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengelola produk Otomax.' }, 403);
  const body = await c.req.json<any>().catch(() => ({}));
  const productId = String(body.productId || '').trim();
  const providerSku = String(body.providerSku || '').trim();
  const costPrice = Number(body.costPrice), sellingPrice = Number(body.sellingPrice);
  const status = body.status === 'active' ? 'active' : 'inactive';
  if (!productId || providerSku.length < 1 || providerSku.length > 100 || !/^[A-Za-z0-9._-]+$/.test(providerSku) ||
      !Number.isSafeInteger(costPrice) || costPrice < 0 || !Number.isSafeInteger(sellingPrice) || sellingPrice < costPrice)
    return c.json({ error: 'Produk, SKU Otomax, harga modal, dan harga jual tidak valid.' }, 400);
  const product = await c.env.DB.prepare('SELECT id,product_type,status FROM products WHERE id=?').bind(productId).first<any>();
  if (!product) return c.json({ error: 'Produk NcPulsa tidak ditemukan. Buat produk baru di menu Produk terlebih dahulu.' }, 404);
  if (String(product.product_type || 'prepaid').toLowerCase() !== 'prepaid') return c.json({ error: 'Tahap awal integrasi Otomax hanya mendukung produk prabayar.' }, 400);
  const now = new Date().toISOString();
  try {
    await c.env.DB.prepare('INSERT INTO otomax_product_mappings(id,product_id,provider_sku,cost_price,selling_price,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), productId, providerSku, costPrice, sellingPrice, status, now, now).run();
  } catch {
    return c.json({ error: 'Produk atau SKU Otomax sudah terdaftar.' }, 409);
  }
  const actor = c.get('admin');
  await c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), String(actor.id), 'otomax.product_created', 'otomax_product', productId, JSON.stringify({ providerSku, costPrice, sellingPrice, status }), now).run();
  return c.json({ ok: true, productId, providerSku }, 201);
});
router.put('/products/:id', async c => {
  if (!(await canManage(c))) return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengelola produk Otomax.' }, 403);
  const id = c.req.param('id'), body = await c.req.json<any>().catch(() => ({}));
  const providerSku = String(body.providerSku || '').trim();
  const costPrice = Number(body.costPrice), sellingPrice = Number(body.sellingPrice);
  const status = body.status === 'active' ? 'active' : 'inactive';
  if (providerSku.length < 1 || providerSku.length > 100 || !/^[A-Za-z0-9._-]+$/.test(providerSku) ||
      !Number.isSafeInteger(costPrice) || costPrice < 0 || !Number.isSafeInteger(sellingPrice) || sellingPrice < costPrice)
    return c.json({ error: 'SKU dan harga Otomax tidak valid.' }, 400);
  const now = new Date().toISOString();
  try {
    const result = await c.env.DB.prepare('UPDATE otomax_product_mappings SET provider_sku=?,cost_price=?,selling_price=?,status=?,updated_at=? WHERE id=?')
      .bind(providerSku, costPrice, sellingPrice, status, now, id).run();
    if (Number(result.meta.changes || 0) !== 1) return c.json({ error: 'Pemetaan produk Otomax tidak ditemukan.' }, 404);
  } catch { return c.json({ error: 'SKU Otomax sudah digunakan produk lain.' }, 409); }
  const actor = c.get('admin');
  await c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), String(actor.id), 'otomax.product_updated', 'otomax_product', id, JSON.stringify({ providerSku, costPrice, sellingPrice, status }), now).run();
  return c.json({ ok: true, updatedAt: now });
});
router.delete('/products/:id', async c => {
  if (!(await canManage(c))) return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengelola produk Otomax.' }, 403);
  const id = c.req.param('id');
  const row = await c.env.DB.prepare('SELECT product_id,provider_sku FROM otomax_product_mappings WHERE id=?').bind(id).first<any>();
  if (!row) return c.json({ error: 'Pemetaan produk Otomax tidak ditemukan.' }, 404);
  await c.env.DB.prepare('DELETE FROM otomax_product_mappings WHERE id=?').bind(id).run();
  const actor = c.get('admin'), now = new Date().toISOString();
  await c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), String(actor.id), 'otomax.product_deleted', 'otomax_product', id, JSON.stringify({ providerSku: row.provider_sku }), now).run();
  return c.json({ ok: true });
});


router.post('/transaction/status', async c => {
  const actor = c.get('admin');
  if (!['Super Admin', 'Developer'].includes(String(actor?.role || '')))
    return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengecek status transaksi Otomax.' }, 403);
  const body = await c.req.json<any>().catch(() => ({}));
  const refID = String(body.refID || '').trim();
  if (!/^[A-Za-z0-9._-]{3,100}$/.test(refID))
    return c.json({ error: 'REFID tidak valid. Gunakan REFID transaksi Otomax yang sudah pernah dikirim.' }, 400);
  const config = await readConfig(c.env.DB);
  if (!config.memberId || !config.authMode)
    return c.json({ error: 'Member ID atau metode autentikasi Otomax belum lengkap.' }, 409);
  const relayUrl = String(c.env.OTOMAX_RELAY_URL || '').trim();
  const relaySecret = String(c.env.OTOMAX_RELAY_SECRET || '');
  try {
    const url = new URL(relayUrl);
    if (url.protocol !== 'https:' || !url.pathname.endsWith('/otomax-relay.php') || url.search || url.hash || relaySecret.length < 32)
      return c.json({ error: 'Konfigurasi relay Otomax belum valid.' }, 503);
  } catch { return c.json({ error: 'Relay Otomax belum dikonfigurasi.' }, 503); }
  const payload: Record<string,string> = {
    apiCenter: validApiCenter(config.apiCenter), authMode: config.authMode,
    memberID: config.memberId, refID
  };
  try {
    if (config.authMode === 'sign' && config.signEncrypted) payload.sign = await decryptSecret(config.signEncrypted, c.env.SESSION_SECRET);
    else if (config.authMode === 'pin_password' && config.pinEncrypted && config.passwordEncrypted) {
      payload.pin = await decryptSecret(config.pinEncrypted, c.env.SESSION_SECRET);
      payload.password = await decryptSecret(config.passwordEncrypted, c.env.SESSION_SECRET);
    } else return c.json({ error: 'Kredensial Otomax belum lengkap.' }, 409);
    const started = Date.now();
    const response = await fetch(relayUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-NcPulsa-Otomax-Key': relaySecret },
      body: JSON.stringify({ action: 'status', payload }),
      signal: AbortSignal.timeout(30000)
    });
    const textBody = await response.text();
    let relay: any;
    try { relay = JSON.parse(textBody); } catch {
      return c.json({ error: 'Respons relay status Otomax bukan JSON valid.', relayHttpStatus: response.status }, 502);
    }
    const providerStatus = Number(relay?.provider_http_status || 0);
    const raw = String(relay?.raw || relay?.error || 'Respons status kosong').slice(0, 8000);
    const duration = Date.now() - started;
    await c.env.DB.prepare('INSERT INTO provider_request_logs(id,provider,mode,request_ref,http_status,response_body,duration_ms,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), 'otomax-api', 'transaction_status', refID, providerStatus || response.status,
        JSON.stringify({ raw, relayError: relay?.error || null }).slice(0, 8000), duration, new Date().toISOString()).run();
    if (!response.ok || relay?.ok !== true)
      return c.json({ error: relay?.error || 'Relay gagal memeriksa status transaksi.', refID, relayHttpStatus: response.status, raw }, 502);
    if (providerStatus < 200 || providerStatus >= 300)
      return c.json({ error: 'IP Center menolak pemeriksaan status.', refID, providerHttpStatus: providerStatus, raw }, 502);
    let parsed: any = { matched: false, status: 'unknown', message: 'Respons belum cocok dengan pola. Jangan anggap transaksi gagal; verifikasi di OtomaX.' };
    const patterns = config.responsePatterns || [...DEFAULT_PATTERNS];
    for (const item of [...patterns].filter(p => p.enabled).sort((a,b) => a.priority-b.priority)) {
      const match = new RegExp(item.pattern, 'i').exec(raw);
      if (match) { parsed = { matched: true, patternId: item.id, label: item.label, status: item.status, captures: match.groups || {} }; break; }
    }
    return c.json({ ok: true, refID, check: 1, providerHttpStatus: providerStatus, raw, parsed,
      warning: parsed.status === 'unknown' ? 'Status belum dapat dipastikan. Jangan kirim ulang transaksi hanya karena respons belum dikenali.' : undefined });
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : 'Gagal memeriksa status OtomaX.', refID }, 502);
  }
});

router.post('/transaction/test', async c => {
  const actor = c.get('admin');
  if (!['Super Admin', 'Developer'].includes(String(actor?.role || ''))) return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengirim tes transaksi Otomax.' }, 403);
  const body = await c.req.json<any>().catch(() => ({}));
  if (body.acknowledgeRisk !== true) return c.json({ error: 'Persetujuan risiko wajib dikirim dari server sebelum tes transaksi. Permintaan ini dapat menjadi transaksi sungguhan dan memotong saldo provider.' }, 400);
  const product = String(body.product || '').trim(), dest = String(body.dest || '').trim(), qty = String(body.qty ?? '1').trim(), refID = String(body.refID || '').trim();
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(product) || !/^[A-Za-z0-9+._-]{3,80}$/.test(dest) || !/^[0-9]{1,8}$/.test(qty) || Number(qty) < 1 || !/^[A-Za-z0-9._-]{3,100}$/.test(refID))
    return c.json({ error: 'Kode produk, tujuan, qty, atau REFID tidak valid.' }, 400);
  const config = await readConfig(c.env.DB);
  if (!config.memberId || !config.authMode) return c.json({ error: 'Username / Member ID dan autentikasi Otomax belum lengkap.' }, 409);
  const relayUrl = String(c.env.OTOMAX_RELAY_URL || ''), relaySecret = String(c.env.OTOMAX_RELAY_SECRET || '');
  try {
    const url = new URL(relayUrl);
    if (url.protocol !== 'https:' || !url.pathname.endsWith('/otomax-relay.php') || url.search || url.hash || relaySecret.length < 32) return c.json({ error: 'OTOMAX_RELAY_URL HTTPS dan OTOMAX_RELAY_SECRET belum dikonfigurasi dengan benar.' }, 503);
  } catch { return c.json({ error: 'Relay Otomax belum dikonfigurasi.' }, 503); }
  const payload: Record<string,string> = { apiCenter: validApiCenter(config.apiCenter), authMode: config.authMode, memberID: config.memberId, product, qty, dest, refID };
  try {
    if (config.authMode === 'sign' && config.signEncrypted) payload.sign = await decryptSecret(config.signEncrypted, c.env.SESSION_SECRET);
    else if (config.authMode === 'pin_password' && config.pinEncrypted && config.passwordEncrypted) {
      payload.pin = await decryptSecret(config.pinEncrypted, c.env.SESSION_SECRET);
      payload.password = await decryptSecret(config.passwordEncrypted, c.env.SESSION_SECRET);
    } else return c.json({ error: 'Kredensial Otomax belum lengkap untuk metode autentikasi terpilih.' }, 409);
    const previous = await c.env.DB.prepare("SELECT id FROM provider_request_logs WHERE provider='otomax-api' AND mode='transaction_test' AND request_ref=? LIMIT 1").bind(refID).first<any>();
    if (previous) return c.json({ error: 'REFID ini sudah pernah dipakai untuk tes transaksi. Periksa hasil sebelumnya atau gunakan REFID baru; jangan kirim ulang transaksi yang statusnya belum jelas.', refID }, 409);
    const started = Date.now(), logId = crypto.randomUUID();
    await c.env.DB.prepare('INSERT INTO provider_request_logs(id,provider,mode,request_ref,http_status,response_body,duration_ms,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .bind(logId, 'otomax-api', 'transaction_test', refID, 0, 'REQUEST_STARTED — menunggu respons provider', 0, new Date().toISOString()).run();
    const response = await fetch(relayUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-NcPulsa-Otomax-Key': relaySecret }, body: JSON.stringify({ action: 'transaction', payload }), signal: AbortSignal.timeout(30000) });
    const relay = await response.json() as any, providerStatus = Number(relay?.provider_http_status || 0);
    const raw = String(relay?.raw || relay?.error || 'Relay response invalid').slice(0, 8000);
    await c.env.DB.prepare('UPDATE provider_request_logs SET http_status=?,response_body=?,duration_ms=? WHERE id=?')
      .bind(providerStatus, raw, Date.now() - started, logId).run();
    if (!response.ok || relay?.ok !== true) return c.json({ error: relay?.error || 'Relay Otomax gagal dihubungi.', relayHttpStatus: response.status, refID }, 502);
    if (providerStatus < 200 || providerStatus >= 300) return c.json({ error: 'Provider Otomax tidak menerima permintaan transaksi tes.', providerHttpStatus: providerStatus, raw, refID }, 502);
    const patterns = config.responsePatterns || [...DEFAULT_PATTERNS];
    let parsed: any = { matched: false, status: 'unknown', message: 'Tidak ada pola respons yang cocok. Periksa status langsung di Otomax.' };
    for (const item of [...patterns].filter(p => p.enabled).sort((a,b) => a.priority-b.priority)) {
      const match = new RegExp(item.pattern, 'i').exec(raw);
      if (match) { parsed = { matched: true, patternId: item.id, label: item.label, status: item.status, captures: match.groups || {} }; break; }
    }
    return c.json({ ok: true, refID, providerHttpStatus: providerStatus, raw, parsed, warning: 'Permintaan trx sudah dikirim. Ini dapat menjadi transaksi sungguhan dan memotong saldo provider.' });
  } catch (error) { return c.json({ error: error instanceof Error ? error.message : 'Gagal menghubungi relay Otomax.', refID }, 502); }
});

router.post('/balance', async c => {
  const actor = c.get('admin');
  if (!['Super Admin', 'Developer'].includes(String(actor?.role || '')))
    return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengecek saldo Otomax.', stage: 'permission' }, 403);
  const config = await readConfig(c.env.DB);
  if (!config.memberId || !config.authMode)
    return c.json({ error: 'Member ID atau metode autentikasi Otomax belum diisi. Buka Pengaturan Otomax, lengkapi kredensial, lalu simpan.', stage: 'credentials', hint: 'Periksa Member ID dan metode SIGN atau PIN + Password.' }, 409);

  const relayUrl = String(c.env.OTOMAX_RELAY_URL || '').trim();
  const relaySecret = String(c.env.OTOMAX_RELAY_SECRET || '');
  if (!relayUrl) return c.json({ error: 'Tahap 1/3 gagal: URL relay Otomax belum diisi pada konfigurasi Worker.', stage: 'relay_config', hint: 'Isi OTOMAX_RELAY_URL dengan URL HTTPS lengkap yang berakhir /otomax-relay.php.' }, 503);
  if (relaySecret.length < 32) return c.json({ error: 'Tahap 1/3 gagal: secret relay Otomax belum ada atau kurang dari 32 karakter.', stage: 'relay_config', hint: 'Atur OTOMAX_RELAY_SECRET pada Worker dengan secret yang sama persis seperti di config-otomax.php. Jangan kirim secret ke chat.' }, 503);
  try {
    const url = new URL(relayUrl);
    if (url.protocol !== 'https:' || !url.pathname.endsWith('/otomax-relay.php') || url.search || url.hash)
      return c.json({ error: 'Tahap 1/3 gagal: URL relay harus HTTPS dan path harus berakhir /otomax-relay.php tanpa query atau hash.', stage: 'relay_config', hint: 'Periksa nilai OTOMAX_RELAY_URL pada Worker.' }, 503);
  } catch {
    return c.json({ error: 'Tahap 1/3 gagal: format OTOMAX_RELAY_URL tidak valid.', stage: 'relay_config', hint: 'Gunakan URL HTTPS publik untuk file otomax-relay.php.' }, 503);
  }

  let payload: Record<string,string> = { apiCenter: validApiCenter(config.apiCenter), authMode: config.authMode, memberID: config.memberId };
  try {
    if (config.authMode === 'sign' && config.signEncrypted) payload.sign = await decryptSecret(config.signEncrypted, c.env.SESSION_SECRET);
    else if (config.authMode === 'pin_password' && config.pinEncrypted && config.passwordEncrypted) {
      payload.pin = await decryptSecret(config.pinEncrypted, c.env.SESSION_SECRET);
      payload.password = await decryptSecret(config.passwordEncrypted, c.env.SESSION_SECRET);
    } else return c.json({ error: 'Kredensial Otomax belum lengkap untuk metode autentikasi terpilih.', stage: 'credentials', hint: 'Simpan ulang SIGN atau PIN dan Password yang benar.' }, 409);
  } catch {
    return c.json({ error: 'Kredensial Otomax tidak dapat dibuka. Periksa SESSION_SECRET Worker; jangan mengubahnya sembarangan karena dapat memengaruhi data terenkripsi lain.', stage: 'credentials_decrypt' }, 500);
  }

  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(relayUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-NcPulsa-Otomax-Key': relaySecret },
      body: JSON.stringify({ action: 'balance', payload }),
      signal: AbortSignal.timeout(30000)
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return c.json({
      error: 'Tahap 2/3 gagal: Worker tidak berhasil menghubungi hosting relay Otomax.',
      stage: 'worker_to_relay',
      hint: 'Periksa DNS, SSL/HTTPS, hosting, firewall, dan URL relay. Ini belum membuktikan masalah whitelist IP Otomax.',
      diagnostics: { error: detail, relayUrl: relayUrl.replace(/\?.*$/, '') }
    }, 502);
  }

  let relay: any;
  const relayText = await response.text();
  try { relay = JSON.parse(relayText); }
  catch (parseError) {
    const contentType = response.headers.get('content-type') || '(tidak dikirim)';
    const safePreview = relayText.slice(0, 1600)
      .replace(/("(?:sign|pin|password|secret|memberID)"\s*:\s*")[^"]*"/gi, '$1[DISEMBUNYIKAN]"')
      .replace(/((?:sign|pin|password|secret|memberID)=)[^&\s"'<>]+/gi, '$1[DISEMBUNYIKAN]');
    return c.json({
      error: 'Tahap 2/3 gagal: respons hosting relay bukan JSON valid.',
      stage: 'relay_response',
      relayHttpStatus: response.status,
      relayContentType: contentType,
      relayBodyPreview: safePreview || '(body respons kosong)',
      diagnostics: {
        parseError: parseError instanceof Error ? parseError.message : String(parseError),
        responseBytes: new TextEncoder().encode(relayText).length,
        relayUrl: relayUrl.replace(/\?.*$/, '')
      },
      hint: 'Periksa cuplikan respons. HTML biasanya menunjukkan halaman error hosting/WAF; body kosong menunjukkan PHP berhenti sebelum mengirim JSON. Jangan kirim secret atau kredensial.'
    }, 502);
  }

  const providerStatus = Number(relay?.provider_http_status || 0);
  const raw = String(relay?.raw || relay?.error || 'Respons relay kosong').slice(0, 8000);
  const diagnostics = relay?.diagnostics && typeof relay.diagnostics === 'object' ? relay.diagnostics : undefined;
  const duration = Date.now() - started;
  await c.env.DB.prepare('INSERT INTO provider_request_logs(id,provider,mode,request_ref,http_status,response_body,duration_ms,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), 'otomax-api', 'balance', 'balance:' + Date.now(), providerStatus || response.status, JSON.stringify({ raw, relayError: relay?.error || null, diagnostics: diagnostics || null }).slice(0, 8000), duration, new Date().toISOString()).run();

  if (!response.ok || relay?.ok !== true) {
    const relayStatus = response.status;
    let hint = String(relay?.hint || '');
    if (relayStatus === 401) hint = 'HTTP 401 dari hosting relay: secret di Worker OTOMAX_RELAY_SECRET tidak sama dengan NCPULSA_OTOMAX_RELAY_SECRET pada config-otomax.php.';
    else if (relayStatus === 404) hint = 'HTTP 404: periksa lokasi file otomax-relay.php dan path OTOMAX_RELAY_URL.';
    else if (relayStatus === 403) hint = 'HTTP 403 dari hosting: periksa aturan keamanan, .htaccess, ModSecurity, atau firewall hosting.';
    return c.json({ error: relay?.error || 'Hosting relay menolak permintaan cek saldo.', stage: 'relay_to_host', relayHttpStatus: relayStatus, diagnostics, hint }, 502);
  }

  const ipMismatch = /(?:alamat\s+ip|ip\s+address)\s*[:=]?\s*((?:\d{1,3}\.){3}\d{1,3})[^\r\n]{0,120}(?:tidak\s+sesuai|not\s+match|mismatch|not\s+allowed|not\s+whitelisted)/i.exec(raw);
  if (ipMismatch) {
    return c.json({
      error: 'Otomax menolak alamat IP sumber koneksi.',
      stage: 'provider_ip_not_whitelisted',
      providerHttpStatus: providerStatus,
      rejectedIp: ipMismatch[1],
      raw,
      diagnostics,
      hint: 'IP yang disebut dalam respons adalah alamat yang ditolak Otomax. Minta provider memastikan apakah alamat tersebut merupakan IPv4 publik outbound hosting NcPulsa dan apakah sudah di-whitelist.'
    }, 502);
  }

  if (providerStatus < 200 || providerStatus >= 300) {
    const accessDenied = providerStatus === 401 || providerStatus === 403 || /forbidden|unauthori[sz]ed|whitelist|alamat\s+ip|ip.?not.?allowed|access denied/i.test(raw);
    return c.json({
      error: 'Tahap 3/3: IP Center Otomax sudah merespons, tetapi permintaan cek saldo ditolak.',
      stage: 'provider_rejected',
      providerHttpStatus: providerStatus,
      raw,
      diagnostics,
      hint: accessDenied
        ? 'Kemungkinan akses akun/IP ditolak. Minta provider Otomax memeriksa apakah IPv4 publik OUTBOUND hosting ncpulsa.my.id sudah di-whitelist, sekaligus verifikasi Member ID dan SIGN/PIN/Password. Minta hosting memastikan IP outbound statis; jangan memakai IP server masuk atau IP Cloudflare.'
        : 'Periksa kode HTTP dan respons mentah provider. Pastikan IP Center, Member ID, metode autentikasi, dan status akun benar.'
    }, 502);
  }

  const accessDeniedText = /forbidden|unauthori[sz]ed|whitelist|ip.?not.?allowed|access denied/i.test(raw);
  return c.json({
    ok: true,
    providerHttpStatus: providerStatus,
    raw,
    diagnostics: {
      stage: 'complete',
      message: 'Worker → hosting relay → IP Center berhasil dijangkau.',
      relayHttpStatus: response.status,
      providerHttpStatus: providerStatus,
      durationMs: duration,
      ...(diagnostics || {}),
      ...(accessDeniedText ? { warning: 'Respons HTTP sukses tetapi teks provider memuat indikasi penolakan akses. Periksa whitelist dan kredensial.' } : {})
    },
    hint: accessDeniedText ? 'Periksa whitelist IPv4 publik outbound hosting dan kredensial akun ke provider.' : 'Koneksi jaringan berhasil. Periksa isi respons saldo di bawah.'
  });
});

export default router;
