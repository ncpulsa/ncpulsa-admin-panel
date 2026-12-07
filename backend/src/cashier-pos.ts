import { Hono } from 'hono';
import type { Env, Admin } from './types';
import { auth } from './security';
import { authenticatedCashierId, requireCashierPermission } from './cashier-security';
import { isCashierSaleSafeToResume, reserveCashierSale } from './cashier-sale-reservation';
import { settleCashierSale } from './cashier-sale-settlement-db';
import { getDigiflazzCredentials, requestDigiflazzPrepaid, logDigiflazzRequest, reserveDigiflazzStatusCheck } from './digiflazz-service';

const app = new Hono<{ Bindings: Env; Variables: { admin: Admin } }>();
app.use('*', auth);

function validDestination(value: unknown): string | null {
  const destination = String(value ?? '').trim();
  if (destination.length < 3 || destination.length > 40) return null;
  if (!/^[0-9A-Za-z+*#(). -]+$/.test(destination)) return null;
  return destination;
}

app.post('/quotes', requireCashierPermission('cashier.sell'), async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const productId = String(body.product_id ?? '').trim();
  const destination = validDestination(body.destination);
  const paymentMethod = String(body.payment_method ?? '');
  const memberId = paymentMethod === 'member_wallet' ? String(body.member_id ?? '').trim() : null;
  if (!productId || productId.length > 80 || !destination ||
      !['cash', 'member_wallet'].includes(paymentMethod) ||
      (paymentMethod === 'member_wallet' && (!memberId || memberId.length > 80))) {
    return c.json({ error: 'Data produk, tujuan, atau metode pembayaran tidak valid.' }, 400);
  }

  const product = await c.env.DB.prepare(`
    SELECT p.id,p.name,p.provider_sku,p.product_type,p.cost_price,
      MAX(COALESCE(p.cost_price,0),COALESCE((
        SELECT CASE
          WHEN pr.markup_type='fixed' THEN COALESCE(p.cost_price,0)+pr.markup_value
          WHEN pr.markup_type='percent' THEN -CAST(-(COALESCE(p.cost_price,0)*(1+pr.markup_value/100.0)) AS INTEGER)
          WHEN pr.markup_type='manual' THEN pr.markup_value
          ELSE p.selling_price
        END
        FROM price_rules pr
        WHERE (pr.scope='product' AND pr.scope_id=p.id)
          OR (pr.scope='category' AND pr.scope_id=p.category_id)
          OR (pr.scope='brand' AND pr.scope_id=p.brand)
          OR pr.scope='default'
        ORDER BY CASE pr.scope WHEN 'product' THEN 1 WHEN 'category' THEN 2 WHEN 'brand' THEN 3 ELSE 4 END
        LIMIT 1
      ),p.selling_price)) AS selling_price
    FROM products p JOIN categories cat ON cat.id=p.category_id
    WHERE p.id=? AND p.status='active' AND cat.status='active'
      AND (p.provider_active=1 OR p.provider_sku IS NULL)
  `).bind(productId).first<any>();

  if (!product) return c.json({ error: 'Produk tidak ditemukan atau sedang tidak aktif.' }, 404);
  // This quote endpoint is deliberately prepaid-only. Postpaid requires a separate
  // inquiry snapshot and one-time payment lifecycle; it must never fall through
  // the prepaid sale reservation/provider adapter.
  if (String(product.product_type || '').toLowerCase() !== 'prepaid') {
    return c.json({ error: 'Produk pascabayar belum tersedia di alur kasir ini. Gunakan alur inquiry dan pembayaran pascabayar khusus.' }, 409);
  }
  const amount = Number(product.selling_price);
  const cost = Number(product.cost_price);
  if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(cost) || cost < 0) {
    return c.json({ error: 'Harga produk belum valid. Hubungi admin.' }, 409);
  }

  if (memberId) {
    const member = await c.env.DB.prepare(
      'SELECT id FROM users WHERE id=? AND status="active"'
    ).bind(memberId).first<{ id: string }>();
    if (!member) return c.json({ error: 'Member tidak ditemukan atau tidak aktif.' }, 404);
  }

  const id = crypto.randomUUID();
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString();
  await c.env.DB.prepare(`
    INSERT INTO cashier_quotes
      (id,cashier_admin_id,product_id,destination,selling_price,cost_price,payment_method,member_id,status,expires_at,created_at)
    VALUES (?,?,?,?,?,?,?,?, 'open',?,?)
  `).bind(id, authenticatedCashierId(c.get('admin')), product.id, destination,
    amount, cost, paymentMethod, memberId, expiresAt, createdAt).run();

  c.header('Cache-Control', 'no-store');
  return c.json({
    quote: {
      id, product_id: product.id, product_name: product.name,
      product_type: product.product_type, destination,
      payment_method: paymentMethod, member_id: memberId,
      selling_price: amount, expires_at: expiresAt,
      // A quote is only a price lock. It does not charge a wallet or submit an order.
      payment_status: 'not_paid'
    }
  }, 201);
});


