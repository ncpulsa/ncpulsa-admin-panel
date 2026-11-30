import type { Env } from './types';
import { getDigiflazzCredentials, requestDigiflazzPriceList } from './digiflazz-service';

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

/**
 * Read-only catalogue health monitor. It never sends a purchase or status-check
 * transaction. One full catalogue refresh per five-minute cron bucket is allowed.
 */
export async function refreshDigiflazzProductHealth(env: Env): Promise<void> {
  const credentials = await getDigiflazzCredentials(env.DB, env.SESSION_SECRET);
  if (!credentials.configured) return;

  // Coordinate with the admin's full catalogue sync so the official price-list
  // endpoint is never polled twice inside Digiflazz's five-minute window.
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
  const lock = await env.DB.prepare(
    "INSERT OR IGNORE INTO provider_product_health_runs(bucket,status,started_at) VALUES(?,'running',?)"
  ).bind(bucket, startedAt).run();
  if (Number(lock.meta?.changes || 0) !== 1) return;

  try {
    const [prepaid, postpaid] = await Promise.all([
      requestDigiflazzPriceList(credentials, 'prepaid', env),
      requestDigiflazzPriceList(credentials, 'pasca', env)
    ]);
    const bySku = new Map<string, any>();
    for (const row of [...prepaid, ...postpaid]) {
      const sku = String(row?.buyer_sku_code || '').trim();
      if (!sku || sku.length > 100) continue;
      bySku.set(sku, { sku, ...classifyDigiflazzProductHealth(row) });
    }
    if (bySku.size === 0) throw new Error('Katalog Digiflazz kosong atau tidak memiliki SKU valid; status lama dipertahankan.');

    const checkedAt = new Date().toISOString();
    const statements = [...bySku.values()].map((item) =>
      env.DB.prepare(`INSERT INTO provider_product_health(
        provider_sku,status,message,buyer_product_status,seller_product_status,stock,unlimited_stock,checked_at
      ) VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(provider_sku) DO UPDATE SET
        status=excluded.status,message=excluded.message,
        buyer_product_status=excluded.buyer_product_status,
        seller_product_status=excluded.seller_product_status,
        stock=excluded.stock,unlimited_stock=excluded.unlimited_stock,
        checked_at=excluded.checked_at`)
        .bind(item.sku, item.status, item.message,
          item.buyer === true || item.buyer === 1 ? 1 : item.buyer === false || item.buyer === 0 ? 0 : null,
          item.seller === true || item.seller === 1 ? 1 : item.seller === false || item.seller === 0 ? 0 : null,
          item.stock, item.unlimited ? 1 : 0, checkedAt)
    );
    for (let i = 0; i < statements.length; i += 80) {
      await env.DB.batch(statements.slice(i, i + 80));
    }

    // Keep the existing purchase guard authoritative: unavailable SKUs are blocked
    // at checkout, while a SKU that becomes healthy again is re-enabled by this verified feed.
    const activeUpdates = [...bySku.values()]
      .filter(item => item.status === 'normal' || item.status === 'gangguan' || item.status === 'stok_habis')
      .map((item) =>
        env.DB.prepare('UPDATE products SET provider_active=?,updated_at=? WHERE provider_sku=?')
          .bind(item.status === 'normal' ? 1 : 0, checkedAt, item.sku)
      );
    for (let i = 0; i < activeUpdates.length; i += 80) {
      await env.DB.batch(activeUpdates.slice(i, i + 80));
    }

    const summary = {
      checked: bySku.size,
      normal: [...bySku.values()].filter(x => x.status === 'normal').length,
      gangguan: [...bySku.values()].filter(x => x.status === 'gangguan').length,
      stok_habis: [...bySku.values()].filter(x => x.status === 'stok_habis').length,
      tidak_diketahui: [...bySku.values()].filter(x => x.status === 'tidak_diketahui').length
    };
    await env.DB.prepare("UPDATE provider_product_health_runs SET status='success',finished_at=?,summary=? WHERE bucket=?")
      .bind(checkedAt, JSON.stringify(summary), bucket).run();
  } catch (error) {
    const message = (error instanceof Error ? error.message : 'Health check failed').slice(0, 500);
    await env.DB.prepare("UPDATE provider_product_health_runs SET status='failed',finished_at=?,summary=? WHERE bucket=?")
      .bind(new Date().toISOString(), JSON.stringify({ error: message }), bucket).run();
    console.error('DIGIFLAZZ_PRODUCT_HEALTH_FAILED', message);
  }
}
