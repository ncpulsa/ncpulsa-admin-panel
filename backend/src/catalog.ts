import { Hono } from 'hono';
import { audit, decryptSecret, encryptSecret } from './security';
import type { Env } from './types';
import { requestDigiflazzPriceList } from './digiflazz-service';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
const PROVIDER = 'digiflazz-catalog';
const MODE = 'production';
const ENDPOINT = 'https://api.digiflazz.com/v1/price-list';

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

async function readCredentials(db: D1Database, secret: string) {
  const row = await db.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?').bind(PROVIDER, MODE).first<any>();
  let config: any = {};
  try { config = JSON.parse(String(row?.config_json || '{}')); } catch {}
  return {
    username: String(config.username || ''),
    apiKey: config.apiKeyEncrypted ? await decryptSecret(String(config.apiKeyEncrypted), secret) : '',
    configured: !!(config.username && config.apiKeyEncrypted)
  };
}

router.get('/credentials', async c => {
  const cfg = await readCredentials(c.env.DB, c.env.SESSION_SECRET);
  return c.json({ username: cfg.username, configured: cfg.configured, mode: 'production', endpoint: ENDPOINT });
});

router.post('/credentials', async c => {
  const body = await c.req.json<any>().catch(() => ({}));
  const username = String(body.username || '').trim();
  const apiKey = String(body.apiKey || '').trim();
  if (!/^[A-Za-z0-9_.-]{3,100}$/.test(username)) return c.json({ error: 'Username API Buyer tidak valid.' }, 400);
  if (apiKey && (apiKey.length < 8 || apiKey.length > 256)) return c.json({ error: 'API Key tidak valid.' }, 400);
  const old = await c.env.DB.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?').bind(PROVIDER, MODE).first<any>();
  let config: any = {};
  try { config = JSON.parse(String(old?.config_json || '{}')); } catch {}
  config.username = username;
  if (apiKey) config.apiKeyEncrypted = await encryptSecret(apiKey, c.env.SESSION_SECRET);
  if (!config.apiKeyEncrypted) return c.json({ error: 'API Key wajib diisi saat konfigurasi pertama.' }, 400);
  const now = new Date().toISOString();
  await c.env.DB.prepare('INSERT INTO provider_settings(id,provider,mode,config_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(provider,mode) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at')
    .bind('digiflazz-catalog-production', PROVIDER, MODE, JSON.stringify(config), now).run();
  await audit(c, 'catalog.digiflazz.credentials_updated', 'provider', PROVIDER, { usernameUpdated: true, apiKeyUpdated: !!apiKey, mode: MODE });
  return c.json({ ok: true, username, configured: true, mode: MODE });
});

async function fetchPriceList(username: string, apiKey: string, cmd: 'prepaid' | 'pasca', env: Env) {
  return requestDigiflazzPriceList({ username, apiKey }, cmd, env);
}

function safeName(value: unknown, max = 120) {
  const s = String(value ?? '').trim();
  return s.length > 0 && s.length <= max ? s : '';
}