async function sha256Hex(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}

function randomOpaqueToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

// Cashier creates a short-lived QR challenge. The raw token is returned once;
// only its SHA-256 hash is persisted.
app.post('/quotes/:id/authorization', requireCashierPermission('cashier.sell'), async (c) => {
  const ownerId = authenticatedCashierId(c.get('admin'));
  const quoteId = c.req.param('id');
  const quote = await c.env.DB.prepare(`
    SELECT id,cashier_admin_id,product_id,destination,selling_price,payment_method,member_id,status,expires_at
    FROM cashier_quotes WHERE id=? AND cashier_admin_id=?
  `).bind(quoteId, ownerId).first<any>();
  if (!quote) return c.json({ error: 'Penawaran tidak ditemukan.' }, 404);
  if (quote.payment_method !== 'member_wallet' || !quote.member_id) {
    return c.json({ error: 'Penawaran ini tidak menggunakan Saldo Member.' }, 409);
  }
  const now = new Date();
  if (quote.status !== 'open' || Date.parse(quote.expires_at) <= now.getTime()) {
    return c.json({ error: 'Penawaran sudah kedaluwarsa atau tidak aktif.' }, 409);
  }

  const priorApproval = await c.env.DB.prepare(`
    SELECT id FROM cashier_member_authorizations
    WHERE quote_id=? AND status='approved' AND expires_at>?
    LIMIT 1
  `).bind(quoteId, now.toISOString()).first<{ id: string }>();
  if (priorApproval) {
    return c.json({ error: 'Member sudah menyetujui penawaran ini. Lanjutkan proses kasir, jangan buat QR baru.' }, 409);
  }

  // Revoke any previous unapproved challenge for this exact quote.
  await c.env.DB.prepare(`
    UPDATE cashier_member_authorizations SET status='revoked'
    WHERE quote_id=? AND status='pending'
  `).bind(quoteId).run();

  const token = randomOpaqueToken();
  const tokenHash = await sha256Hex(token);
  const id = crypto.randomUUID();
  const expiresAt = new Date(Math.min(now.getTime() + 2 * 60 * 1000, Date.parse(quote.expires_at))).toISOString();
  await c.env.DB.prepare(`
    INSERT INTO cashier_member_authorizations
      (id,token_hash,member_id,quote_id,amount,status,expires_at,created_at)
    VALUES (?,?,?,?,?,'pending',?,?)
  `).bind(id, tokenHash, quote.member_id, quote.id, quote.selling_price, expiresAt, now.toISOString()).run();

  c.header('Cache-Control', 'no-store');
  return c.json({
    authorization: {
      id, token, expires_at: expiresAt,
      // Client renders this opaque token as a QR code; it is not a payment confirmation.
      instruction: 'Minta member memindai QR, memeriksa rincian, lalu menyetujui dari aplikasi NcPulsa.'
    }
  }, 201);
});

