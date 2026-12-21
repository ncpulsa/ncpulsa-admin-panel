import { Hono } from 'hono';
import type { Env } from './types';
import { auth, audit } from './security';

const routes = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
routes.use('*', auth);

function validToken(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 100 && value.length <= 4096
    && !/\s/.test(value);
}

routes.post('/token', async c => {
  const admin = c.get('admin');
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const platform = body.platform === undefined ? 'android' : body.platform;

  if (!validToken(token)) return c.json({ error: 'Token perangkat tidak valid.' }, 400);
  if (platform !== 'android') return c.json({ error: 'Platform tidak didukung.' }, 400);

  const now = new Date().toISOString();
  try {
    await c.env.DB.prepare(
      'INSERT INTO admin_push_tokens(id,admin_id,token,platform,created_at,updated_at) VALUES(?,?,?,?,?,?) ' +
      'ON CONFLICT(token) DO UPDATE SET admin_id=excluded.admin_id,platform=excluded.platform,updated_at=excluded.updated_at'
    ).bind(crypto.randomUUID(), admin.id, token, platform, now, now).run();
    await audit(c, 'admin.push_token.registered', 'admin_push_tokens', admin.id, { platform });
    return c.json({ ok: true, registered: true });
  } catch {
    return c.json({ error: 'Gagal mendaftarkan perangkat notifikasi.' }, 503);
  }
});

routes.delete('/token', async c => {
  const admin = c.get('admin');
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const token = typeof body.token === 'string' ? body.token.trim() : '';

  if (!validToken(token)) return c.json({ error: 'Token perangkat tidak valid.' }, 400);
  try {
    await c.env.DB.prepare('DELETE FROM admin_push_tokens WHERE admin_id=? AND token=?')
      .bind(admin.id, token).run();
    await audit(c, 'admin.push_token.revoked', 'admin_push_tokens', admin.id, { platform: 'android' });
    return c.json({ ok: true, registered: false });
  } catch {
    return c.json({ error: 'Gagal menghapus perangkat notifikasi.' }, 503);
  }
});

export default routes;
