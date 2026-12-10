import { Hono } from 'hono';
import type { Env } from './types';
import { getDigiflazzCredentials, requestDigiflazzBalance, logDigiflazzRequest } from './digiflazz-service';
import { encryptSecret } from './security';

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

async function readWebhookId(db: D1Database): Promise<string> {
  try {
    const row = await db.prepare("SELECT webhook_id FROM provider_runtime_settings WHERE provider='digiflazz'").first<any>();
    return String(row?.webhook_id || '');
  } catch { return ''; }
}

async function readWebhookSecretConfigured(db: D1Database, env: Env): Promise<boolean> {
  try {
    const row = await db.prepare("SELECT webhook_secret_encrypted FROM provider_runtime_settings WHERE provider='digiflazz'").first<any>();
    if (row?.webhook_secret_encrypted) return true;
  } catch { /* Older database schema: fall back to the legacy Worker secret. */ }
  return String(env.DIGIFLAZZ_WEBHOOK_SECRET || '').length >= 32;
}

async function readProductionSwitch(db: D1Database): Promise<boolean> {
  try {
    const row = await db.prepare("SELECT production_enabled FROM provider_runtime_settings WHERE provider='digiflazz'").first<any>();
    return Number(row?.production_enabled || 0) === 1;
  } catch {
    return false;
  }
}

router.patch('/webhook/config', async c => {
  const actor = c.get('admin');
  if (!['Super Admin', 'Developer'].includes(String(actor?.role || '')))
    return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengubah ID webhook.' }, 403);
  const body = await c.req.json<any>();
  const webhookId = String(body.webhookId || '').trim();
  if (webhookId.length < 4 || webhookId.length > 128 || !/^[A-Za-z0-9_-]+$/.test(webhookId))
    return c.json({ error: 'ID webhook tidak valid. Gunakan 4–128 karakter huruf, angka, garis bawah, atau tanda hubung.' }, 400);
  const now = new Date().toISOString();
  await c.env.DB.prepare("INSERT INTO provider_runtime_settings(provider,production_enabled,webhook_id,updated_by,updated_at) VALUES('digiflazz',0,?,?,?) ON CONFLICT(provider) DO UPDATE SET webhook_id=excluded.webhook_id,updated_by=excluded.updated_by,updated_at=excluded.updated_at")
    .bind(webhookId, String(actor.id), now).run();
  await c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), String(actor.id), 'digiflazz.webhook_id_updated', 'provider', 'digiflazz', JSON.stringify({ webhookId }), now).run();
  return c.json({ ok: true, webhookIdConfigured: true, updatedAt: now });
});

router.post('/webhook/secret', async c => {
  const actor = c.get('admin');
  if (!['Super Admin', 'Developer'].includes(String(actor?.role || '')))
    return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengubah Secret Webhook.' }, 403);
  const body = await c.req.json<any>();
  const secret = String(body.secret || '').trim();
  if (secret.length < 32 || secret.length > 512)
    return c.json({ error: 'Secret HMAC-SHA1 wajib 32–512 karakter.' }, 400);
  const encrypted = await encryptSecret(secret, c.env.SESSION_SECRET);
  const now = new Date().toISOString();
  await c.env.DB.prepare("INSERT INTO provider_runtime_settings(provider,production_enabled,webhook_secret_encrypted,updated_by,updated_at) VALUES('digiflazz',0,?,?,?) ON CONFLICT(provider) DO UPDATE SET webhook_secret_encrypted=excluded.webhook_secret_encrypted,updated_by=excluded.updated_by,updated_at=excluded.updated_at")
    .bind(encrypted, String(actor.id), now).run();
  await c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), String(actor.id), 'digiflazz.webhook_secret_updated', 'provider', 'digiflazz', JSON.stringify({ configured: true }), now).run();
  return c.json({ ok: true, webhookSecretConfigured: true, updatedAt: now });
});

