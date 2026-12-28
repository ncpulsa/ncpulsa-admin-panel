import { Hono } from 'hono';
import type { Env } from './types';
import { audit } from './security';
import {
  getDigiflazzCredentials,
  logDigiflazzRequest,
  requestDigiflazzDepositTicket
} from './digiflazz-service';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();

async function depositProductionEnabled(db: D1Database): Promise<boolean> {
  const row = await db.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?')
    .bind('digiflazz', 'deposit-production').first<any>();
  let config: any = {};
  try { config = JSON.parse(String(row?.config_json || '{}')); } catch {}
  return config.enabled === true;
}

function isAuthorized(admin: any): boolean {
  return ['Super Admin', 'Developer'].includes(String(admin?.role || ''));
}

function validText(value: unknown, max: number): string {
  const text = String(value ?? '').trim();
  return text.length > 0 && text.length <= max ? text : '';
}

router.get('/deposit-production', async c => {
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  return c.json({
    enabled: await depositProductionEnabled(c.env.DB),
    productionKeyConfigured: credentials.configured
  });
});

router.post('/deposit-production', async c => {
  const admin = c.get('admin');
  if (!isAuthorized(admin)) return c.json({ error: 'Pengaturan tiket deposit hanya tersedia untuk Super Admin atau Developer.' }, 403);
  const body = await c.req.json<any>().catch(() => ({}));
  if (typeof body.enabled !== 'boolean') return c.json({ error: 'Status tiket Production tidak valid.' }, 400);
  if (body.enabled) {
    const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
    if (!credentials.configured) return c.json({ error: 'Username dan Production API Key Digiflazz di menu Katalog Provider wajib tersimpan sebelum tiket deposit diaktifkan.' }, 400);
  }
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    'INSERT INTO provider_settings(id,provider,mode,config_json,updated_at) VALUES(?,?,?,?,?) ' +
    'ON CONFLICT(provider,mode) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at'
  ).bind('digiflazz-deposit-production', 'digiflazz', 'deposit-production', JSON.stringify({ enabled: body.enabled }), now).run();
  await audit(c, 'provider.digiflazz.deposit_production_changed', 'provider', 'digiflazz', { enabled: body.enabled });
  return c.json({ ok: true, enabled: body.enabled });
});

router.post('/deposit', async c => {
  const admin = c.get('admin');
  if (!isAuthorized(admin)) return c.json({ error: 'Pembuatan tiket deposit hanya tersedia untuk Super Admin atau Developer.' }, 403);
  if (!(await depositProductionEnabled(c.env.DB))) {
    return c.json({ error: 'Tiket deposit Digiflazz Production masih nonaktif. Tidak ada permintaan yang dikirim.' }, 403);
  }

  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured) return c.json({ error: 'Username dan Production API Key Digiflazz belum lengkap di menu Katalog Provider.' }, 400);

  const body = await c.req.json<any>().catch(() => ({}));
  const accountType = body.account_type === 'individual' || body.account_type === 'company' ? body.account_type : '';
  const allowedBanks: Record<string, string[]> = {
    individual: ['Flip', 'ShopeePay'],
    company: ['BCA', 'MANDIRI', 'BRI', 'BNI']
  };
  const amount = Math.trunc(Number(body.amount));
  const bank = validText(body.bank, 40);
  const ownerName = validText(body.owner_name, 100);
  if (!accountType) return c.json({ error: 'Pilih jenis akun Digiflazz: Perorangan atau Perusahaan.' }, 400);
  if (!Number.isSafeInteger(amount) || amount < 200000 || amount > 1000000000 ||
      !bank || !allowedBanks[accountType].includes(bank) || !ownerName) {
    return c.json({ error: 'Nominal minimal Rp200.000, metode pembayaran sesuai jenis akun, dan nama pemilik wajib valid.' }, 400);
  }

  // Reserve a unique server-generated reference before making the external request.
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
    ).bind(crypto.randomUUID(), reservationRef,
      JSON.stringify({ state: 'request_reserved', message: 'Permintaan tiket deposit sedang diproses.' }),
      new Date().toISOString(), reservationRef).run();
    reserved = Number(reservation.meta.changes || 0) > 0;
  }
  if (!reserved) return c.json({ error: 'Gagal membuat Ref ID unik. Silakan coba kembali.' }, 503);

  const startedAt = Date.now();
  let result: Awaited<ReturnType<typeof requestDigiflazzDepositTicket>>;
  try {
    result = await requestDigiflazzDepositTicket(credentials, amount, bank, ownerName, c.env);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menghubungi relay Digiflazz.';
    await logDigiflazzRequest(c.env.DB, ref, 502, JSON.stringify({ error: message.slice(0, 500) }), Date.now() - startedAt).catch(() => undefined);
    return c.json({ error: 'Permintaan tiket deposit gagal dikirim melalui relay Digiflazz.', ref_id: ref }, 502);
  }
  await logDigiflazzRequest(c.env.DB, ref, result.httpStatus, result.raw, Date.now() - startedAt).catch(() => undefined);
  if (!result.ok) {
    return c.json({ error: result.message, ref_id: ref, rc: result.rc }, 502);
  }

  await audit(c, 'provider.digiflazz.deposit_ticket_created', 'provider', ref, {
    amount, accountType, bank, mode: 'production'
  });
  return c.json({
    ok: true, mode: 'production', ref_id: ref, account_type: accountType, data: result.data
  });
});

export default router;
