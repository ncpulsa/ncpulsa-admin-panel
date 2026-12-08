import { Hono } from 'hono';
import type { Env, Admin } from './types';
import { auth } from './security';
import { authenticatedCashierId, requireCashierPermission } from './cashier-security';
import { reserveCashierSale } from './cashier-sale-reservation';
import { settleCashierSale } from './cashier-sale-settlement-db';
import {
  getDigiflazzCredentials, requestDigiflazzPostpaid, parseDigiflazzInquiry,
  parseDigiflazzPayment, logDigiflazzRequest, reserveDigiflazzStatusCheck
} from './digiflazz-service';

const app = new Hono<{ Bindings: Env; Variables: { admin: Admin } }>();
app.use('*', auth);

function destination(value: unknown): string {
  const v = String(value ?? '').trim();
  if (v.length < 5 || v.length > 80 || !/^[0-9A-Za-z,.-]+$/.test(v)) return '';
  return v;
}
function idempotency(value: unknown): string {
  const v = String(value ?? '').trim();
  return /^[A-Za-z0-9_-]{8,80}$/.test(v) ? v : '';
}
function providerState(httpStatus: number, raw: string) {
  if (httpStatus >= 200 && httpStatus < 300) return parseDigiflazzInquiry(httpStatus, raw);
  return { status: 'unknown' as const, customerName: null, billAmount: null, adminFee: null,
    totalAmount: null, providerCost: null, billPeriod: null, tariff: null, message: 'HTTP provider ' + httpStatus, data: null };
}
function paymentState(httpStatus: number, raw: string) {
  if (httpStatus >= 200 && httpStatus < 300) return parseDigiflazzPayment(httpStatus, raw);
  return { status: 'unknown' as const, serialNumber: null, message: 'HTTP provider ' + httpStatus, data: null };
}
export function isSamePostpaidBillSnapshot(
  current: {
    status: string; customerName: string | null; billAmount: number | null;
    adminFee: number | null; totalAmount: number | null; providerCost: number | null;
    billPeriod: string | null; tariff: string | null;
  },
  saved: {
    customer_name: string | null; bill_amount: number | null; admin_fee: number | null;
    total_amount: number | null; provider_cost: number | null; bill_period: string | null;
    tariff: string | null;
  }
): boolean {
  return current.status === 'success' &&
    current.customerName === saved.customer_name &&
    current.billAmount !== null && saved.bill_amount !== null && current.billAmount === Number(saved.bill_amount) &&
    current.adminFee !== null && saved.admin_fee !== null && current.adminFee === Number(saved.admin_fee) &&
    current.totalAmount !== null && saved.total_amount !== null && current.totalAmount === Number(saved.total_amount) &&
    current.providerCost !== null && saved.provider_cost !== null && current.providerCost === Number(saved.provider_cost) &&
    (current.billPeriod || null) === (saved.bill_period || null) &&
    (current.tariff || null) === (saved.tariff || null);
}

function inquiryStatusForSale(status: string): 'paid' | 'failed' | 'pending' | 'unknown' {
  if (status === 'success') return 'paid';
  if (status === 'failed' || status === 'pending') return status;
  return 'unknown';
}
async function productionReady(db: D1Database, env: Env) {
  const setting = await db.prepare("SELECT production_enabled FROM provider_runtime_settings WHERE provider='digiflazz'")
    .first<{ production_enabled: number }>();
  if (Number(setting?.production_enabled || 0) !== 1) return false;
  return !!String(env.NCPULSA_RELAY_URL || '').trim() && !!String(env.NCPULSA_RELAY_SECRET || '').trim();
}

