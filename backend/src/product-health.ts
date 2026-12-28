import type { Env } from './types';
import { getDigiflazzCredentials, requestDigiflazzPriceList } from './digiflazz-service';


export const DIGIFLAZZ_PRICE_MIN_MARGIN = 100;
export const DIGIFLAZZ_PRICE_MAX_AGE_MS = 12 * 60 * 1000;

export function readDigiflazzProviderPrice(row: any, productType: 'prepaid' | 'postpaid'): number | null {
  const raw = productType === 'prepaid' ? row?.price : row?.admin;
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const price = Number(raw);
  return Number.isSafeInteger(price) && price >= 0 ? price : null;
}


export function readDigiflazzPriceSnapshot(snapshotJson: unknown, skuValue: unknown): number | null {
  const sku = String(skuValue || '').trim();
  if (!sku || snapshotJson === null || snapshotJson === undefined) return null;
  try {
    const snapshot = typeof snapshotJson === 'string' ? JSON.parse(snapshotJson) : snapshotJson;
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null;
    const raw = (snapshot as Record<string, unknown>)[sku];
    if (raw === null || raw === undefined || String(raw).trim() === '') return null;
    const price = Number(raw);
    return Number.isSafeInteger(price) && price >= 0 ? price : null;
  } catch { return null; }
}

export function evaluateDigiflazzProviderPrice(input: {
  providerPrice: unknown;
  checkedAt: unknown;
  sellingPrice: unknown;
  now?: number;
  minMargin?: number;
  maxAgeMs?: number;
}): { ok: true; cost: number; profit: number } | { ok: false; reason: 'missing' | 'invalid' | 'stale' | 'margin' } {
  if (input.providerPrice === null || input.providerPrice === undefined || input.checkedAt === null || input.checkedAt === undefined) {
    return { ok: false, reason: 'missing' };
  }
  const cost = Number(input.providerPrice);
  const selling = Number(input.sellingPrice);
  const checkedAt = Date.parse(String(input.checkedAt));
  const now = input.now ?? Date.now();
  const maxAgeMs = input.maxAgeMs ?? DIGIFLAZZ_PRICE_MAX_AGE_MS;
  const minMargin = input.minMargin ?? DIGIFLAZZ_PRICE_MIN_MARGIN;
  if (!Number.isSafeInteger(cost) || cost < 0 || !Number.isSafeInteger(selling) || selling < 0 ||
      !Number.isFinite(checkedAt) || !Number.isFinite(now) || !Number.isSafeInteger(minMargin) || minMargin < 0) {
    return { ok: false, reason: 'invalid' };
  }
  const age = now - checkedAt;
  if (age < -60_000 || age > maxAgeMs) return { ok: false, reason: 'stale' };
  const profit = selling - cost;
  if (profit < minMargin) return { ok: false, reason: 'margin' };
  return { ok: true, cost, profit };
}

export type DigiflazzProductHealth = {
  status: 'normal' | 'gangguan' | 'stok_habis' | 'tidak_diketahui';
  message: string;
  buyer: unknown;
  seller: unknown;
  stock: number | null;
  unlimited: boolean;
};

export function classifyDigiflazzProductHealth(row: any): DigiflazzProductHealth {
  const buyer = row?.buyer_product_status;
  const seller = row?.seller_product_status;
  const unlimited = row?.unlimited_stock === true || row?.unlimited_stock === 1;
  const stockValue = Number(row?.stock);
  const stock = row?.stock === null || row?.stock === undefined || row?.stock === ''
    ? null : Number.isFinite(stockValue) ? Math.trunc(stockValue) : null;
  let status: DigiflazzProductHealth['status'] = 'tidak_diketahui';
  let message = 'Status produk belum dapat dipastikan dari katalog Digiflazz.';
  if (buyer === false || buyer === 0 || seller === false || seller === 0) {
    status = 'gangguan';
    message = buyer === false || buyer === 0
      ? 'Produk dinonaktifkan untuk Buyer.'
      : 'Produk dinonaktifkan oleh Seller.';
  } else if ((buyer === true || buyer === 1) && (seller === true || seller === 1)) {
    if (!unlimited && stock !== null && stock <= 0) {
      status = 'stok_habis';
      message = 'Stok produk sedang habis.';
    } else {
      status = 'normal';
      message = 'Produk tersedia menurut katalog Digiflazz.';
    }
  }
  return { status, message, buyer, seller, stock, unlimited };
}