app.get('/quotes/:id/authorization', requireCashierPermission('cashier.sell'), async (c) => {
  const ownerId = authenticatedCashierId(c.get('admin'));
  const row = await c.env.DB.prepare(`
    SELECT a.id,a.status,a.expires_at,a.approved_at,a.consumed_at
    FROM cashier_member_authorizations a
    JOIN cashier_quotes q ON q.id=a.quote_id
    WHERE a.quote_id=? AND q.cashier_admin_id=?
    ORDER BY a.created_at DESC LIMIT 1
  `).bind(c.req.param('id'), ownerId).first<any>();
  if (!row) return c.json({ error: 'Persetujuan belum dibuat.' }, 404);
  if (row.status === 'pending' && Date.parse(row.expires_at) <= Date.now()) {
    await c.env.DB.prepare("UPDATE cashier_member_authorizations SET status='expired' WHERE id=? AND status='pending'").bind(row.id).run();
    row.status = 'expired';
  }
  c.header('Cache-Control', 'no-store');
  return c.json({ authorization: row });
});


app.post('/sales/commit', requireCashierPermission('cashier.sell'), async (c) => {
  const ownerId = authenticatedCashierId(c.get('admin'));
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const quoteId = String(body.quote_id ?? '').trim();
  const idempotencyKey = String(c.req.header('Idempotency-Key') || body.idempotency_key || '').trim();
  const paymentMethod = String(body.payment_method ?? '') as 'cash' | 'member_wallet';
  const authorizationId = paymentMethod === 'member_wallet' ? String(body.authorization_id ?? '').trim() : undefined;
  const cashReceived = paymentMethod === 'cash' ? Number(body.cash_received) : undefined;

  if (!quoteId || quoteId.length > 80 || !/^[A-Za-z0-9_-]{8,80}$/.test(idempotencyKey) ||
      !['cash','member_wallet'].includes(paymentMethod) ||
      (paymentMethod === 'member_wallet' && (!authorizationId || authorizationId.length > 80)) ||
      (paymentMethod === 'cash' && !Number.isSafeInteger(cashReceived))) {
    return c.json({ error: 'Data pembayaran atau kunci transaksi tidak valid.' }, 400);
  }

  // Idempotent retries must return the original sale even though its quote
  // has already been consumed. Never dispatch the provider from this branch.
  const priorSale = await c.env.DB.prepare(
    'SELECT id,quote_id,status,provider_ref,provider_message,provider_serial FROM cashier_sales WHERE cashier_admin_id=? AND idempotency_key=?'
  ).bind(ownerId, idempotencyKey).first<any>();
  if (priorSale) {
    if (priorSale.quote_id !== quoteId) {
      return c.json({ error: 'Kunci transaksi sudah digunakan untuk penawaran lain.' }, 409);
    }
    c.header('Cache-Control', 'no-store');
    return c.json({ ok: true, duplicate: true, sale: priorSale,
      message: 'Transaksi ini sudah tercatat. Provider tidak dikirim ulang.' }, 200);
  }

  // Check production readiness before reserving a quote or debiting a wallet.
  const runtime = await c.env.DB.prepare(
    "SELECT production_enabled FROM provider_runtime_settings WHERE provider='digiflazz'"
  ).first<{ production_enabled: number }>();
  if (Number(runtime?.production_enabled || 0) !== 1) {
    return c.json({ error: 'Akses Digiflazz Production sedang nonaktif. Tidak ada pembayaran yang diproses.' }, 409);
  }
  if (!String(c.env.NCPULSA_RELAY_URL || '').trim() || !String(c.env.NCPULSA_RELAY_SECRET || '')) {
    return c.json({ error: 'Relay Digiflazz belum dikonfigurasi. Tidak ada pembayaran yang diproses.' }, 503);
  }
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured) {
    return c.json({ error: 'Kredensial Digiflazz Production belum lengkap. Tidak ada pembayaran yang diproses.' }, 503);
  }

  const quote = await c.env.DB.prepare(`
    SELECT q.id,q.product_id,q.destination,q.selling_price,q.payment_method,q.member_id,q.status,q.expires_at,
      p.provider_sku,p.product_type,p.status AS product_status,p.provider_active
    FROM cashier_quotes q JOIN products p ON p.id=q.product_id
    WHERE q.id=? AND q.cashier_admin_id=?
  `).bind(quoteId, ownerId).first<any>();
  if (!quote) return c.json({ error: 'Penawaran tidak ditemukan.' }, 404);
  if (quote.status !== 'open' || Date.parse(quote.expires_at) <= Date.now()) {
    return c.json({ error: 'Penawaran sudah kedaluwarsa atau sudah digunakan.' }, 409);
  }
  if (quote.payment_method !== paymentMethod ||
      String(quote.product_type || '').toLowerCase() !== 'prepaid' ||
      quote.product_status !== 'active' || Number(quote.provider_active) !== 1 ||
      !String(quote.provider_sku || '').trim()) {
    return c.json({ error: 'Produk tidak lagi memenuhi syarat transaksi prabayar.' }, 409);
  }

  const saleId = crypto.randomUUID();
  const reservation = await reserveCashierSale(c.env.DB, {
    saleId, cashierId: ownerId, quoteId, idempotencyKey,
    now: new Date().toISOString(), paymentMethod,
    ...(paymentMethod === 'cash' ? { cashReceived } : { authorizationId })
  });
  if (!reservation.ok) {
    const status = reservation.reason === 'invalid_input' ? 400 :
      reservation.reason === 'insufficient_balance' ? 409 : 409;
    return c.json({ error:
      reservation.reason === 'insufficient_balance' ? 'Saldo member tidak mencukupi.' :
      reservation.reason === 'payment_not_authorized' ? 'Persetujuan pembayaran member belum valid atau sudah kedaluwarsa.' :
      reservation.reason === 'shift_not_open' ? 'Buka shift kasir terlebih dahulu sebelum melakukan penjualan.' :
      reservation.reason === 'quote_unavailable' ? 'Penawaran sudah tidak tersedia.' :
      reservation.reason === 'reservation_conflict' ? 'Transaksi sedang diproses atau kunci transaksi sudah digunakan.' :
      'Data transaksi tidak valid.'
    }, status);
  }

  if (reservation.duplicate) {
    const existing = await c.env.DB.prepare(
      'SELECT id,status,provider_message,provider_serial FROM cashier_sales WHERE id=? AND cashier_admin_id=?'
    ).bind(reservation.saleId, ownerId).first<any>();
    c.header('Cache-Control', 'no-store');
    return c.json({ ok: true, duplicate: true, sale: existing, message: 'Permintaan ini sudah pernah diterima. Provider tidak dikirim ulang.' }, 200);
  }

  // A durable reservation exists. Mark queued exactly once before making the
  // one provider request. Any retry of this HTTP call will be duplicate=true
  // and will not submit a second order.
  const queued = await c.env.DB.prepare(
    "UPDATE cashier_sales SET status='queued',updated_at=? WHERE id=? AND cashier_admin_id=? AND status='created'"
  ).bind(new Date().toISOString(), reservation.saleId, ownerId).run();
  if (Number(queued.meta?.changes || 0) !== 1) {
    return c.json({ error: 'Reservasi tersimpan tetapi status antrean berubah. Jangan ulangi pembayaran; periksa riwayat kasir.' }, 409);
  }

  const started = Date.now();
  const logRef = 'cashier-sale:' + reservation.providerRef;
  try {
    const outcome = await requestDigiflazzPrepaid(
      credentials, String(quote.provider_sku), String(quote.destination),
      reservation.providerRef, c.env
    );
    await logDigiflazzRequest(c.env.DB, logRef, outcome.httpStatus, outcome.raw, Date.now() - started);
    const parsed = outcome.parsed;
    const settled = await settleCashierSale(
      c.env.DB, reservation.saleId, parsed.status, parsed.serialNumber,
      parsed.message || 'Respons Digiflazz diterima.', new Date().toISOString()
    );
    c.header('Cache-Control', 'no-store');
    return c.json({
      ok: true, sale_id: reservation.saleId, provider_ref: reservation.providerRef,
      status: settled.status, refunded: settled.refunded,
      serial_number: parsed.serialNumber,
      message: parsed.status === 'failed' && paymentMethod === 'cash'
        ? 'Transaksi gagal dari provider. Uang tunai harus dikembalikan kepada pembeli.'
        : parsed.status === 'failed' && settled.refunded
          ? 'Transaksi gagal. Saldo member telah dikembalikan.'
          : parsed.message || 'Status provider belum dapat dipastikan.'
    }, parsed.status === 'pending' || parsed.status === 'unknown' ? 202 : 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Respons provider tidak dapat dipastikan.';
    await logDigiflazzRequest(c.env.DB, logRef, 0, 'CASHIER_PROVIDER_ERROR: ' + message.slice(0, 1000), Date.now() - started).catch(() => undefined);
    await settleCashierSale(c.env.DB, reservation.saleId, 'unknown', null,
      'Status provider belum dapat dipastikan. Jangan kirim ulang transaksi; lakukan cek status dengan referensi yang sama.', new Date().toISOString()
    ).catch(() => undefined);
    c.header('Cache-Control', 'no-store');
    return c.json({
      ok: true, sale_id: reservation.saleId, provider_ref: reservation.providerRef,
      status: 'unknown', refunded: false,
      message: 'Status provider belum dapat dipastikan. Jangan ulangi pembayaran atau membuat transaksi baru; periksa status menggunakan referensi yang sama.'
    }, 202);
  }
});


