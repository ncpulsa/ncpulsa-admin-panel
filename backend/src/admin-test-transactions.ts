import { Hono } from 'hono';
import type { Env } from './types';
import { memberQuote } from './member';
import { getOtomaxCredentials, requestOtomax, logOtomaxRequest, settleOtomaxTransaction } from './otomax-service';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
const productionGate = (env: Env) => env.OTOMAX_PRODUCTION_ENABLED === 'true';
const money = (v: unknown) => Number(v || 0);

router.get('/options', async c => {
  const [members, products] = await Promise.all([
    c.env.DB.prepare("SELECT u.id,u.username,u.name,w.balance FROM users u JOIN wallets w ON w.user_id=u.id WHERE u.status='active' ORDER BY u.username LIMIT 500").all<any>(),
    c.env.DB.prepare("SELECT p.id,p.provider_sku,p.name,p.brand,p.cost_price,p.selling_price,p.product_type FROM products p JOIN categories c ON c.id=p.category_id WHERE p.status='active' AND c.status='active' AND p.provider_active=1 AND p.provider_sku IS NOT NULL ORDER BY p.name LIMIT 1000").all<any>()
  ]);
  return c.json({ members: members.results || [], products: products.results || [], mode: 'production' });
});

router.post('/preview', async c => {
  const body = await c.req.json<any>().catch(() => ({}));
  const memberId = String(body.member_id || '').trim();
  const sku = String(body.product_code || '').trim();
  if (!memberId || !sku) return c.json({ error: 'Pilih member dan isi kode produk.' }, 400);
  const product = await c.env.DB.prepare("SELECT id,provider_sku,name,product_type FROM products WHERE provider_sku=? AND status='active' AND provider_active=1").bind(sku).first<any>();
  if (!product) return c.json({ error: 'Kode produk tidak ditemukan atau tidak aktif di katalog NcPulsa.' }, 404);
  try {
    const quote = await memberQuote(c.env.DB, memberId, String(product.id));
    const wallet = await c.env.DB.prepare('SELECT balance FROM wallets WHERE user_id=?').bind(memberId).first<any>();
    return c.json({ product: { id: product.id, code: product.provider_sku, name: product.name, type: product.product_type }, cost: quote.cost, selling: quote.selling, profit: quote.selling - quote.cost, balance: money(wallet?.balance), sufficient: money(wallet?.balance) >= quote.selling, mode: 'production' });
  } catch (e) { return c.json({ error: e instanceof Error ? e.message : 'Gagal menghitung harga.' }, 400); }
});