const PRODUCT_FAILURE_CODES: Record<string, { status: 'gangguan' | 'stok_habis'; message: string }> = {
  '43': { status: 'gangguan', message: 'SKU tidak ditemukan atau dinonaktifkan di Digiflazz.' },
  '53': { status: 'gangguan', message: 'Produk seller sedang tidak tersedia.' },
  '55': { status: 'gangguan', message: 'Produk sedang mengalami gangguan.' },
  '58': { status: 'gangguan', message: 'Produk sedang dalam jadwal cut off.' },
  '62': { status: 'gangguan', message: 'Seller sedang mengalami gangguan.' },
  '66': { status: 'gangguan', message: 'Seller sedang melakukan perbaikan sistem/cut off.' },
  '68': { status: 'stok_habis', message: 'Stok produk sedang habis.' },
  '70': { status: 'gangguan', message: 'Biller mengalami timeout.' },
  '71': { status: 'gangguan', message: 'Produk sedang tidak stabil.' }
};

export function classifyDigiflazzFailureCode(rcValue: unknown): { status: 'gangguan' | 'stok_habis'; message: string } | null {
  return PRODUCT_FAILURE_CODES[String(rcValue ?? '').trim()] || null;
}

/** Record only documented SKU-level failure codes from a real provider response. */
export async function markDigiflazzProductFailure(db: D1Database, skuValue: string, rcValue: unknown): Promise<void> {
  const sku = String(skuValue || '').trim();
  const failure = classifyDigiflazzFailureCode(rcValue);
  if (!sku || sku.length > 100 || !failure) return;
  const now = new Date().toISOString();
  const failureUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  await db.batch([
    db.prepare(`INSERT INTO provider_product_health(
      provider_sku,status,message,buyer_product_status,seller_product_status,stock,unlimited_stock,checked_at,failure_until
    ) VALUES(?,?,?,NULL,NULL,NULL,0,?,?)
    ON CONFLICT(provider_sku) DO UPDATE SET
      status=excluded.status,message=excluded.message,
      checked_at=excluded.checked_at,failure_until=excluded.failure_until`)
      .bind(sku, failure.status, failure.message, now, failureUntil),
    db.prepare('UPDATE products SET provider_active=0,updated_at=? WHERE provider_sku=?')
      .bind(now, sku)
  ]);
}

/**
 * Read-only catalogue health monitor. It never sends a purchase or status-check
 * transaction. One full catalogue refresh per five-minute cron bucket is allowed.
 */