router.post('/webhook/ping', async c => {
  const actor = c.get('admin');
  if (!['Super Admin', 'Developer'].includes(String(actor?.role || '')))
    return c.json({ error: 'Hanya Super Admin atau Developer yang dapat menguji webhook.' }, 403);
  const webhookId = await readWebhookId(c.env.DB);
  if (!/^[A-Za-z0-9_-]{4,128}$/.test(webhookId))
    return c.json({ error: 'ID webhook Digiflazz belum valid. Simpan ID webhook terlebih dahulu.' }, 409);

  const started = Date.now();
  try {
    const response = await fetch(
      'https://api.digiflazz.com/v1/report/hooks/' + encodeURIComponent(webhookId) + '/pings',
      { method: 'POST', headers: { Accept: '*/*' }, signal: AbortSignal.timeout(15000) }
    );
    const raw = await response.text();
    let payload: any = null;
    try { payload = JSON.parse(raw); } catch {}
    const data = payload && typeof payload === 'object' ? payload : {};
    const pingValid = response.ok && String(data.hook_id || '') === webhookId &&
      Boolean(data.sed) && Boolean(data.hook && typeof data.hook === 'object');

    // Digiflazz documents a JSON ping response (normally HTTP 200). Some
    // upstream responses may acknowledge the trigger with HTTP 204 and no
    // body. Treat 204 as "trigger accepted, callback not yet verified" rather
    // than reporting a transport failure or claiming the callback succeeded.
    const acknowledgedWithoutPayload = response.status === 204;
    const result = pingValid ? 'requested' : acknowledgedWithoutPayload ? 'accepted_no_content' : 'rejected';
    await logDigiflazzRequest(c.env.DB, 'webhook:ping-test:' + webhookId, response.status,
      JSON.stringify({ type: 'webhook_ping_test', result,
        providerHttpStatus: response.status, pingPayloadReceived: Boolean(data.sed),
        hookIdMatches: String(data.hook_id || '') === webhookId,
        hookUrl: typeof data.hook?.url === 'string' ? data.hook.url : null,
        callbackVerification: pingValid ? 'payload_received' : acknowledgedWithoutPayload ? 'pending_callback' : 'not_confirmed',
        durationMs: Date.now() - started }), Date.now() - started).catch(() => undefined);

    if (acknowledgedWithoutPayload) {
      return c.json({ ok: true, pingRequested: true, callbackVerified: false, webhookId,
        providerHttpStatus: response.status,
        message: 'Digiflazz menerima pemicu ping (HTTP 204), tetapi tidak mengirim payload pada respons API. Periksa Riwayat Callback untuk memastikan event ping benar-benar masuk ke Worker dan mendapat HTTP 200.' }, 202);
    }
    if (!response.ok || !pingValid)
      return c.json({ ok: false, message: 'Respons Ping Digiflazz tidak berisi payload ping yang valid; callback belum dapat dinyatakan teruji.',
        providerHttpStatus: response.status, detail: raw.slice(0, 500) }, 502);
    return c.json({ ok: true, pingRequested: true, callbackVerified: false, webhookId,
      callbackUrl: String(data.hook.url || ''), providerHttpStatus: response.status,
      message: 'Digiflazz mengembalikan payload ping. Periksa Riwayat Callback untuk memastikan Worker menerima event ping dengan HTTP 200.' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Ping webhook gagal.';
    await logDigiflazzRequest(c.env.DB, 'webhook:ping-test:' + webhookId, 502,
      JSON.stringify({ type: 'webhook_ping_test', result: 'error', error: message.slice(0, 240) }),
      Date.now() - started).catch(() => undefined);
    return c.json({ ok: false, message: 'Tidak dapat menghubungi endpoint ping Digiflazz.', detail: message }, 502);
  }
});

router.get('/control', async c => {
  const enabled = await readProductionSwitch(c.env.DB);
  const row = await c.env.DB.prepare("SELECT updated_at, updated_by FROM provider_runtime_settings WHERE provider='digiflazz'").first<any>().catch(() => null);
  return c.json({ ok: true, productionEnabled: enabled, updatedAt: row?.updated_at || null, updatedBy: row?.updated_by || null });
});

router.patch('/control', async c => {
  const actor = c.get('admin');
  if (!['Super Admin', 'Developer'].includes(String(actor?.role || '')))
    return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengubah Mode Production.' }, 403);
  const body = await c.req.json<any>();
  if (typeof body.enabled !== 'boolean') return c.json({ error: 'Nilai enabled harus true atau false.' }, 400);
  if (body.enabled) {
    const cfg = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
    const relayHealthy = await probeDigiflazzRelay(c.env);
    const checks = {
      apiBuyerCredentials: cfg.configured,
      relayUrlConfigured: /^https:\/\/[^/]+\/digiflazz-relay\.php$/i.test(String(c.env.NCPULSA_RELAY_URL || '')),
      relaySecretConfigured: String(c.env.NCPULSA_RELAY_SECRET || '').length >= 32,
      relayHealthy,
      webhookSecret: await readWebhookSecretConfigured(c.env.DB, c.env),
      webhookId: (await readWebhookId(c.env.DB)).length >= 4
    };
    const failed = Object.entries(checks).filter(([, value]) => !value).map(([key]) => key);
    if (failed.length) return c.json({ error: 'Production belum dapat diaktifkan. Selesaikan pemeriksaan koneksi terlebih dahulu.', failed }, 409);
  }
  const now = new Date().toISOString();
  await c.env.DB.prepare("INSERT INTO provider_runtime_settings(provider,production_enabled,updated_by,updated_at) VALUES('digiflazz',?,?,?) ON CONFLICT(provider) DO UPDATE SET production_enabled=excluded.production_enabled,updated_by=excluded.updated_by,updated_at=excluded.updated_at")
    .bind(body.enabled ? 1 : 0, String(actor.id), now).run();
  await c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), String(actor.id), body.enabled ? 'digiflazz.production_enabled' : 'digiflazz.production_disabled', 'provider', 'digiflazz', JSON.stringify({ enabled: body.enabled }), now).run();
  return c.json({ ok: true, productionEnabled: body.enabled, updatedAt: now });
});