// Recover only a durable 'created' reservation. In this state the provider
// dispatch has not started: the normal flow must first change created -> queued
// and only then call Digiflazz. queued/pending/unknown are deliberately excluded
// because their provider outcome may be ambiguous.
app.post('/sales/:id/resume', requireCashierPermission('cashier.sell'), async (c) => {
  const ownerId = authenticatedCashierId(c.get('admin'));
  const saleId = c.req.param('id');
  const sale = await c.env.DB.prepare(`
    SELECT s.id,s.status,s.provider_ref,s.destination,s.payment_method,s.created_at,
      p.provider_sku,p.product_type,p.status AS product_status,p.provider_active
    FROM cashier_sales s JOIN products p ON p.id=s.product_id
    WHERE s.id=? AND s.cashier_admin_id=?
  `).bind(saleId, ownerId).first<any>();

  if (!sale) return c.json({ error: 'Transaksi kasir tidak ditemukan.' }, 404);
  if (!isCashierSaleSafeToResume(String(sale.status))) {
    return c.json({
      error: 'Pemulihan hanya diizinkan untuk reservasi berstatus created. Status queued/pending/unknown wajib menggunakan cek status, bukan mengirim order baru.',
      status: sale.status
    }, 409);
  }
  if (!sale.provider_ref || !sale.destination || !sale.provider_sku ||
      String(sale.product_type || '').toLowerCase() !== 'prepaid' ||
      sale.product_status !== 'active' || Number(sale.provider_active) !== 1) {
    return c.json({ error: 'Data produk atau referensi provider tidak lagi memenuhi syarat. Reservasi tidak dikirim.' }, 409);
  }

  const runtime = await c.env.DB.prepare(
    "SELECT production_enabled FROM provider_runtime_settings WHERE provider='digiflazz'"
  ).first<{ production_enabled: number }>();
  if (Number(runtime?.production_enabled || 0) !== 1) {
    return c.json({ error: 'Akses Digiflazz Production sedang nonaktif. Reservasi tetap tersimpan dan belum dikirim.' }, 409);
  }
  if (!String(c.env.NCPULSA_RELAY_URL || '').trim() || !String(c.env.NCPULSA_RELAY_SECRET || '')) {
    return c.json({ error: 'Relay Digiflazz belum dikonfigurasi. Reservasi tetap tersimpan dan belum dikirim.' }, 503);
  }
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured) {
    return c.json({ error: 'Kredensial Digiflazz belum lengkap. Reservasi tetap tersimpan dan belum dikirim.' }, 503);
  }

  // Compare-and-set is the single gate. Concurrent resume calls cannot both
  // dispatch; only the request changing created -> queued may contact provider.
  const queued = await c.env.DB.prepare(
    "UPDATE cashier_sales SET status='queued',updated_at=? WHERE id=? AND cashier_admin_id=? AND status='created'"
  ).bind(new Date().toISOString(), saleId, ownerId).run();
  if (Number(queued.meta?.changes || 0) !== 1) {
    const latest = await c.env.DB.prepare('SELECT status FROM cashier_sales WHERE id=? AND cashier_admin_id=?')
      .bind(saleId, ownerId).first<{status:string}>();
    return c.json({ error: 'Reservasi sudah berubah status. Tidak ada order baru yang dikirim dari permintaan ini.', status: latest?.status || 'unknown' }, 409);
  }

  const started = Date.now();
  const logRef = 'cashier-sale:' + String(sale.provider_ref);
  try {
    const outcome = await requestDigiflazzPrepaid(
      credentials, String(sale.provider_sku), String(sale.destination),
      String(sale.provider_ref), c.env
    );
    await logDigiflazzRequest(c.env.DB, logRef, outcome.httpStatus, outcome.raw, Date.now() - started);
    const parsed = outcome.parsed;
    const settled = await settleCashierSale(
      c.env.DB, saleId, parsed.status, parsed.serialNumber,
      parsed.message || 'Respons Digiflazz diterima setelah pemulihan reservasi.', new Date().toISOString()
    );
    c.header('Cache-Control', 'no-store');
    return c.json({
      ok: true, sale_id: saleId, provider_ref: sale.provider_ref,
      status: settled.status, refunded: settled.refunded,
      serial_number: parsed.serialNumber,
      message: parsed.status === 'failed' && sale.payment_method === 'cash'
        ? 'Transaksi gagal dari provider. Uang tunai harus dikembalikan kepada pembeli.'
        : parsed.status === 'failed' && settled.refunded
          ? 'Transaksi gagal. Saldo member telah dikembalikan.'
          : parsed.message || 'Status provider belum dapat dipastikan.'
    }, parsed.status === 'pending' || parsed.status === 'unknown' ? 202 : 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Respons provider tidak dapat dipastikan.';
    await logDigiflazzRequest(c.env.DB, logRef, 0, 'CASHIER_PROVIDER_ERROR: ' + message.slice(0, 1000), Date.now() - started).catch(() => undefined);
    await settleCashierSale(
      c.env.DB, saleId, 'unknown', null,
      'Status provider belum dapat dipastikan setelah pemulihan. Gunakan cek status dengan referensi yang sama.',
      new Date().toISOString()
    ).catch(() => undefined);
    c.header('Cache-Control', 'no-store');
    return c.json({
      ok: true, sale_id: saleId, provider_ref: sale.provider_ref,
      status: 'unknown', refunded: false,
      message: 'Status provider belum dapat dipastikan. Jangan kirim order baru; cek status memakai referensi yang sama.'
    }, 202);
  }
});