app.post('/postpaid/inquiries', requireCashierPermission('cashier.sell'), async c => {
  const owner = authenticatedCashierId(c.get('admin'));
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const productId = String(body.product_id ?? '').trim();
  const target = destination(body.destination);
  const paymentMethod = String(body.payment_method ?? '');
  const memberId = paymentMethod === 'member_wallet' ? String(body.member_id ?? '').trim() : null;
  if (!productId || productId.length > 80 || !target ||
      !['cash','member_wallet'].includes(paymentMethod) ||
      (paymentMethod === 'member_wallet' && (!memberId || memberId.length > 80))) {
    return c.json({ error: 'Produk, ID pelanggan, atau metode pembayaran tidak valid.' }, 400);
  }
  if (!(await productionReady(c.env.DB, c.env))) {
    return c.json({ error: 'Digiflazz Production belum siap. Inquiry tidak dikirim.' }, 409);
  }
  const product = await c.env.DB.prepare(`
    SELECT p.id,p.name,p.provider_sku,p.product_type,p.cost_price,p.status,p.provider_active,
      MAX(COALESCE(p.cost_price,0),COALESCE((
        SELECT CASE WHEN pr.markup_type='fixed' THEN COALESCE(p.cost_price,0)+pr.markup_value
          WHEN pr.markup_type='percent' THEN -CAST(-(COALESCE(p.cost_price,0)*(1+pr.markup_value/100.0)) AS INTEGER)
          WHEN pr.markup_type='manual' THEN pr.markup_value ELSE p.selling_price END
        FROM price_rules pr
        WHERE (pr.scope='product' AND pr.scope_id=p.id) OR (pr.scope='category' AND pr.scope_id=p.category_id)
          OR (pr.scope='brand' AND pr.scope_id=p.brand) OR pr.scope='default'
        ORDER BY CASE pr.scope WHEN 'product' THEN 1 WHEN 'category' THEN 2 WHEN 'brand' THEN 3 ELSE 4 END LIMIT 1
      ),p.selling_price)) AS selling_price
    FROM products p JOIN categories cat ON cat.id=p.category_id
    WHERE p.id=? AND p.status='active' AND cat.status='active' AND p.provider_active=1
  `).bind(productId).first<any>();
  if (!product || String(product.product_type || '').toLowerCase() !== 'postpaid' || !product.provider_sku) {
    return c.json({ error: 'Produk pascabayar tidak ditemukan atau tidak aktif.' }, 404);
  }
  if (memberId) {
    const member = await c.env.DB.prepare("SELECT id FROM users WHERE id=? AND status='active'")
      .bind(memberId).first();
    if (!member) return c.json({ error: 'Member tidak ditemukan atau tidak aktif.' }, 404);
  }
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured) return c.json({ error: 'Kredensial Digiflazz belum lengkap.' }, 503);

  const inquiryId = crypto.randomUUID();
  const inquiryRef = 'NCP' + crypto.randomUUID().replaceAll('-', '').toUpperCase();
  const started = Date.now();
  let outcome: any;
  try {
    outcome = await requestDigiflazzPostpaid(credentials, String(product.provider_sku), target, inquiryRef, 'inq-pasca', c.env);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Inquiry provider gagal dijangkau.';
    await logDigiflazzRequest(c.env.DB, 'cashier-postpaid:' + inquiryRef, 0, message, Date.now() - started).catch(() => undefined);
    return c.json({ error: 'Inquiry belum dapat dipastikan. Jangan lakukan pembayaran; coba cek tagihan kembali.' }, 502);
  }
  await logDigiflazzRequest(c.env.DB, 'cashier-postpaid:' + inquiryRef, outcome.httpStatus, outcome.raw, Date.now() - started);
  const parsed = providerState(outcome.httpStatus, outcome.raw);
  const now = new Date();
  const createdAt = now.toISOString();
  if (parsed.status !== 'success' || parsed.totalAmount === null || parsed.providerCost === null ||
      parsed.billAmount === null || parsed.adminFee === null) {
    await c.env.DB.prepare(`INSERT INTO cashier_postpaid_inquiries
      (id,cashier_admin_id,product_id,provider_sku,destination,inquiry_ref,status,payment_method,member_id,
       provider_message,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).bind(inquiryId,owner,product.id,product.provider_sku,target,inquiryRef,
        parsed.status,paymentMethod,memberId,parsed.message,createdAt,createdAt).run();
    return c.json({ ok: false, inquiry: { id: inquiryId, status: parsed.status, provider_message: parsed.message },
      message: 'Tagihan belum berhasil diverifikasi. Pembayaran tidak tersedia.' }, 200);
  }
  const baseCost = Number(product.cost_price);
  const baseSelling = Number(product.selling_price);
  const costPrice = Number(parsed.providerCost);
  if (!Number.isSafeInteger(baseCost) || baseCost < 0 ||
      !Number.isSafeInteger(baseSelling) || baseSelling < baseCost ||
      !Number.isSafeInteger(costPrice) || costPrice < 0) {
    return c.json({ error: 'Harga dasar produk atau biaya provider belum valid. Pembayaran dibatalkan.' }, 409);
  }
  const markup = Math.max(0, baseSelling - baseCost);
  const sellingPrice = Number(parsed.totalAmount) + markup;
  if (!Number.isSafeInteger(sellingPrice) || sellingPrice <= 0 || sellingPrice < costPrice) {
    return c.json({ error: 'Nominal hasil inquiry tidak valid. Pembayaran dibatalkan.' }, 409);
  }
  const quoteId = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString();
  try {
    await c.env.DB.batch([
      c.env.DB.prepare(`INSERT INTO cashier_quotes
        (id,cashier_admin_id,product_id,destination,selling_price,cost_price,payment_method,member_id,status,expires_at,created_at)
        VALUES(?,?,?,?,?,?,?,?,'open',?,?)`).bind(quoteId,owner,product.id,target,sellingPrice,costPrice,paymentMethod,memberId,expiresAt,createdAt),
      c.env.DB.prepare(`INSERT INTO cashier_postpaid_inquiries
        (id,cashier_admin_id,product_id,quote_id,provider_sku,destination,inquiry_ref,status,customer_name,
         bill_amount,admin_fee,total_amount,provider_cost,selling_price,payment_method,member_id,bill_period,tariff,
         provider_message,expires_at,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
          inquiryId,owner,product.id,quoteId,product.provider_sku,target,inquiryRef,'success',
          parsed.customerName,parsed.billAmount,parsed.adminFee,parsed.totalAmount,costPrice,sellingPrice,
          paymentMethod,memberId,parsed.billPeriod,parsed.tariff,parsed.message,expiresAt,createdAt,createdAt)
    ]);
  } catch {
    return c.json({ error: 'Snapshot tagihan gagal disimpan. Jangan membayar; lakukan inquiry ulang.' }, 503);
  }
  c.header('Cache-Control','no-store');
  return c.json({ ok: true, inquiry: {
    id: inquiryId, quote_id: quoteId, status: 'success', customer_name: parsed.customerName,
    destination: target, bill_amount: parsed.billAmount, admin_fee: parsed.adminFee,
    total_amount: parsed.totalAmount, selling_price: sellingPrice, bill_period: parsed.billPeriod,
    tariff: parsed.tariff, provider_message: parsed.message, expires_at: expiresAt,
    payment_method: paymentMethod
  }, message: 'Tagihan ditemukan. Periksa nama dan nominal sebelum membayar.' }, 201);
});