router.get('/status', async c => {
  const cfg = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  const [relayHealthy, productionEnabled] = await Promise.all([
    probeDigiflazzRelay(c.env),
    readProductionSwitch(c.env.DB)
  ]);
  const checks = {
    workerProductionGate: productionEnabled,
    apiBuyerCredentials: cfg.configured,
    relayUrlConfigured: /^https:\/\/[^/]+\/digiflazz-relay\.php$/i.test(String(c.env.NCPULSA_RELAY_URL || '')),
    relaySecretConfigured: String(c.env.NCPULSA_RELAY_SECRET || '').length >= 32,
    relayHealthy,
    webhookSecret: await readWebhookSecretConfigured(c.env.DB, c.env),
    webhookId: (await readWebhookId(c.env.DB)).length >= 4
  };
  const connectionReady = checks.apiBuyerCredentials && checks.relayUrlConfigured && checks.relaySecretConfigured && checks.relayHealthy && checks.webhookSecret && checks.webhookId;
  const ready = productionEnabled && connectionReady;
  return c.json({
    ok: true,
    provider: 'Digiflazz Buyer API Production',
    state: ready ? 'ready' : productionEnabled ? 'not_ready' : 'disabled',
    primaryRouteActive: ready,
    workerChecksReady: ready,
    connectionReady,
    productionEnabled,
    checks,
    relayRequired: true,
    otomaxRequired: false,
    message: ready
      ? 'Mode Production aktif. Transaksi menggunakan Digiflazz Buyer API melalui PHP relay NcPulsa.'
      : !productionEnabled
        ? connectionReady ? 'Koneksi siap. Mode Production masih nonaktif; aktifkan melalui panel Developer.' : 'Mode Production nonaktif. Periksa kredensial API Buyer, koneksi relay, serta konfigurasi webhook.'
        : 'Mode Production aktif, tetapi koneksi belum siap. Transaksi tetap akan ditolak sampai seluruh pemeriksaan lolos.',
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
  const secretConfigured = await readWebhookSecretConfigured(c.env.DB, c.env);
  const webhookIdConfigured = (await readWebhookId(c.env.DB)).length >= 4;
  // Show webhook-specific deliveries separately from outbound API requests.
  // This makes it possible to distinguish "Digiflazz never called us" from
  // "callback arrived but was rejected/mismatched/failed during settlement".
  const recent = await c.env.DB.prepare(
    "SELECT id,request_ref,http_status,response_body,created_at FROM provider_request_logs WHERE provider='digiflazz-api' AND request_ref LIKE 'webhook:%' ORDER BY created_at DESC LIMIT 25"
  ).all<any>();
  return c.json({
    ok: true,
    endpoint: new URL('/api/provider/digiflazz/webhook', c.req.url).toString(),
    tokenConfigured: secretConfigured,
    webhookIdConfigured,
    callbackReady: secretConfigured && webhookIdConfigured,
    authMode: secretConfigured ? 'hmac-sha1' : 'not_configured',
    recent: recent.results || []
  });
});

router.get('/logs', async c => {
  const rows = await c.env.DB.prepare("SELECT id,mode,request_ref,http_status,response_body,duration_ms,created_at FROM provider_request_logs WHERE provider='digiflazz-api' ORDER BY created_at DESC LIMIT 50").all();
  return c.json({ items: rows.results });
});

export default router;
