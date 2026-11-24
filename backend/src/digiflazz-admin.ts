import { Hono } from 'hono';
import type { Env } from './types';
import { getDigiflazzCredentials, requestDigiflazzBalance, logDigiflazzRequest } from './digiflazz-service';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();

async function probeDigiflazzRelay(env: Env): Promise<boolean> {
  const endpoint = String(env.NCPULSA_RELAY_URL || '');
  const secret = String(env.NCPULSA_RELAY_SECRET || '');
  if (!/^https:\/\/[^/]+\/digiflazz-relay\.php$/i.test(endpoint) || secret.length < 32) return false;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-NcPulsa-Relay-Key': secret },
      body: JSON.stringify({ action: 'health', payload: {} }),
      signal: AbortSignal.timeout(8000)
    });
    const data = await response.json() as any;
    return response.ok && data?.ok === true && data?.service === 'ncpulsa-digiflazz-relay';
  } catch {
    return false;
  }
}

router.get('/status', async c => {
  const cfg = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  const relayHealthy = await probeDigiflazzRelay(c.env);
  const checks = {
    workerProductionGate: c.env.DIGIFLAZZ_PRODUCTION_ENABLED === 'true',
    apiBuyerCredentials: cfg.configured,
    relayUrlConfigured: /^https:\/\/[^/]+\/digiflazz-relay\.php$/i.test(String(c.env.NCPULSA_RELAY_URL || '')),
    relaySecretConfigured: String(c.env.NCPULSA_RELAY_SECRET || '').length >= 32,
    relayHealthy,
    webhookSecret: String(c.env.DIGIFLAZZ_WEBHOOK_SECRET || '').length >= 32,
    webhookId: String(c.env.DIGIFLAZZ_WEBHOOK_ID || '').length >= 4
  };
  const ready = checks.workerProductionGate && checks.apiBuyerCredentials && checks.relayUrlConfigured && checks.relaySecretConfigured && checks.relayHealthy && checks.webhookSecret && checks.webhookId;
  return c.json({
    ok: true,
    provider: 'Digiflazz Buyer API Production',
    state: ready ? 'ready' : 'not_ready',
    primaryRouteActive: ready,
    workerChecksReady: ready,
    checks,
    relayRequired: true,
    otomaxRequired: false,
    message: ready
      ? 'Transaksi menggunakan Digiflazz Buyer API melalui PHP relay NcPulsa.'
      : 'Periksa gate Production, kredensial API Buyer, URL/secret dan koneksi relay Digiflazz, serta secret dan ID webhook.',
    checkedAt: new Date().toISOString()
  });
});

router.get('/credentials', async c => {
  const cfg = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  return c.json({
    username: cfg.username,
    productionConfigured: cfg.configured,
    endpoint: 'PHP relay NcPulsa',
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
  const startedAt = Date.now();
  try {
    const result = await requestDigiflazzBalance(cfg, c.env);
    await logDigiflazzRequest(c.env.DB, 'balance-' + crypto.randomUUID(), result.httpStatus, result.raw, Date.now() - startedAt);
    if (result.httpStatus < 200 || result.httpStatus >= 300 || result.balance === null)
      return c.json({ ok: false, live: true, balance: null, httpStatus: result.httpStatus, message: result.message, providerRaw: result.raw }, 502);
    return c.json({ ok: true, live: true, balance: result.balance, observed_at: new Date().toISOString(), source: 'digiflazz_api', message: result.message });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Cek saldo Digiflazz gagal.';
    await logDigiflazzRequest(c.env.DB, 'balance-' + crypto.randomUUID(), 502, JSON.stringify({ error: message }), Date.now() - startedAt).catch(() => undefined);
    return c.json({ ok: false, live: false, balance: null, message }, 502);
  }
});

router.get('/callback/status', async c => {
  const secretConfigured = String(c.env.DIGIFLAZZ_WEBHOOK_SECRET || '').length >= 32 && String(c.env.DIGIFLAZZ_WEBHOOK_ID || '').length >= 4;
  const recent = await c.env.DB.prepare("SELECT id,request_ref,http_status,response_body,created_at FROM provider_request_logs WHERE provider='digiflazz-api' ORDER BY created_at DESC LIMIT 25").all<any>();
  return c.json({
    ok: true,
    endpoint: new URL('/api/provider/digiflazz/webhook', c.req.url).toString(),
    tokenConfigured: secretConfigured,
    webhookIdConfigured: String(c.env.DIGIFLAZZ_WEBHOOK_ID || '').length >= 4,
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
