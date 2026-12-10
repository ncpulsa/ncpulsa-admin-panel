import { Hono } from 'hono';
import type { Env } from './types';
import { auth, audit } from './security';

const r = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
r.use('*', auth);

function isSuperAdmin(c: any) {
  return c.get('admin')?.role === 'Super Admin';
}

function normalizePhone(value: unknown): string | null {
  let raw = String(value || '').trim().replace(/[\s().-]/g, '');
  if (raw.startsWith('+')) raw = raw.slice(1);
  if (raw.startsWith('0')) raw = '62' + raw.slice(1);
  if (!/^62[0-9]{8,13}$/.test(raw)) return null;
  return raw;
}

r.get('/config', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const row = await c.env.DB.prepare('SELECT phone_number,updated_at FROM whatsapp_cs_settings WHERE id=1').first<any>();
  return c.json({ configured: Boolean(row?.phone_number), phone_number: row?.phone_number || '', updated_at: row?.updated_at || null });
});

r.put('/config', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const phone = normalizePhone(body.phone_number);
  if (!phone) return c.json({ error: 'Nomor WhatsApp tidak valid. Gunakan format 08xxxxxxxxxx atau 628xxxxxxxxxx.' }, 400);
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO whatsapp_cs_settings(id,phone_number,updated_at) VALUES(1,?,?)
     ON CONFLICT(id) DO UPDATE SET phone_number=excluded.phone_number,updated_at=excluded.updated_at`
  ).bind(phone, now).run();
  await audit(c, 'whatsapp.cs_number_updated', 'whatsapp_cs', '1', { phone_number: phone });
  return c.json({ ok: true, configured: true, phone_number: phone, updated_at: now, message: 'Nomor WhatsApp CS berhasil disimpan.' });
});

export default r;
