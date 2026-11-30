import { Hono } from 'hono';
import type { Env } from './types';
import { auth, audit, decryptSecret, encryptSecret } from './security';

const r = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
r.use('*', auth);

type GatewaySettings = {
  gateway_url: string;
  gateway_secret_encrypted: string;
};

function isSuperAdmin(c: any) {
  return c.get('admin')?.role === 'Super Admin';
}

async function readSettings(env: Env): Promise<GatewaySettings | null> {
  return env.DB.prepare(
    'SELECT gateway_url,gateway_secret_encrypted FROM whatsapp_gateway_settings WHERE id=1'
  ).first<GatewaySettings>();
}

function validateGatewayUrl(value: unknown): string | null {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 500) return null;
  try {
    const url = new URL(raw);
    if (
      url.protocol !== 'https:' ||
      !url.hostname ||
      url.username ||
      url.password ||
      (url.pathname !== '/' && url.pathname !== '') ||
      url.search ||
      url.hash
    ) return null;
    return url.origin;
  } catch {
    return null;
  }
}

async function gatewayCall(env: Env, path: '/health' | '/status' | '/qr' | '/connect' | '/disconnect') {
  const settings = await readSettings(env);
  if (!settings) throw new Error('NOT_CONFIGURED');
  const secret = await decryptSecret(settings.gateway_secret_encrypted, env.SESSION_SECRET);
  const response = await fetch(new URL(path, settings.gateway_url + '/'), {
    method: path === '/connect' || path === '/disconnect' ? 'POST' : 'GET',
    headers: {
      'X-NcPulsa-Gateway-Secret': secret,
      'Content-Type': 'application/json'
    },
    body: path === '/connect' || path === '/disconnect' ? '{}' : undefined,
    signal: AbortSignal.timeout(12000)
  });
  const data = await response.json().catch(() => ({})) as Record<string, any>;
  if (!response.ok) throw new Error('GATEWAY_HTTP_' + response.status);
  return data;
}

function gatewayError(c: any, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  console.error('WHATSAPP_GATEWAY_ERROR', message);
  if (message === 'NOT_CONFIGURED') {
    return c.json({ error: 'Gateway belum dikonfigurasi. Isi URL dan Secret di panel ini.' }, 400);
  }
  if (message.startsWith('GATEWAY_HTTP_')) {
    return c.json({ error: 'Gateway merespons dengan kesalahan. Periksa URL dan Secret Gateway.' }, 502);
  }
  return c.json({ error: 'Tidak dapat menghubungi Gateway. Pastikan SubHub aktif dan URL benar.' }, 502);
}

r.get('/config', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const settings = await readSettings(c.env);
  return c.json({
    configured: Boolean(settings),
    gateway_url: settings?.gateway_url || '',
    secret_saved: Boolean(settings?.gateway_secret_encrypted)
  });
});

r.put('/config', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const gatewayUrl = validateGatewayUrl(body.gateway_url);
  const newSecret = String(body.gateway_secret || '');
  if (!gatewayUrl) {
    return c.json({ error: 'URL Gateway harus berupa alamat HTTPS yang valid, tanpa path tambahan.' }, 400);
  }
  if (newSecret && (newSecret.length < 32 || newSecret.length > 512)) {
    return c.json({ error: 'Secret Gateway harus minimal 32 dan maksimal 512 karakter.' }, 400);
  }

  const existing = await readSettings(c.env);
  if (!existing && !newSecret) {
    return c.json({ error: 'Secret wajib diisi saat konfigurasi pertama.' }, 400);
  }

  const encryptedSecret = newSecret
    ? await encryptSecret(newSecret, c.env.SESSION_SECRET)
    : existing!.gateway_secret_encrypted;
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO whatsapp_gateway_settings(id,gateway_url,gateway_secret_encrypted,updated_at)
     VALUES(1,?,?,?)
     ON CONFLICT(id) DO UPDATE SET
       gateway_url=excluded.gateway_url,
       gateway_secret_encrypted=excluded.gateway_secret_encrypted,
       updated_at=excluded.updated_at`
  ).bind(gatewayUrl, encryptedSecret, now).run();

  await audit(c, 'whatsapp.gateway_config_updated', 'whatsapp_gateway', '1', {
    gatewayUrl,
    secretUpdated: Boolean(newSecret)
  });

  return c.json({
    ok: true,
    message: 'Pengaturan WhatsApp Gateway berhasil disimpan dengan enkripsi.',
    configured: true,
    gateway_url: gatewayUrl,
    secret_saved: true
  });
});

r.post('/test', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  try {
    const result = await gatewayCall(c.env, '/health');
    if (result?.ok !== true) return c.json({ error: 'Gateway merespons, tetapi status health tidak valid.' }, 502);
    return c.json({ ok: true, message: 'Koneksi ke NcPulsa WhatsApp Gateway berhasil.', service: result.service || null });
  } catch (error) {
    return gatewayError(c, error);
  }
});

r.get('/status', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  try {
    return c.json(await gatewayCall(c.env, '/status'));
  } catch (error) {
    return gatewayError(c, error);
  }
});

r.get('/qr', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  try {
    c.header('Cache-Control', 'no-store');
    return c.json(await gatewayCall(c.env, '/qr'));
  } catch (error) {
    return gatewayError(c, error);
  }
});

r.post('/connect', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  try {
    return c.json(await gatewayCall(c.env, '/connect'));
  } catch (error) {
    return gatewayError(c, error);
  }
});

r.post('/disconnect', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  try {
    return c.json(await gatewayCall(c.env, '/disconnect'));
  } catch (error) {
    return gatewayError(c, error);
  }
});

export default r;
