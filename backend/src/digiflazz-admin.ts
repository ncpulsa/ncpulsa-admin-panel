import { Hono } from 'hono';
import type { Env } from './types';
import { getDigiflazzCredentials, requestDigiflazzBalance } from './digiflazz-service';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
const ENDPOINT = 'https://api.digiflazz.com/v1/transaction';

router.get('/status', async c => {
  const cfg = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  const checks = {
    workerProductionGate: c.env.DIGIFLAZZ_PRODUCTION_ENABLED === 'true',
    apiBuyerCredentials: cfg.configured,
    directHttpsEndpoint: ENDPOINT.startsWith('https://'),
    webhookSecret: String(c.env.DIGIFLAZZ_WEBHOOK_SECRET || '').length > 0
  };
  const ready = checks.workerProductionGate && checks.apiBuyerCredentials && checks.directHttpsEndpoint;
  return c.json({
    ok: true,
    provider: 'Digiflazz Buyer API Production',
    state: ready ? 'ready' : 'not_ready',
    primaryRouteActive: ready,
    workerChecksReady: ready,
    checks,
    relayRequired: false,
    otomaxRequired: false,
    message: ready
      ? 'Transaksi menggunakan Digiflazz Buyer API secara langsung. Otomax dan PHP relay tidak digunakan.'
      : 'Periksa gate Production dan kredensial pada menu API Katalog.',
    checkedAt: new Date().toISOString()
  });
});

router.get('/credentials', async c => {
  const cfg = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  return c.json({
    username: cfg.username,
    productionConfigured: cfg.configured,
    endpoint: ENDPOINT,
    mode: 'production',
    source: 'API Katalog'
  });
});

router.post('/credentials', async c => c.json({
  error: 'Kredensial transaksi menggunakan Username dan API Key yang sudah tersimpan di menu API Katalog. Tidak perlu menyimpan kredensial kedua.'
}, 409));

router.get('/balance', async c => {
  const cfg = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!cfg.configured) return c.json({ error: 'Username dan API Key Production di menu API Katalog belum lengkap.' }, 503);
  try {
    const result = await requestDigiflazzBalance(cfg);
    if (result.httpStatus < 200 || result.httpStatus >= 300 || result.balance === null)
      return c.json({ ok: false, live: true, balance: null, httpStatus: result.httpStatus, message: result.message, providerRaw: result.raw }, 502);
    return c.json({ ok: true, live: true, balance: result.balance, observed_at: new Date().toISOString(), source: 'digiflazz_api', message: result.message });
  } catch (error) {
    return c.json({ ok: false, live: false, balance: null, message: error instanceof Error ? error.message : 'Cek saldo Digiflazz gagal.' }, 502);
  }
});

router.get('/callback/status', async c => {
  const secretConfigured = String(c.env.DIGIFLAZZ_WEBHOOK_SECRET || '').length > 0;
  const recent = await c.env.DB.prepare("SELECT id,request_ref,http_status,response_body,created_at FROM provider_request_logs WHERE provider='digiflazz-api' ORDER BY created_at DESC LIMIT 25").all<any>();
  return c.json({
    ok: true,
    endpoint: new URL('/api/provider/digiflazz/webhook', c.req.url).toString(),
    tokenConfigured: secretConfigured,
    callbackReady: secretConfigured,
    authMode: secretConfigured ? 'hmac-sha1' : 'not_configured',
    recent: recent.results || []
  });
});

router.get('/logs', async c => {
  const rows = await c.env.DB.prepare("SELECT id,mode,request_ref,http_status,response_body,duration_ms,created_at FROM provider_request_logs WHERE provider='digiflazz-api' ORDER BY created_at DESC LIMIT 50").all();
  return c.json({ items: rows.results });
});

export default router;