app.post('/sales/:id/recheck', requireCashierPermission('cashier.history.self'), async (c) => {
  const ownerId = authenticatedCashierId(c.get('admin'));
  const saleId = c.req.param('id');
  const sale = await c.env.DB.prepare(`
    SELECT s.id,s.status,s.payment_method,s.provider_ref,s.destination,s.created_at,p.provider_sku,p.product_type
    FROM cashier_sales s JOIN products p ON p.id=s.product_id
    WHERE s.id=? AND s.cashier_admin_id=?
  `).bind(saleId, ownerId).first<any>();
  if (!sale) return c.json({ error: 'Transaksi kasir tidak ditemukan.' }, 404);
  if (!['queued','pending','unknown'].includes(String(sale.status))) {
    return c.json({ error: 'Hanya transaksi antrean, menunggu, atau belum pasti yang dapat dicek ulang.' }, 409);
  }
  if (!sale.provider_ref || !sale.provider_sku || !sale.destination ||
      String(sale.product_type || '').toLowerCase() !== 'prepaid') {
    return c.json({ error: 'Data referensi transaksi prabayar tidak lengkap.' }, 409);
  }

  const createdAt = Date.parse(String(sale.created_at || ''));
  const ageMs = Date.now() - createdAt;
  if (!Number.isFinite(createdAt) || ageMs < -5 * 60 * 1000 ||
      ageMs > 90 * 24 * 60 * 60 * 1000) {
    return c.json({ error: 'Usia transaksi tidak valid untuk pemeriksaan Digiflazz. Tidak ada order baru yang dikirim.' }, 409);
  }

  const runtime = await c.env.DB.prepare(
    "SELECT production_enabled FROM provider_runtime_settings WHERE provider='digiflazz'"
  ).first<{ production_enabled: number }>();
  if (Number(runtime?.production_enabled || 0) !== 1) {
    return c.json({ error: 'Akses Digiflazz Production sedang nonaktif.' }, 409);
  }
  if (!String(c.env.NCPULSA_RELAY_URL || '').trim() || !String(c.env.NCPULSA_RELAY_SECRET || '')) {
    return c.json({ error: 'Relay Digiflazz belum dikonfigurasi.' }, 503);
  }
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured) return c.json({ error: 'Kredensial Digiflazz belum lengkap.' }, 503);

  const reserved = await reserveDigiflazzStatusCheck(c.env.DB, String(sale.provider_ref));
  if (!reserved) {
    return c.json({ error: 'Pemeriksaan status dibatasi satu kali per menit. Tunggu sebelum mencoba lagi.' }, 429);
  }

  const started = Date.now();
  const logRef = 'status-check:cashier-sale:' + String(sale.provider_ref);
  try {
    // Reuse the original provider reference. Never create a second order here.
    const outcome = await requestDigiflazzPrepaid(
      credentials, String(sale.provider_sku), String(sale.destination),
      String(sale.provider_ref), c.env
    );
    await logDigiflazzRequest(c.env.DB, logRef, outcome.httpStatus, outcome.raw, Date.now() - started);
    const parsed = outcome.parsed;
    const settled = await settleCashierSale(
      c.env.DB, saleId, parsed.status, parsed.serialNumber,
      parsed.message || 'Status diperbarui dari Digiflazz.', new Date().toISOString()
    );
    c.header('Cache-Control', 'no-store');
    return c.json({
      ok: true, status: settled.status, refunded: settled.refunded,
      serial_number: parsed.serialNumber,
      message: parsed.status === 'failed' && sale.payment_method === 'cash'
        ? 'Transaksi gagal. Uang tunai harus dikembalikan kepada pembeli.'
        : parsed.status === 'failed' && settled.refunded
          ? 'Transaksi gagal. Saldo member telah dikembalikan.'
          : parsed.message || 'Status provider belum dapat dipastikan.'
    }, parsed.status === 'pending' || parsed.status === 'unknown' ? 202 : 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menghubungi Digiflazz.';
    await logDigiflazzRequest(c.env.DB, logRef, 0, 'CASHIER_STATUS_CHECK_ERROR: ' + message.slice(0, 1000), Date.now() - started).catch(() => undefined);
    return c.json({
      ok: false, status: sale.status,
      message: 'Pemeriksaan gagal. Transaksi tidak dikirim ulang sebagai order baru. Gunakan referensi yang sama saat mencoba kembali.'
    }, 502);
  }
});

