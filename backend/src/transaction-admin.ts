import { Hono } from 'hono';
import type { Env } from './types';
import { audit } from './security';
import { getDigiflazzCredentials, requestDigiflazzPrepaid, requestDigiflazzPostpaidStatus, parseDigiflazzPayment, parseDigiflazzPostpaidCustomerName, logDigiflazzRequest, reserveDigiflazzStatusCheck } from './digiflazz-service';
import { settleTransaction } from './transaction-settlement';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();

router.post('/:id/recheck', async c => {
  const id = c.req.param('id');
  const tx = await c.env.DB.prepare(`
    SELECT t.id,t.status,t.provider_mode,t.provider_ref,t.destination,t.created_at,p.provider_sku,p.product_type
    FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.id=?
  `).bind(id).first<any>();
  if (!tx) return c.json({ error: 'Transaksi tidak ditemukan' }, 404);
  if (tx.status !== 'pending') return c.json({ error: 'Hanya transaksi menunggu yang dapat dicek ulang' }, 409);
  if (tx.provider_mode !== 'production' || !tx.provider_ref || !tx.provider_sku || !tx.destination)
    return c.json({ error: 'Data transaksi produksi tidak lengkap; status tidak dapat dicek ke Digiflazz' }, 400);

  const postpaid = String(tx.product_type || '').toLowerCase() === 'postpaid';
  // Digiflazz permits a status check by repeating the original request with the same ref_id.
  // Never generate a new ref_id here. The provider warns against checks <1 minute apart
  // and checks older than 90 days can create a new prepaid transaction.
  const createdAt = Date.parse(String(tx.created_at || ''));
  const ageMs = Date.now() - createdAt;
  if (!Number.isFinite(createdAt) || ageMs < -5 * 60 * 1000)
    return c.json({ error: 'Waktu transaksi tidak valid; status tidak dikirim ke Digiflazz.' }, 409);
  if (ageMs > 90 * 24 * 60 * 60 * 1000)
    return c.json({ error: 'Transaksi sudah lebih dari 90 hari. Cek ulang API diblokir agar tidak membuat transaksi baru di Digiflazz.' }, 409);

  const gate = await c.env.DB.prepare("SELECT production_enabled FROM provider_runtime_settings WHERE provider='digiflazz'").first<any>();
  if (Number(gate?.production_enabled || 0) !== 1)
    return c.json({ error: 'Akses Digiflazz Production sedang nonaktif' }, 409);

  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured) return c.json({ error: 'Kredensial Digiflazz Production belum lengkap' }, 503);

  const logRef = 'status-check:' + String(tx.provider_ref);
  const reserved = await reserveDigiflazzStatusCheck(c.env.DB, String(tx.provider_ref));
  if (!reserved)
    return c.json({ error: 'Cek status dibatasi minimal 1 menit sekali untuk mencegah race condition. Tunggu hingga 1 menit sejak pengecekan terakhir.' }, 429);

  const started = Date.now();
  try {
    const outcome: any = postpaid
      ? await requestDigiflazzPostpaidStatus(credentials, String(tx.provider_sku), String(tx.destination), String(tx.provider_ref), c.env)
      : await requestDigiflazzPrepaid(credentials, String(tx.provider_sku), String(tx.destination), String(tx.provider_ref), c.env);
    await logDigiflazzRequest(c.env.DB, logRef, outcome.httpStatus, outcome.raw, Date.now() - started);
    const parsed = outcome.parsed || parseDigiflazzPayment(outcome.httpStatus, outcome.raw);

    let settled = false;
    if (parsed.status === 'success' || parsed.status === 'failed') {
      if (postpaid && parsed.status === 'success') {
        const customerName = parseDigiflazzPostpaidCustomerName(outcome.raw);
        if (customerName) {
          await c.env.DB.prepare('UPDATE postpaid_inquiries SET customer_name=?,updated_at=? WHERE paid_transaction_id=?')
            .bind(customerName, new Date().toISOString(), tx.id).run();
        }
      }
      settled = await settleTransaction(c.env.DB, String(tx.id), parsed.status, parsed.serialNumber,
        parsed.message || 'Status diperbarui dari Digiflazz', 'digiflazz_response', c.env);
    }
    await audit(c, 'transaction.recheck', 'transaction', String(tx.id), {
      provider: 'digiflazz', providerStatus: parsed.status, settled
    });
    return c.json({
      ok: true, providerStatus: parsed.status, settled,
      message: parsed.message || (parsed.status === 'pending' ? 'Transaksi masih diproses Digiflazz.' : 'Status Digiflazz belum dapat dipastikan.'),
      status: parsed.status === 'success' || parsed.status === 'failed' ? parsed.status : 'pending'
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menghubungi Digiflazz';
    await logDigiflazzRequest(c.env.DB, logRef, 0, 'STATUS_CHECK_ERROR: ' + message.slice(0, 1000), Date.now() - started).catch(() => undefined);
    return c.json({ error: message }, 502);
  }
});

router.post('/:id/decision', async c => {
  const id = c.req.param('id');
  const body = await c.req.json<any>().catch(() => ({}));
  const status = String(body.status || '');
  if (!['success', 'failed'].includes(status)) return c.json({ error: 'Pilihan status tidak valid' }, 400);
  const tx = await c.env.DB.prepare('SELECT id,status FROM transactions WHERE id=?').bind(id).first<any>();
  if (!tx) return c.json({ error: 'Transaksi tidak ditemukan' }, 404);
  if (tx.status !== 'pending') return c.json({ error: 'Transaksi sudah diproses; tindakan manual hanya untuk status menunggu' }, 409);

  const finalStatus = status as 'success' | 'failed';
  const note = String(body.note || (finalStatus === 'success' ? 'Ditandai sukses manual oleh admin' : 'Dibatalkan manual oleh admin')).slice(0, 500);
  const changed = await settleTransaction(c.env.DB, String(tx.id), finalStatus, null, note, 'manual_admin', c.env);
  if (!changed) return c.json({ error: 'Status transaksi berubah. Muat ulang data dan periksa kembali.' }, 409);
  await audit(c, finalStatus === 'success' ? 'transaction.manual_success' : 'transaction.manual_cancel',
    'transaction', String(tx.id), { status: finalStatus, note });
  return c.json({ ok: true, status: finalStatus, message: finalStatus === 'success' ? 'Transaksi ditandai sukses.' : 'Transaksi dibatalkan dan saldo dikembalikan.' });
});

export default router;
