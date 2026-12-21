import { Hono } from 'hono';
import type { Env } from './types';
import { auth, audit } from './security';

const routes = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
routes.use('*', auth);

function validToken(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 100 && value.length <= 4096
    && !/\\s/.test(value);
}

async function tokenRowId(token: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return 'admin_fcm_' + [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

routes.post('/', async c => {
  const admin = c.get('admin');
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const platform = body.platform === undefined ? 'android' : body.platform;

  if (!validToken(token)) return c.json({ error: 'Token perangkat tidak valid.' }, 400);
  if (platform !== 'android') return c.json({ error: 'Platform tidak didukung.' }, 400);

  const now = new Date().toISOString();
  try {
    const id = await tokenRowId(token);
    const config = JSON.stringify({ token, admin_id: admin.id, platform: 'android' });
    await c.env.DB.prepare(
      'INSERT INTO scheduled_jobs(id,job_type,schedule,enabled,config_json,updated_at) VALUES(?,?,?,?,?,?) ' +
      'ON CONFLICT(id) DO UPDATE SET enabled=1,config_json=excluded.config_json,updated_at=excluded.updated_at'
    ).bind(id, 'admin_fcm_token', 'event', 1, config, now).run();
    await audit(c, 'admin.push_token.registered', 'scheduled_jobs', admin.id, { platform });
    return c.json({ ok: true, registered: true });
  } catch {
    return c.json({ error: 'Gagal mendaftarkan perangkat notifikasi.' }, 503);
  }
});

routes.delete('/', async c => {
  const admin = c.get('admin');
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const token = typeof body.token === 'string' ? body.token.trim() : '';

  if (!validToken(token)) return c.json({ error: 'Token perangkat tidak valid.' }, 400);
  try {
    const id = await tokenRowId(token);
    await c.env.DB.prepare(
      'DELETE FROM scheduled_jobs WHERE id=? AND job_type=? AND json_extract(config_json, '$.admin_id')=?'
    ).bind(id, 'admin_fcm_token', admin.id).run();
    await audit(c, 'admin.push_token.revoked', 'scheduled_jobs', admin.id, { platform: 'android' });
    return c.json({ ok: true, registered: false });
  } catch {
    return c.json({ error: 'Gagal menghapus perangkat notifikasi.' }, 503);
  }
});

export default routes;