router.post('/submit', async c => {
  const stage = (value: string) => value;
  let currentStage = 'validasi_input';
  const body = await c.req.json<any>().catch(() => ({}));
  const memberId = String(body.member_id || '').trim();
  const sku = String(body.product_code || '').trim();
  const destination = String(body.destination || '').trim();
  const confirm = body.confirm === true;
  const requestId = String(body.request_id || '').trim();
  if (!confirm) return c.json({ error: 'Konfirmasi transaksi Live wajib diberikan.', stage: currentStage }, 400);
  if (!/^[a-f0-9-]{36}$/i.test(requestId)) return c.json({ error: 'ID pengujian tidak valid.', stage: currentStage }, 400);
  if (!memberId || !sku || destination.length < 5 || destination.length > 40 || !/^[0-9A-Za-z.+-]+$/.test(destination))
    return c.json({ error: 'Member, kode produk, dan nomor tujuan tidak valid.', stage: currentStage }, 400);
  if (!productionGate(c.env)) return c.json({ error: 'Production gate Worker sedang OFF. Tidak ada transaksi dikirim.', stage: 'production_gate' }, 503);

  const idempotencyKey = 'admintest_' + requestId.replaceAll('-', '');
  const prior = await c.env.DB.prepare('SELECT id,status,provider_ref,destination,selling_price,provider_message,created_at,updated_at FROM transactions WHERE user_id=? AND idempotency_key=?').bind(memberId, idempotencyKey).first<any>();
  if (prior) return c.json({ ok: true, duplicate: true, transaction: prior, diagnostics: { mode: 'production', stage: 'idempotensi', note: 'ID pengujian ini sudah pernah diproses. Tidak ada request provider baru.', providerStatus: prior.status } });

  currentStage = 'cek_member_dan_produk';
  const member = await c.env.DB.prepare("SELECT id,username FROM users WHERE id=? AND status='active'").bind(memberId).first<any>();
  if (!member) return c.json({ error: 'Member tidak ditemukan atau tidak aktif.', stage: currentStage }, 404);
  const product = await c.env.DB.prepare("SELECT id,provider_sku,name,product_type FROM products WHERE provider_sku=? AND status='active' AND provider_active=1").bind(sku).first<any>();
  if (!product) return c.json({ error: 'Kode produk tidak ditemukan atau tidak aktif di katalog NcPulsa.', stage: currentStage }, 404);
  if (String(product.product_type || 'prepaid') !== 'prepaid') return c.json({ error: 'Testing panel hanya mendukung produk prabayar. Pascabayar harus melalui inquiry.', stage: currentStage }, 400);

  currentStage = 'hitung_harga_dan_wallet';
  let quote: any;
  try { quote = await memberQuote(c.env.DB, memberId, String(product.id)); }
  catch (e) { return c.json({ error: e instanceof Error ? e.message : 'Harga produk tidak valid.', stage: currentStage }, 400); }
  const credentials = await getOtomaxCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.id || !credentials.user || !credentials.pin || !credentials.pass)
    return c.json({ error: 'Kredensial Production Otomax belum lengkap. Tidak ada transaksi dikirim.', stage: 'kredensial_production' }, 503);

  currentStage = 'buat_transaksi_dan_debit_wallet';
  const transactionId = crypto.randomUUID(), debitId = crypto.randomUUID(), now = new Date().toISOString();
  let reserved: any[];
  try {
    reserved = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE wallets SET balance=balance-?,updated_at=? WHERE user_id=? AND balance>=?').bind(quote.selling, now, memberId, quote.selling),
      c.env.DB.prepare('UPDATE transaction_sequences SET next_value=next_value+1 WHERE id=1 AND changes()=1'),
      c.env.DB.prepare("INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at,idempotency_key,provider_mode) SELECT ?,?,?,(SELECT CAST(next_value-1 AS TEXT) FROM transaction_sequences WHERE id=1),?,?,?,?, 'pending',?,?,?,'production' WHERE changes()=1")
        .bind(transactionId, memberId, product.id, destination, quote.cost, quote.selling, quote.selling - quote.cost, now, now, idempotencyKey),
      c.env.DB.prepare("INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) SELECT ?,?,?, 'debit','transaction_purchase',?,'Testing transaksi Live melalui Admin NcPulsa',? WHERE changes()=1")
        .bind(debitId, memberId, -quote.selling, transactionId, now)
    ]);
  } catch (e) {
    return c.json({ error: 'Gagal membuat catatan transaksi/debit wallet: ' + (e instanceof Error ? e.message : 'database error'), stage: currentStage }, 409);
  }
  if (reserved.length !== 4 || reserved.some(r => Number(r?.meta?.changes || 0) !== 1)) {
    return c.json({ error: 'Saldo wallet tidak cukup atau reservasi transaksi gagal. Provider belum dipanggil.', stage: currentStage }, 409);
  }

  currentStage = 'alokasi_id_transaksi';
  const allocated = await c.env.DB.prepare('SELECT provider_ref FROM transactions WHERE id=?').bind(transactionId).first<any>();
  const idtrx = String(allocated?.provider_ref || '');
  if (!idtrx) return c.json({ error: 'ID transaksi tidak berhasil dialokasikan. Jangan mengulang otomatis.', stage: currentStage, transaction_id: transactionId }, 503);

  currentStage = 'kirim_ke_relay_otomax_production';
  const started = Date.now();
  let outcome: any = null, relayError: string | null = null;
  try {
    outcome = await requestOtomax(c.env, credentials, String(product.provider_sku), destination, idtrx);
    currentStage = 'catat_log_provider';
    await logOtomaxRequest(c.env.DB, idtrx, outcome.httpStatus, outcome.raw, Date.now() - started);
    currentStage = 'settlement_status_provider';
    if (outcome.parsed.status === 'success' || outcome.parsed.status === 'failed')
      await settleOtomaxTransaction(c.env.DB, transactionId, outcome.parsed.status, outcome.parsed.serialNumber, outcome.parsed.message, 'otomax_response', c.env);
  } catch (e) {
    relayError = e instanceof Error ? e.message : 'Network error';
    try { await logOtomaxRequest(c.env.DB, idtrx, 0, 'NETWORK_OR_TIMEOUT: ' + relayError, Date.now() - started); } catch {}
  }

  const saved = await c.env.DB.prepare('SELECT id,status,provider_ref,destination,cost_price,selling_price,serial_number,provider_message,created_at,updated_at FROM transactions WHERE id=?').bind(transactionId).first<any>();
  const wallet = await c.env.DB.prepare('SELECT balance FROM wallets WHERE user_id=?').bind(memberId).first<any>();
  const diagnostics = {
    mode: 'production',
    stage: relayError ? 'relay_atau_network' : currentStage,
    workerProductionGate: true,
    relayRequest: relayError ? 'error' : outcome ? 'response_received' : 'unknown',
    httpStatus: outcome?.httpStatus ?? 0,
    providerStatus: outcome?.parsed?.status || 'unknown',
    providerRaw: outcome?.raw || null,
    relayError,
    transactionId: idtrx,
    transactionStatus: saved?.status || 'unknown',
    walletBalanceAfter: money(wallet?.balance)
  };
  await c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,ip,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), c.get('admin')?.id || null, 'admin.live_transaction_test', 'transaction', transactionId, JSON.stringify({ sku, destination, memberId, status: saved?.status, httpStatus: diagnostics.httpStatus, providerStatus: diagnostics.providerStatus }), c.req.header('CF-Connecting-IP') || null, new Date().toISOString()).run();
  return c.json({ ok: true, member: member.username, product: product.name, transaction: saved, diagnostics }, 201);
});

export default router;
