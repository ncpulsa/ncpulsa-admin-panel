import { Hono } from 'hono';
import type { Env } from './types';
import { auth, encryptSecret, audit } from './security';

const routes = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
routes.use('*', auth);

async function currentSetting(env: Env) {
  if (String(env.IDENTITY_NIK_HMAC_SECRET || '').trim().length >= 32) return 'environment';
  const row = await env.DB.prepare('SELECT secret_encrypted FROM identity_security_settings WHERE id=1')
    .first<{ secret_encrypted: string }>();
  return row?.secret_encrypted ? 'panel' : 'missing';
}

routes.get('/status', async c => {
  if (c.get('admin')?.role !== 'Super Admin') return c.json({ error: 'Hanya Super Admin yang dapat mengelola kunci ini.' }, 403);
  try {
    const source = await currentSetting(c.env);
    return c.json({ configured: source !== 'missing', source, can_set: source === 'missing' });
  } catch {
    return c.json({ error: 'Tabel pengaturan keamanan belum tersedia. Jalankan migrasi database terlebih dahulu.' }, 503);
  }
});

routes.put('/config', async c => {
  if (c.get('admin')?.role !== 'Super Admin') return c.json({ error: 'Hanya Super Admin yang dapat mengelola kunci ini.' }, 403);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const secret = typeof body.secret === 'string' ? body.secret.trim() : '';
  if (secret.length < 32 || secret.length > 512) return c.json({ error: 'Secret harus 32–512 karakter.' }, 400);
  try {
    if (String(c.env.IDENTITY_NIK_HMAC_SECRET || '').trim().length >= 32) {
      return c.json({ error: 'Kunci sudah diatur melalui Cloudflare Worker dan tidak dapat diganti dari panel.' }, 409);
    }
    const existing = await c.env.DB.prepare('SELECT secret_encrypted FROM identity_security_settings WHERE id=1')
      .first<{ secret_encrypted: string }>();
    if (existing?.secret_encrypted) return c.json({ error: 'Kunci sudah tersimpan. Kunci tidak dapat diganti karena dipakai untuk mengunci identitas yang telah terdaftar.' }, 409);
    const count = await c.env.DB.prepare('SELECT COUNT(*) total FROM member_identity_verifications').first<{ total: number }>();
    if (Number(count?.total || 0) > 0) return c.json({ error: 'Kunci tidak dapat dipasang setelah ada data verifikasi. Hubungi pengelola sistem.' }, 409);
    const encrypted = await encryptSecret(secret, c.env.SESSION_SECRET);
    await c.env.DB.prepare('INSERT INTO identity_security_settings(id,secret_encrypted,created_at,updated_at) VALUES(1,?,?,?)')
      .bind(encrypted, new Date().toISOString(), new Date().toISOString()).run();
    await audit(c, 'identity_security.secret_configured', 'identity_security_settings', '1', { source: 'admin_panel' });
    return c.json({ ok: true, message: 'Secret IDENTITY_NIK_HMAC_SECRET tersimpan terenkripsi. Nilai secret tidak akan ditampilkan kembali.' });
  } catch {
    return c.json({ error: 'Gagal menyimpan secret. Pastikan migrasi database sudah diterapkan.' }, 503);
  }
});

export default routes;
