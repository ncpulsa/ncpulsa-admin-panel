import { Hono } from 'hono';
import type { Env } from './types';
import { hashPassword, verifyPassword, createSession, readSession } from './security';

const routes = new Hono<{ Bindings: Env }>();
type Member = { id: string; username: string; name: string; phone: string | null; email: string | null; level: string; status: string };
async function memberAuth(c: any): Promise<Member | null> {
  const header = c.req.header('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  const id = await readSession(c.env, token, 'member');
  if (!id) return null;
  return await c.env.DB.prepare('SELECT id,username,name,phone,email,level,status FROM users WHERE id=? AND status="active"').bind(id).first() as Promise<Member | null>;
}
function safeMember(row: Member) {
  return { id: row.id, username: row.username, name: row.name, phone: row.phone, email: row.email, level: row.level };
}

routes.post('/auth/register', async c => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const username = String(body.username || '').trim();
  const name = String(body.name || '').trim();
  const phone = String(body.phone || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!/^[A-Za-z0-9_.-]{3,40}$/.test(username)) return c.json({ error: 'Username harus 3-40 karakter dan hanya berisi huruf, angka, titik, garis bawah, atau strip.' }, 400);
  if (name.length < 2 || name.length > 100) return c.json({ error: 'Nama wajib 2-100 karakter.' }, 400);
  if (phone.length < 8 || phone.length > 20 || !/^[0-9+ -]+$/.test(phone)) return c.json({ error: 'Nomor HP tidak valid.' }, 400);
  if (email && (email.length > 190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return c.json({ error: 'Email tidak valid.' }, 400);
  if (password.length < 8 || password.length > 128) return c.json({ error: 'Password minimal 8 karakter.' }, 400);
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const attempts = await c.env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND created_at>? AND success=0')
    .bind('member-register:' + ip, since).first<any>();
  if ((attempts?.n || 0) >= 5) return c.json({ error: 'Terlalu banyak pendaftaran dari jaringan ini. Coba lagi satu jam.' }, 429);
  await c.env.DB.prepare('INSERT INTO login_attempts(ip,success,created_at) VALUES(?,0,?)')
    .bind('member-register:' + ip, new Date().toISOString()).run();

  const id = crypto.randomUUID(), walletId = crypto.randomUUID(), now = new Date().toISOString();
  try {
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO users(id,username,email,phone,name,password_hash,level,status,created_at,updated_at) VALUES(?,?,?,?,?,?,"user","active",?,?)').bind(id, username, email || null, phone, name, await hashPassword(password), now, now),
      c.env.DB.prepare('INSERT INTO wallets(id,user_id,balance,updated_at) VALUES(?,?,0,?)').bind(walletId, id, now)
    ]);
  } catch {
    return c.json({ error: 'Username, nomor HP, atau email sudah terdaftar.' }, 409);
  }
  const token = await createSession(c.env, id, 'member');
  return c.json({ token, member: { id, username, name, phone, email: email || null, level: 'user' } }, 201);
});

routes.post('/auth/login', async c => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const who = String(body.username || '').trim();
  const password = String(body.password || '');
  if (!who || !password) return c.json({ error: 'Username/nomor HP dan password wajib diisi.' }, 400);
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const attempts = await c.env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND created_at>? AND success=0').bind('member:' + ip, since).first<any>();
  if ((attempts?.n || 0) >= 8) return c.json({ error: 'Terlalu banyak percobaan. Coba lagi 15 menit.' }, 429);
  const row = await c.env.DB.prepare('SELECT id,username,name,phone,email,level,status,password_hash FROM users WHERE username=? OR phone=? OR email=?').bind(who, who, who.toLowerCase()).first<any>();
  const ok = !!row && row.status === 'active' && !!row.password_hash && await verifyPassword(password, row.password_hash);
  await c.env.DB.prepare('INSERT INTO login_attempts(ip,success,created_at) VALUES(?,?,?)').bind('member:' + ip, ok ? 1 : 0, new Date().toISOString()).run();
  if (!ok) return c.json({ error: 'Akun atau password salah.' }, 401);
  const token = await createSession(c.env, row.id, 'member');
  return c.json({ token, member: safeMember(row as Member) });
});

routes.get('/auth/me', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Sesi member tidak valid atau kedaluwarsa.' }, 401);
  return c.json({ member: safeMember(member) });
});

routes.get('/dashboard', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const wallet = await c.env.DB.prepare('SELECT balance,updated_at FROM wallets WHERE user_id=?').bind(member.id).first<any>();
  const recent = await c.env.DB.prepare('SELECT t.id,t.destination,t.selling_price,t.status,t.serial_number,t.created_at,p.name product_name FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.user_id=? ORDER BY t.created_at DESC LIMIT 5').bind(member.id).all();
  return c.json({ member: safeMember(member), balance: Number(wallet?.balance || 0), balance_updated_at: wallet?.updated_at || null, recent_transactions: recent.results });
});

routes.get('/products', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(`SELECT p.id,p.name,p.brand,
   MAX(COALESCE(p.cost_price,0),COALESCE(
     (SELECT up.selling_price FROM user_prices up WHERE up.user_id=? AND up.product_id=p.id AND up.selling_price>=p.cost_price),
     (SELECT CASE
       WHEN pr.markup_type='fixed' THEN COALESCE(p.cost_price,0)+pr.markup_value
       WHEN pr.markup_type='percent' THEN (CAST(COALESCE(p.cost_price,0)*(1+pr.markup_value/100.0) AS INTEGER)+CASE WHEN COALESCE(p.cost_price,0)*(1+pr.markup_value/100.0)>CAST(COALESCE(p.cost_price,0)*(1+pr.markup_value/100.0) AS INTEGER) THEN 1 ELSE 0 END)
       WHEN pr.markup_type='manual' THEN pr.markup_value
       ELSE p.selling_price END
      FROM price_rules pr
      WHERE (pr.scope='level' AND lower(pr.level)=lower(?))
         OR (pr.scope='product' AND pr.scope_id=p.id)
         OR (pr.scope='category' AND pr.scope_id=p.category_id)
         OR (pr.scope='brand' AND lower(pr.scope_id)=lower(COALESCE(p.brand,'')))
         OR pr.scope='default'
      ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END,
               pr.updated_at DESC,pr.created_at DESC,pr.id DESC LIMIT 1),
     p.selling_price)) AS selling_price,
   p.product_type,p.is_promo,c.name category,c.slug category_slug
   FROM products p JOIN categories c ON c.id=p.category_id
   WHERE p.status='active' AND c.status='active'
   ORDER BY c.sort_order,p.name LIMIT 500`).bind(member.id,member.level||'user').all();
  return c.json({ items: rows.results });
});

routes.get('/transactions', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare('SELECT t.id,t.destination,t.selling_price,t.status,t.serial_number,t.provider_message,t.created_at,p.name product_name FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.user_id=? ORDER BY t.created_at DESC LIMIT 100').bind(member.id).all();
  return c.json({ items: rows.results });
});

routes.get('/wallet/ledger', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare('SELECT id,amount,direction,reference_type,description,created_at FROM wallet_ledger WHERE user_id=? ORDER BY created_at DESC LIMIT 100').bind(member.id).all();
  return c.json({ items: rows.results });
});

export default routes;