app.post('/postpaid/inquiries/:id/pay', requireCashierPermission('cashier.sell'), async c => {
  const owner = authenticatedCashierId(c.get('admin'));
  const inquiryId = c.req.param('id');
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const key = idempotency(body.idempotency_key);
  const paymentMethod = String(body.payment_method ?? '') as 'cash' | 'member_wallet';
  const authorizationId = paymentMethod === 'member_wallet' ? String(body.authorization_id ?? '').trim() : undefined;
  const cashReceived = paymentMethod === 'cash' ? Number(body.cash_received) : undefined;
  if (!key || !['cash','member_wallet'].includes(paymentMethod) ||
      (paymentMethod === 'cash' && !Number.isSafeInteger(cashReceived)) ||
      (paymentMethod === 'member_wallet' && (!authorizationId || authorizationId.length > 80))) {
    return c.json({ error: 'Data pembayaran tidak valid.' }, 400);
  }
  const inquiry = await c.env.DB.prepare(`SELECT i.*,q.status quote_status,q.expires_at quote_expires_at,
      q.payment_method quote_payment_method,q.selling_price quote_selling_price
    FROM cashier_postpaid_inquiries i JOIN cashier_quotes q ON q.id=i.quote_id
    WHERE i.id=? AND i.cashier_admin_id=?`).bind(inquiryId,owner).first<any>();
  if (!inquiry) return c.json({ error: 'Inquiry pascabayar tidak ditemukan.' }, 404);
  if (inquiry.sale_id) {
    const sale = await c.env.DB.prepare('SELECT id,status,provider_ref,provider_serial,provider_message FROM cashier_sales WHERE id=? AND cashier_admin_id=?')
      .bind(inquiry.sale_id,owner).first<any>();
    if (sale) return c.json({ ok: true, duplicate: true, sale });
  }
  if (inquiry.status !== 'success' || Date.parse(inquiry.expires_at || '') <= Date.now() ||
      inquiry.quote_status !== 'open' || Date.parse(inquiry.quote_expires_at || '') <= Date.now() ||
      inquiry.quote_payment_method !== paymentMethod || Number(inquiry.quote_selling_price) !== Number(inquiry.selling_price)) {
    return c.json({ error: 'Tagihan atau penawaran sudah kedaluwarsa/tidak valid. Cek tagihan ulang.' }, 409);
  }
  if (!(await productionReady(c.env.DB,c.env))) return c.json({ error: 'Digiflazz Production tidak siap. Pembayaran tidak dikirim.' }, 409);
  const credentials = await getDigiflazzCredentials(c.env.DB,c.env.SESSION_SECRET);
  if (!credentials.configured) return c.json({ error: 'Kredensial Digiflazz belum lengkap.' }, 503);

  // Re-inquire immediately before reserving/debiting. The original quote is
  // only a display snapshot; provider bill identity and every amount must still
  // match exactly. A timeout or changed bill must never reach payment dispatch.
  const verifyStarted = Date.now();
  let verification: any;
  try {
    verification = await requestDigiflazzPostpaid(
      credentials, String(inquiry.provider_sku), String(inquiry.destination),
      String(inquiry.inquiry_ref), 'inq-pasca', c.env
    );
    await logDigiflazzRequest(
      c.env.DB, 'cashier-postpaid-verify:' + String(inquiry.inquiry_ref),
      verification.httpStatus, verification.raw, Date.now() - verifyStarted
    );
  } catch (error) {
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE cashier_quotes SET status='cancelled' WHERE id=? AND status='open'")
        .bind(inquiry.quote_id),
      c.env.DB.prepare("UPDATE cashier_postpaid_inquiries SET status='unknown',provider_message=?,updated_at=? WHERE id=? AND sale_id IS NULL")
        .bind('Verifikasi ulang provider gagal; wajib inquiry baru sebelum pembayaran.',new Date().toISOString(),inquiryId)
    ]).catch(() => undefined);
    return c.json({ error: 'Verifikasi ulang tagihan gagal. Penawaran dibatalkan; cek tagihan kembali. Pembayaran tidak dikirim.' }, 502);
  }
  const verified = providerState(verification.httpStatus, verification.raw);
  const sameBill = isSamePostpaidBillSnapshot(verified, inquiry);
  if (!sameBill) {
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE cashier_quotes SET status='cancelled' WHERE id=? AND status='open'")
        .bind(inquiry.quote_id),
      c.env.DB.prepare("UPDATE cashier_postpaid_inquiries SET status='unknown',provider_message=?,updated_at=? WHERE id=? AND sale_id IS NULL")
        .bind('Data tagihan berubah atau tidak dapat diverifikasi ulang. Silakan inquiry kembali.',new Date().toISOString(),inquiryId)
    ]).catch(() => undefined);
    return c.json({ error: 'Data tagihan berubah atau tidak cocok dengan hasil cek terakhir. Penawaran dibatalkan; lakukan cek tagihan ulang. Tidak ada pembayaran dikirim.' }, 409);
  }

  const saleId = crypto.randomUUID();
  const reservation = await reserveCashierSale(c.env.DB, {
    saleId,cashierId:owner,quoteId:String(inquiry.quote_id),idempotencyKey:key,
    now:new Date().toISOString(),paymentMethod,
    ...(paymentMethod === 'cash' ? {cashReceived} : {authorizationId})
  });
  if (!reservation.ok) {
    const message = reservation.reason === 'shift_not_open' ? 'Buka shift kasir terlebih dahulu.' :
      reservation.reason === 'payment_not_authorized' ? 'Persetujuan saldo member belum valid.' :
      reservation.reason === 'insufficient_balance' ? 'Saldo member tidak mencukupi.' :
      reservation.reason === 'invalid_input' ? 'Uang diterima kurang dari total pembayaran.' :
      'Tagihan sudah digunakan atau penawaran tidak tersedia.';
    return c.json({ error: message }, 409);
  }
  if (reservation.duplicate) {
    const sale = await c.env.DB.prepare('SELECT id,status,provider_ref,provider_serial,provider_message FROM cashier_sales WHERE id=? AND cashier_admin_id=?')
      .bind(reservation.saleId,owner).first<any>();
    return c.json({ ok:true,duplicate:true,sale });
  }
  const queued = await c.env.DB.prepare("UPDATE cashier_sales SET status='queued',updated_at=? WHERE id=? AND cashier_admin_id=? AND status='created'")
    .bind(new Date().toISOString(),saleId,owner).run();
  if (Number(queued.meta?.changes || 0) !== 1) {
    return c.json({ error: 'Reservasi pembayaran tersimpan. Jangan ulangi; periksa riwayat kasir.' },409);
  }
  const inquiryLinked = await c.env.DB.prepare("UPDATE cashier_postpaid_inquiries SET status='pending',sale_id=?,updated_at=? WHERE id=? AND cashier_admin_id=? AND status='success' AND sale_id IS NULL")
    .bind(saleId,new Date().toISOString(),inquiryId,owner).run();
  if (Number(inquiryLinked.meta?.changes || 0) !== 1) {
    await settleCashierSale(c.env.DB,saleId,'unknown',null,'Snapshot pascabayar tidak dapat dikaitkan. Jangan ulangi pembayaran.',new Date().toISOString()).catch(()=>undefined);
    return c.json({error:'Reservasi tersimpan tetapi snapshot inquiry berubah. Periksa riwayat kasir; jangan ulangi pembayaran.'},409);
  }
  const providerRefUpdated = await c.env.DB.prepare("UPDATE cashier_sales SET provider_ref=?,updated_at=? WHERE id=? AND cashier_admin_id=? AND status='queued'")
    .bind(String(inquiry.inquiry_ref),new Date().toISOString(),saleId,owner).run();
  if (Number(providerRefUpdated.meta?.changes || 0) !== 1) {
    await settleCashierSale(c.env.DB,saleId,'unknown',null,'Referensi pascabayar tidak dapat dipasang. Jangan ulangi pembayaran.',new Date().toISOString()).catch(()=>undefined);
    return c.json({error:'Reservasi tersimpan tetapi referensi provider belum dapat dipasang. Periksa riwayat kasir.'},409);
  }
  const started = Date.now();
  const logRef = 'cashier-postpaid-pay:' + String(inquiry.inquiry_ref);
  try {
    const response = await requestDigiflazzPostpaid(credentials,String(inquiry.provider_sku),String(inquiry.destination),
      String(inquiry.inquiry_ref),'pay-pasca',c.env);
    await logDigiflazzRequest(c.env.DB,logRef,response.httpStatus,response.raw,Date.now()-started);
    const parsed = paymentState(response.httpStatus,response.raw);
    const settled = await settleCashierSale(c.env.DB,saleId,parsed.status,parsed.serialNumber,
      parsed.message || 'Respons pembayaran pascabayar diterima.',new Date().toISOString());
    await c.env.DB.prepare('UPDATE cashier_postpaid_inquiries SET status=?,updated_at=? WHERE sale_id=?')
      .bind(inquiryStatusForSale(settled.status),new Date().toISOString(),saleId).run();
    return c.json({ok:true,sale_id:saleId,status:settled.status,serial_number:parsed.serialNumber,
      message:parsed.status==='success'?'Pembayaran tagihan berhasil.':
        parsed.status==='failed' && settled.refunded?'Pembayaran gagal. Saldo member dikembalikan.':
        parsed.status==='failed'?'Pembayaran gagal. Kembalikan uang tunai kepada pelanggan.':
        'Status pembayaran belum pasti. Jangan bayar ulang; gunakan cek status dengan referensi yang sama.'},
      parsed.status==='pending'||parsed.status==='unknown'?202:200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Network error';
    await logDigiflazzRequest(c.env.DB,logRef,0,'POSTPAID_PAYMENT_UNKNOWN: '+message.slice(0,900),Date.now()-started).catch(()=>undefined);
    await settleCashierSale(c.env.DB,saleId,'unknown',null,
      'Status pembayaran belum dapat dipastikan. Gunakan cek status dengan referensi inquiry yang sama.',new Date().toISOString()).catch(()=>undefined);
    await c.env.DB.prepare("UPDATE cashier_postpaid_inquiries SET status='unknown',updated_at=? WHERE sale_id=?")
      .bind(new Date().toISOString(),saleId).run().catch(()=>undefined);
    return c.json({ok:true,sale_id:saleId,status:'unknown',
      message:'Status pembayaran belum dapat dipastikan. Jangan ulangi pembayaran; periksa status dengan referensi yang sama.'},202);
  }
});