export async function refreshDigiflazzProductHealth(env: Env): Promise<void> {
  const credentials = await getDigiflazzCredentials(env.DB, env.SESSION_SECRET);
  if (!credentials.configured) return;

  // Refresh provider prices every five minutes in the background.
  // Full catalogue-health writes remain on a six-hour cadence to limit D1 usage.
  const latestCatalogSync = await env.DB.prepare(
    "SELECT created_at FROM sync_logs WHERE provider='digiflazz-catalog' AND mode='production' ORDER BY created_at DESC LIMIT 1"
  ).first<any>();
  if (latestCatalogSync?.created_at) {
    const elapsed = Date.now() - Date.parse(String(latestCatalogSync.created_at));
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 5 * 60 * 1000) return;
  }

  const bucket = Math.floor(Date.now() / 300000);
  const startedAt = new Date().toISOString();
  const priceListLock = await env.DB.prepare(
    "INSERT OR IGNORE INTO provider_price_list_locks(bucket,source,started_at) VALUES(?,'scheduled_health',?)"
  ).bind(bucket, startedAt).run();
  if (Number(priceListLock.meta?.changes || 0) !== 1) return;

  const latestHealthRun = await env.DB.prepare(
    "SELECT finished_at FROM provider_product_health_runs WHERE status='success' AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1"
  ).first<any>();
  const lastHealthAt = latestHealthRun?.finished_at ? Date.parse(String(latestHealthRun.finished_at)) : NaN;
  let refreshHealth = !Number.isFinite(lastHealthAt) || Date.now() - lastHealthAt >= 6 * 60 * 60 * 1000;
  if (refreshHealth) {
    const lock = await env.DB.prepare(
      "INSERT OR IGNORE INTO provider_product_health_runs(bucket,status,started_at) VALUES(?,'running',?)"
    ).bind(bucket, startedAt).run();
    refreshHealth = Number(lock.meta?.changes || 0) === 1;
  }

  try {
    const [prepaid, postpaid] = await Promise.all([
      requestDigiflazzPriceList(credentials, 'prepaid', env),
      requestDigiflazzPriceList(credentials, 'pasca', env)
    ]);
    const bySku = new Map<string, any>();
    const prices: Record<string, number> = {};
    const priceRows = [
      ...prepaid.map(row => ({ row, productType: 'prepaid' as const })),
      ...postpaid.map(row => ({ row, productType: 'postpaid' as const }))
    ];
    for (const entry of priceRows) {
      const row = entry.row;
      const sku = String(row?.buyer_sku_code || '').trim();
      if (!sku || sku.length > 100) continue;
      const providerPrice = readDigiflazzProviderPrice(row, entry.productType);
      if (providerPrice !== null) prices[sku] = providerPrice;
      bySku.set(sku, {
        sku,
        providerPrice,
        ...classifyDigiflazzProductHealth(row)
      });
    }
    if (bySku.size === 0 || Object.keys(prices).length === 0)
      throw new Error('Katalog Digiflazz kosong atau tidak memiliki harga SKU valid; snapshot lama dipertahankan.');

    const checkedAt = new Date().toISOString();
    // Keep a compact copy of the complete price-list response so manual catalog
    // imports can use the latest scheduled fetch without making a second Buyer API call.
    const catalogRows = priceRows.map(({ row, productType }) => ({
      ...Object.fromEntries(['buyer_sku_code','product_name','category','brand','price','admin','desc','buyer_product_status','seller_product_status']
        .filter(key => row?.[key] !== undefined)
        .map(key => [key, row[key]])),
      _type: productType
    }));
    await env.DB.prepare(
      'INSERT INTO provider_catalog_snapshots(id,catalog_json,checked_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET catalog_json=excluded.catalog_json,checked_at=excluded.checked_at'
    ).bind(JSON.stringify(catalogRows), checkedAt).run();
    await env.DB.prepare("INSERT INTO provider_price_snapshots(id,prices_json,checked_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET prices_json=excluded.prices_json,checked_at=excluded.checked_at")
      .bind(JSON.stringify(prices), checkedAt).run();

    if (refreshHealth) {
      const statements = [...bySku.values()].map((item) =>
        env.DB.prepare("INSERT INTO provider_product_health(provider_sku,status,message,buyer_product_status,seller_product_status,stock,unlimited_stock,checked_at,provider_price) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(provider_sku) DO UPDATE SET status=CASE WHEN excluded.status IN ('normal','tidak_diketahui') AND provider_product_health.failure_until IS NOT NULL AND datetime(provider_product_health.failure_until)>datetime('now') THEN provider_product_health.status ELSE excluded.status END,message=CASE WHEN excluded.status IN ('normal','tidak_diketahui') AND provider_product_health.failure_until IS NOT NULL AND datetime(provider_product_health.failure_until)>datetime('now') THEN provider_product_health.message ELSE excluded.message END,buyer_product_status=excluded.buyer_product_status,seller_product_status=excluded.seller_product_status,stock=excluded.stock,unlimited_stock=excluded.unlimited_stock,checked_at=excluded.checked_at,provider_price=excluded.provider_price,failure_until=CASE WHEN excluded.status IN ('normal','tidak_diketahui') AND provider_product_health.failure_until IS NOT NULL AND datetime(provider_product_health.failure_until)>datetime('now') THEN provider_product_health.failure_until ELSE NULL END")
          .bind(item.sku, item.status, item.message,
            item.buyer === true || item.buyer === 1 ? 1 : item.buyer === false || item.buyer === 0 ? 0 : null,
            item.seller === true || item.seller === 1 ? 1 : item.seller === false || item.seller === 0 ? 0 : null,
            item.stock, item.unlimited ? 1 : 0, checkedAt, item.providerPrice)
      );
      for (let i = 0; i < statements.length; i += 80) await env.DB.batch(statements.slice(i, i + 80));

      const activeUpdates = [...bySku.values()]
        .filter(item => item.status === 'normal' || item.status === 'gangguan' || item.status === 'stok_habis')
        .map((item) => env.DB.prepare("UPDATE products SET provider_active=CASE WHEN (SELECT status FROM provider_product_health WHERE provider_sku=?)='normal' THEN 1 WHEN (SELECT status FROM provider_product_health WHERE provider_sku=?) IN ('gangguan','stok_habis') THEN 0 ELSE provider_active END,updated_at=? WHERE provider_sku=?")
          .bind(item.sku, item.sku, checkedAt, item.sku));
      for (let i = 0; i < activeUpdates.length; i += 80) await env.DB.batch(activeUpdates.slice(i, i + 80));

      const summary = {
        checked: bySku.size,
        normal: [...bySku.values()].filter(x => x.status === 'normal').length,
        gangguan: [...bySku.values()].filter(x => x.status === 'gangguan').length,
        stok_habis: [...bySku.values()].filter(x => x.status === 'stok_habis').length,
        tidak_diketahui: [...bySku.values()].filter(x => x.status === 'tidak_diketahui').length,
        prices_cached: Object.keys(prices).length
      };
      await env.DB.prepare("UPDATE provider_product_health_runs SET status='success',finished_at=?,summary=? WHERE bucket=?")
        .bind(checkedAt, JSON.stringify(summary), bucket).run();
    }
  } catch (error) {
    const message = (error instanceof Error ? error.message : 'Health check failed').slice(0, 500);
    if (refreshHealth) {
      await env.DB.prepare("UPDATE provider_product_health_runs SET status='failed',finished_at=?,summary=? WHERE bucket=?")
        .bind(new Date().toISOString(), JSON.stringify({ error: message }), bucket).run();
    }
    console.error('DIGIFLAZZ_PRODUCT_HEALTH_FAILED', message);
  }
}