app.get('/history', requireCashierPermission('cashier.history.self'), async (c) => {
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 30)));
  const offset = Math.max(0, Number(c.req.query('offset') || 0));
  const status = String(c.req.query('status') || '').trim();
  if (status && !['created','queued','pending','success','failed','cancelled','unknown'].includes(status)) {
    return c.json({ error: 'Filter status tidak valid.' }, 400);
  }
  const ownerId = authenticatedCashierId(c.get('admin'));
  const where = status ? ' AND s.status=?' : '';
  const args = status ? [ownerId, status] : [ownerId];
  const [rows, count] = await Promise.all([
    c.env.DB.prepare(`
      SELECT s.id,s.quote_id,s.product_id,p.name AS product_name,s.destination,
        s.payment_method,s.member_id,s.selling_price,s.cash_received,s.change_amount,
        s.status,s.provider_ref,s.provider_serial,s.provider_message,s.created_at,s.updated_at
      FROM cashier_sales s JOIN products p ON p.id=s.product_id
      WHERE s.cashier_admin_id=?${where}
      ORDER BY s.created_at DESC LIMIT ? OFFSET ?
    `).bind(...args, limit, offset).all<any>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS total FROM cashier_sales s WHERE s.cashier_admin_id=?${where}`)
      .bind(...args).first<{ total: number }>()
  ]);
  c.header('Cache-Control', 'no-store');
  return c.json({ items: rows.results || [], total: Number(count?.total || 0), limit, offset });
});

export default app;