app.post('/postpaid/sales/:id/recheck', requireCashierPermission('cashier.sell'), async c => {
  const owner = authenticatedCashierId(c.get('admin'));
  const saleId = c.req.param('id');
  const sale = await c.env.DB.prepare(`SELECT s.id,s.status,s.payment_method,s.member_id,s.provider_ref,
      i.inquiry_ref,i.provider_sku,i.destination
    FROM cashier_sales s JOIN cashier_postpaid_inquiries i ON i.sale_id=s.id
    WHERE s.id=? AND s.cashier_admin_id=?`).bind(saleId,owner).first<any>();
  if (!sale) return c.json({error:'Transaksi pascabayar tidak ditemukan.'},404);
  if (['success','failed','cancelled'].includes(sale.status)) return c.json({ok:true,status:sale.status});
  if (!['pending','unknown','queued'].includes(sale.status)) return c.json({error:'Status transaksi belum dapat dicek.'},409);
  const allowed = await reserveDigiflazzStatusCheck(c.env.DB,'cashier-postpaid:'+String(sale.inquiry_ref));
  if (!allowed) return c.json({error:'Cek status dibatasi satu kali per menit. Tunggu sebentar.'},429);
  const credentials = await getDigiflazzCredentials(c.env.DB,c.env.SESSION_SECRET);
  if (!credentials.configured) return c.json({error:'Kredensial Digiflazz belum lengkap.'},503);
  const started = Date.now();
  try {
    const response = await requestDigiflazzPostpaid(credentials,String(sale.provider_sku),String(sale.destination),
      String(sale.inquiry_ref),'status-pasca',c.env);
    await logDigiflazzRequest(c.env.DB,'cashier-postpaid-status:'+String(sale.inquiry_ref),response.httpStatus,response.raw,Date.now()-started);
    const parsed = paymentState(response.httpStatus,response.raw);
    const settled = await settleCashierSale(c.env.DB,saleId,parsed.status,parsed.serialNumber,
      parsed.message || 'Status pascabayar diperbarui.',new Date().toISOString());
    await c.env.DB.prepare('UPDATE cashier_postpaid_inquiries SET status=?,updated_at=? WHERE sale_id=?')
      .bind(settled.status === 'success' ? 'paid' : settled.status,new Date().toISOString(),saleId).run();
    return c.json({ok:true,status:settled.status,serial_number:parsed.serialNumber,message:parsed.message},
      parsed.status==='pending'||parsed.status==='unknown'?202:200);
  } catch (error) {
    await logDigiflazzRequest(c.env.DB,'cashier-postpaid-status:'+String(sale.inquiry_ref),0,
      'POSTPAID_STATUS_ERROR: '+(error instanceof Error?error.message:'Network error'),Date.now()-started).catch(()=>undefined);
    return c.json({ok:false,status:sale.status,message:'Cek status gagal. Order tidak dikirim ulang.'},502);
  }
});

export default app;
