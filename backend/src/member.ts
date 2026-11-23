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
  const rows = await c.env.DB.prepare('SELECT p.id,p.name,p.brand,p.selling_price,p.product_type,c.name category,c.slug category_slug FROM products p JOIN categories c ON c.id=p.category_id WHERE p.status="active" AND c.status="active" ORDER BY c.sort_order,p.name LIMIT 500').all();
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


function newDepositCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(100 + (bytes[0] % 900));
}


routes.get('/bank-accounts', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(
    'SELECT id,bank_name,account_number,account_name FROM bank_accounts WHERE is_active=1 ORDER BY bank_name ASC'
  ).all();
  return c.json({ items: rows.results });
});

routes.post('/deposits', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const baseAmount = Number(body.amount);
  if (!Number.isSafeInteger(baseAmount) || baseAmount < 1000 || baseAmount > 100000000) {
    return c.json({ error: 'Nominal deposit minimal Rp1.000 dan maksimal Rp100.000.000.' }, 400);
  }

  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  for (let attempt = 0; attempt < 20; attempt++) {
    const code = newDepositCode();
    const id = crypto.randomUUID();
    const referenceCode = `DEP-${now.getTime()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const transferAmount = baseAmount + Number(code);
    const result = await c.env.DB.prepare(
      'INSERT INTO deposits(id,user_id,amount,method,reference_code,status,created_at,updated_at,base_amount,unique_code,expires_at) SELECT ?,?,?,\'bank_transfer\',?,\'pending\',?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM deposits WHERE unique_code=? AND status=\'pending\' AND expires_at>?)'
    ).bind(id, member.id, transferAmount, referenceCode, createdAt, createdAt, baseAmount, code, expiresAt, code, createdAt).run();

    if (result.meta.changes === 1) {
      return c.json({
        id,
        reference_code: referenceCode,
        base_amount: baseAmount,
        unique_code: code,
        transfer_amount: transferAmount,
        status: 'pending',
        expires_at: expiresAt
      }, 201);
    }
  }

  return c.json({ error: 'Belum dapat membuat kode unik. Silakan coba lagi.' }, 503);
});

routes.get('/deposits', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(
    'SELECT id,reference_code,base_amount,unique_code,amount transfer_amount,status,admin_note,created_at,updated_at,expires_at FROM deposits WHERE user_id=? ORDER BY created_at DESC LIMIT 50'
  ).bind(member.id).all();
  return c.json({ items: rows.results });
});

export default routes;