router.post('/sync', async c => {
  const cfg = await readCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!cfg.configured || !cfg.apiKey) return c.json({ error: 'Username dan API Key katalog Production belum disimpan.' }, 400);

  const previous = await c.env.DB.prepare("SELECT created_at FROM sync_logs WHERE provider=? AND mode=? ORDER BY created_at DESC LIMIT 1")
    .bind(PROVIDER, MODE).first<any>();
  if (previous && Date.now() - Date.parse(String(previous.created_at)) < 5 * 60 * 1000) {
    const retryAt = new Date(Date.parse(String(previous.created_at)) + 5 * 60 * 1000).toISOString();
    return c.json({ error: 'Batas API daftar harga: sinkronisasi seluruh katalog maksimal sekali setiap 5 menit.', retry_at: retryAt }, 429);
  }

  const latestHealthRun = await c.env.DB.prepare(
    'SELECT started_at FROM provider_product_health_runs ORDER BY bucket DESC LIMIT 1'
  ).first<any>();
  if (latestHealthRun?.started_at && Date.now() - Date.parse(String(latestHealthRun.started_at)) < 5 * 60 * 1000) {
    const retryAt = new Date(Date.parse(String(latestHealthRun.started_at)) + 5 * 60 * 1000).toISOString();
    return c.json({ error: 'Pemeriksaan status produk otomatis baru saja berjalan. Tunggu hingga jendela API lima menit berikutnya.', retry_at: retryAt }, 429);
  }

  const bucket = Math.floor(Date.now() / 300000);
  const lockTime = new Date().toISOString();
  const priceListLock = await c.env.DB.prepare(
    "INSERT OR IGNORE INTO provider_price_list_locks(bucket,source,started_at) VALUES(?,'manual_sync',?)"
  ).bind(bucket, lockTime).run();
  if (Number(priceListLock.meta?.changes || 0) !== 1) {
    return c.json({ error: 'Pemeriksaan daftar harga sudah berjalan pada jendela lima menit ini.', retry_at: new Date((bucket + 1) * 300000).toISOString() }, 429);
  }

  const syncId = crypto.randomUUID(), started = new Date().toISOString(), startedMs = Date.now();
  await c.env.DB.prepare('INSERT INTO sync_logs(id,provider,mode,status,started_at,created_at) VALUES(?,?,?,?,?,?)')
    .bind(syncId, PROVIDER, MODE, 'running', started, started).run();
  try {
    const [prepaid, postpaid] = await Promise.all([
      fetchPriceList(cfg.username, cfg.apiKey, 'prepaid', c.env),
      fetchPriceList(cfg.username, cfg.apiKey, 'pasca', c.env)
    ]);
    const rows = [
      ...prepaid.map(p => ({ ...p, _type: 'prepaid' })),
      ...postpaid.map(p => ({ ...p, _type: 'postpaid' }))
    ];
    if (!rows.length) throw new Error('API mengembalikan katalog kosong; database tidak diubah.');
    const unique = new Map<string, any>();
    for (const p of rows) {
      const sku = safeName(p.buyer_sku_code, 100);
      const name = safeName(p.product_name, 160);
      const category = safeName(p.category, 100);
      // Some provider rows omit brand even though the SKU/name/category are valid.
      // Keep those products in the catalog and use their service category as display brand.
      const brand = safeName(p.brand, 100) || category;
      if (!sku || !name || !category) continue;
      const rawPrice = p._type === 'prepaid' ? p.price : p.admin;
      const price = Number(rawPrice);
      if (!Number.isSafeInteger(price) || price < 0) continue;
      const description = String(p.desc ?? '').trim().slice(0, 1000);
      unique.set(sku, { sku, name, category, brand, price, description,
        active: p.buyer_product_status === true && p.seller_product_status === true,
        type: p._type });
    }
    const catalogProducts = [...unique.values()];
    if (!catalogProducts.length) throw new Error('Tidak ada item katalog dengan struktur valid; database tidak diubah.');

    // Only products enabled by both Digiflazz sides are exposed in the admin catalog.
    // Previously imported SKUs that Digiflazz has disabled are marked provider-inactive
    // and therefore disappear from the panel/member API without deleting their history.
    const products = catalogProducts.filter(p => p.active);
    const providerInactive = catalogProducts.filter(p => !p.active);
    const now = new Date().toISOString();
    const deactivateStatements = providerInactive.map(p =>
      c.env.DB.prepare('UPDATE products SET provider_active=0,last_synced_at=?,updated_at=? WHERE provider_sku=?')
        .bind(now, now, p.sku)
    );
    for (let i = 0; i < deactivateStatements.length; i += 80) {
      await c.env.DB.batch(deactivateStatements.slice(i, i + 80));
    }
    const categories = new Map<string, string>();
    for (const p of products) {
      const key = p.category.toLocaleLowerCase('id-ID');
      if (!categories.has(key)) {
        const existing = await c.env.DB.prepare('SELECT id FROM categories WHERE name=?').bind(p.category).first<any>();
        const id = String(existing?.id || crypto.randomUUID());
        if (!existing) await c.env.DB.prepare('INSERT INTO categories(id,name,slug,sort_order,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
          .bind(id, p.category, (p.category.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'kategori') + '-' + id.slice(0, 6), 0, 'active', now, now).run();
        categories.set(key, id);
      }
    }

    let inserted = 0, updated = 0;
    const statements: D1PreparedStatement[] = [];
    for (const p of products) {
      const categoryId = categories.get(p.category.toLocaleLowerCase('id-ID'))!;
      const existing = await c.env.DB.prepare('SELECT id,selling_price,cost_price,pricing_mode FROM products WHERE provider_sku=?').bind(p.sku).first<any>();
      const id = String(existing?.id || crypto.randomUUID());
      const mode = existing?.pricing_mode === 'manual' ? 'manual' : 'automatic';
      const oldCost = existing ? Number(existing.cost_price) || 0 : 0;
      const oldSelling = existing ? Number(existing.selling_price) || 0 : 0;
      // Keep the existing nominal profit for both automatic and manual product prices.
      // A provider cost increase/decrease moves the member-facing price by the same delta.
      const selling = existing
        ? p.price + Math.max(0, oldSelling - oldCost)
        : p.price + 1000;
      statements.push(c.env.DB.prepare(`INSERT INTO products(id,provider_sku,name,category_id,brand,cost_price,selling_price,pricing_mode,status,product_type,provider_description,last_synced_at,created_at,updated_at,provider_active)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)
        ON CONFLICT(provider_sku) DO UPDATE SET name=excluded.name,category_id=excluded.category_id,brand=excluded.brand,cost_price=excluded.cost_price,selling_price=excluded.selling_price,product_type=excluded.product_type,provider_description=excluded.provider_description,provider_active=1,last_synced_at=excluded.last_synced_at,updated_at=excluded.updated_at`)
        .bind(id,p.sku,p.name,categoryId,p.brand,p.price,selling,mode,p.active?'active':'inactive',p.type,p.description,now,now,now));
      // Initialize margin snapshots for newly matching manual rules. Existing snapshots
      // are deliberately not overwritten when provider cost changes.
      statements.push(c.env.DB.prepare(`INSERT OR IGNORE INTO price_rule_product_margins(rule_id,product_id,markup_amount,created_at,updated_at)
        SELECT pr.id,?,MAX(0,pr.markup_value-?),?,? FROM price_rules pr
        WHERE pr.markup_type='manual' AND (pr.scope='level' OR
          (pr.scope='product' AND pr.scope_id=?) OR
          (pr.scope='category' AND pr.scope_id=?) OR
          (pr.scope='brand' AND pr.scope_id=?) OR pr.scope='default')`)
        .bind(id,p.price,now,now,id,categoryId,p.brand));
      if (existing) {
        const costDelta = p.price - oldCost;
        // Per-member manual overrides follow the same cost delta while retaining
        // their individual nominal margin. Clamp at provider cost to prevent losses.
        if (costDelta !== 0) {
          statements.push(c.env.DB.prepare(`UPDATE user_prices
            SET selling_price=?+COALESCE(
              (SELECT upm.markup_amount FROM user_price_product_margins upm
               WHERE upm.user_id=user_prices.user_id AND upm.product_id=user_prices.product_id),
              MAX(0,user_prices.selling_price-?)
            ),updated_at=?
            WHERE product_id=?
              AND (user_prices.selling_price>=? OR EXISTS(
                SELECT 1 FROM user_price_product_margins upm
                WHERE upm.user_id=user_prices.user_id AND upm.product_id=user_prices.product_id
              ))`)
            .bind(p.price,oldCost,now,id,oldCost));
        }
        updated++;
      } else inserted++;
    }
    for (let i = 0; i < statements.length; i += 80) await c.env.DB.batch(statements.slice(i, i + 80));
    const summary = { total: products.length, prepaid: products.filter(p => p.type === 'prepaid').length,
      postpaid: products.filter(p => p.type === 'postpaid').length, inserted, updated,
      inactive: providerInactive.length, skipped: rows.length - catalogProducts.length };
    const finished = new Date().toISOString();
    await c.env.DB.prepare("UPDATE sync_logs SET status='success',finished_at=?,summary=? WHERE id=?")
      .bind(finished, JSON.stringify(summary), syncId).run();
    await audit(c, 'catalog.digiflazz.production_synced', 'catalog', syncId, summary);
    return c.json({ ok: true, mode: MODE, summary, started_at: started, finished_at: finished, duration_ms: Date.now() - startedMs });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Sinkronisasi katalog gagal.';
    await c.env.DB.prepare("UPDATE sync_logs SET status='failed',finished_at=?,summary=? WHERE id=?")
      .bind(new Date().toISOString(), JSON.stringify({ error: message.slice(0, 500) }), syncId).run();
    return c.json({ error: message }, 502);
  }
});

router.get('/logs', async c => {
  const rows = await c.env.DB.prepare('SELECT id,status,started_at,finished_at,summary,created_at FROM sync_logs WHERE provider=? AND mode=? ORDER BY created_at DESC LIMIT 20')
    .bind(PROVIDER, MODE).all();
  return c.json({ items: rows.results });
});

export default router;
