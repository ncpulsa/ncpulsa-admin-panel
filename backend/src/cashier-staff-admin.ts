import { Hono } from 'hono';
import type { Env, Admin } from './types';
import { auth, hashPassword, audit } from './security';
import { requireCashierPermission } from './cashier-security';

// Development-only router. It is intentionally not mounted in index.ts.
const app = new Hono<{ Bindings: Env; Variables: { admin: Admin } }>();
app.use('*', auth);
app.use('*', requireCashierPermission('cashiers.manage'));

app.get('/staff', async (c) => {
  const rows = await c.env.DB.prepare(`
    SELECT a.id,a.username,a.email,a.display_name,a.status,a.last_login_at,a.created_at
    FROM admins a
    JOIN admin_roles ar ON ar.admin_id=a.id
    JOIN roles r ON r.id=ar.role_id
    WHERE r.name='Kasir'
    ORDER BY a.created_at DESC
  `).all<any>();
  c.header('Cache-Control', 'no-store');
  return c.json({ items: rows.results || [] });
});

app.post('/staff', async (c) => {
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ error: 'Format data tidak valid' }, 400); }

  const username = String(body?.username || '').trim();
  const displayName = String(body?.display_name || '').trim();
  const email = String(body?.email || '').trim().toLowerCase();
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)) {
    return c.json({ error: 'Username harus 3–40 karakter dan hanya huruf, angka, titik, garis bawah, atau strip' }, 400);
  }
  if (displayName.length < 2 || displayName.length > 80) {
    return c.json({ error: 'Nama kasir harus 2–80 karakter' }, 400);
  }
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return c.json({ error: 'Format email tidak valid' }, 400);
  }
  if (password.length < 12 || password.length > 128) {
    return c.json({ error: 'Password kasir harus 12–128 karakter' }, 400);
  }

  const role = await c.env.DB.prepare("SELECT id FROM roles WHERE name='Kasir'").first<{ id: string }>();
  if (!role) return c.json({ error: 'Role Kasir belum tersedia. Migration masih perlu ditinjau dan dijalankan terpisah.' }, 503);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(password);
  try {
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO admins(id,username,email,display_name,password_hash,status,created_at) VALUES(?,?,?,?,?,?,?)')
        .bind(id, username, email || null, displayName, passwordHash, 'active', now),
      c.env.DB.prepare('INSERT INTO admin_roles(admin_id,role_id) VALUES(?,?)').bind(id, role.id)
    ]);
  } catch {
    return c.json({ error: 'Tidak dapat membuat akun. Username atau email mungkin sudah digunakan.' }, 409);
  }

  await audit(c, 'cashier.created', 'admin', id, { username, display_name: displayName });
  return c.json({ ok: true, id }, 201);
});

app.patch('/staff/:id', async (c) => {
  const actor = c.get('admin');
  const id = c.req.param('id');
  if (!id || id === actor.id) {
    return c.json({ error: 'Akun sendiri tidak dapat diubah melalui pengelolaan kasir' }, 400);
  }

  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ error: 'Format data tidak valid' }, 400); }
  const status = body?.status;
  const displayName = body?.display_name === undefined ? undefined : String(body.display_name).trim();
  if (status !== undefined && !['active', 'inactive', 'blocked'].includes(status)) {
    return c.json({ error: 'Status akun tidak valid' }, 400);
  }
  if (displayName !== undefined && (displayName.length < 2 || displayName.length > 80)) {
    return c.json({ error: 'Nama kasir harus 2–80 karakter' }, 400);
  }

  const existing = await c.env.DB.prepare(`
    SELECT a.id FROM admins a
    JOIN admin_roles ar ON ar.admin_id=a.id
    JOIN roles r ON r.id=ar.role_id
    WHERE a.id=? AND r.name='Kasir'
  `).bind(id).first<{ id: string }>();
  if (!existing) return c.json({ error: 'Akun kasir tidak ditemukan' }, 404);
  if (status === undefined && displayName === undefined) {
    return c.json({ error: 'Tidak ada perubahan yang diminta' }, 400);
  }

  const statements = [];
  if (status !== undefined) {
    statements.push(c.env.DB.prepare('UPDATE admins SET status=? WHERE id=?').bind(status, id));
  }
  if (displayName !== undefined) {
    statements.push(c.env.DB.prepare('UPDATE admins SET display_name=? WHERE id=?').bind(displayName, id));
  }
  await c.env.DB.batch(statements);
  await audit(c, 'cashier.updated', 'admin', id, {
    ...(status !== undefined ? { status } : {}),
    ...(displayName !== undefined ? { display_name: displayName } : {})
  });
  return c.json({ ok: true });
});

export default app;
