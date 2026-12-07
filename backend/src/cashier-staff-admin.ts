import { Hono } from 'hono';
import type { Env, Admin } from './types';
import { auth, hashPassword, audit } from './security';
import { requireCashierPermission } from './cashier-security';

// Admin-only cashier staff, sales, reporting and audit APIs.
const app = new Hono<{ Bindings: Env; Variables: { admin: Admin } }>();
app.use('*', auth);


app.get('/staff', requireCashierPermission('cashiers.manage'), async (c) => {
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

app.post('/staff', requireCashierPermission('cashiers.manage'), async (c) => {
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


function validReportDate(value: string): boolean {
  return !value || /^\d{4}-\d{2}-\d{2}$/.test(value);
}

app.get('/sales', requireCashierPermission('cashier.reports.all'), async (c) => {
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 50)));
  const offset = Math.max(0, Number(c.req.query('offset') || 0));
  const from = String(c.req.query('from') || '').trim();
  const to = String(c.req.query('to') || '').trim();
  const status = String(c.req.query('status') || '').trim();
  const cashierId = String(c.req.query('cashier_id') || '').trim();
  if (!validReportDate(from) || !validReportDate(to) ||
      (from && to && from > to) ||
      (status && !['created','queued','pending','success','failed','cancelled','unknown'].includes(status))) {
    return c.json({ error: 'Filter tanggal atau status tidak valid.' }, 400);
  }
  const where: string[] = [];
  const args: unknown[] = [];
  if (from) { where.push('date(s.created_at)>=date(?)'); args.push(from); }
  if (to) { where.push('date(s.created_at)<=date(?)'); args.push(to); }
  if (status) { where.push('s.status=?'); args.push(status); }
  if (cashierId) { where.push('s.cashier_admin_id=?'); args.push(cashierId); }
  const clause = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const [rows,count] = await Promise.all([
    c.env.DB.prepare(`
      SELECT s.id,s.cashier_admin_id,a.username AS cashier_username,a.display_name AS cashier_name,
        s.product_id,p.name AS product_name,s.destination,s.payment_method,s.member_id,
        s.selling_price,s.cost_price,s.profit,s.cash_received,s.change_amount,s.status,
        s.provider_ref,s.provider_serial,s.provider_message,s.created_at,s.updated_at
      FROM cashier_sales s
      JOIN admins a ON a.id=s.cashier_admin_id
      JOIN products p ON p.id=s.product_id
      ${clause}
      ORDER BY s.created_at DESC LIMIT ? OFFSET ?
    `).bind(...args,limit,offset).all<any>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS total FROM cashier_sales s${clause}`).bind(...args).first<{total:number}>()
  ]);
  c.header('Cache-Control','no-store');
  return c.json({items:rows.results||[],total:Number(count?.total||0),limit,offset});
});

app.get('/shifts', requireCashierPermission('cashier.reports.all'), async (c) => {
  const requestedLimit = Number(c.req.query('limit') || 50);
  const requestedOffset = Number(c.req.query('offset') || 0);
  const limit = Number.isSafeInteger(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
  const offset = Number.isSafeInteger(requestedOffset) ? Math.max(0, requestedOffset) : 0;
  const from = String(c.req.query('from') || '').trim();
  const to = String(c.req.query('to') || '').trim();
  const status = String(c.req.query('status') || '').trim();
  const cashierId = String(c.req.query('cashier_id') || '').trim();
  if (!validReportDate(from) || !validReportDate(to) || (from && to && from > to) ||
      (status && !['open','closed'].includes(status)) || cashierId.length > 80) {
    return c.json({ error: 'Filter shift tidak valid.' }, 400);
  }
  const where: string[] = [];
  const args: unknown[] = [];
  if (from) { where.push('date(sh.opened_at)>=date(?)'); args.push(from); }
  if (to) { where.push('date(sh.opened_at)<=date(?)'); args.push(to); }
  if (status) { where.push('sh.status=?'); args.push(status); }
  if (cashierId) { where.push('sh.cashier_admin_id=?'); args.push(cashierId); }
  const clause = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const [rows,count] = await Promise.all([
    c.env.DB.prepare(`
      SELECT sh.id,sh.cashier_admin_id,a.username AS cashier_username,a.display_name AS cashier_name,
        sh.opening_cash,sh.closing_cash,sh.expected_cash,sh.cash_difference,
        sh.status,sh.opened_at,sh.closed_at,
        (SELECT COUNT(*) FROM cashier_sales s WHERE s.shift_id=sh.id) AS sales_count,
        (SELECT COUNT(*) FROM cashier_sales s WHERE s.shift_id=sh.id AND s.status IN ('created','queued','pending','unknown')) AS unresolved_sales
      FROM cashier_shifts sh JOIN admins a ON a.id=sh.cashier_admin_id
      ${clause}
      ORDER BY sh.opened_at DESC LIMIT ? OFFSET ?
    `).bind(...args,limit,offset).all<any>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS total FROM cashier_shifts sh${clause}`).bind(...args).first<{total:number}>()
  ]);
  c.header('Cache-Control','no-store');
  return c.json({items:rows.results||[],total:Number(count?.total||0),limit,offset});
});

app.get('/reports', requireCashierPermission('cashier.reports.all'), async (c) => {
  const from = String(c.req.query('from') || '').trim();
  const to = String(c.req.query('to') || '').trim();
  if (!validReportDate(from) || !validReportDate(to) || (from && to && from > to)) {
    return c.json({ error: 'Rentang tanggal tidak valid.' }, 400);
  }
  const where: string[] = [];
  const args: unknown[] = [];
  if (from) { where.push('date(s.created_at)>=date(?)'); args.push(from); }
  if (to) { where.push('date(s.created_at)<=date(?)'); args.push(to); }
  const clause = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const shiftWhere: string[] = [];
  const shiftArgs: unknown[] = [];
  if (from) { shiftWhere.push('date(sh.opened_at)>=date(?)'); shiftArgs.push(from); }
  if (to) { shiftWhere.push('date(sh.opened_at)<=date(?)'); shiftArgs.push(to); }
  const shiftClause = shiftWhere.length ? ' WHERE ' + shiftWhere.join(' AND ') : '';
  const [totals,byCashier,daily,shiftSummary] = await Promise.all([
    c.env.DB.prepare(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN s.status='success' THEN 1 ELSE 0 END) AS success,
        SUM(CASE WHEN s.status='failed' THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN s.status IN ('created','queued','pending','unknown') THEN 1 ELSE 0 END) AS unresolved,
        COALESCE(SUM(CASE WHEN s.status='success' THEN s.selling_price ELSE 0 END),0) AS revenue,
        COALESCE(SUM(CASE WHEN s.status='success' THEN s.profit ELSE 0 END),0) AS profit,
        COALESCE(SUM(CASE WHEN s.status='success' AND s.payment_method='cash' THEN s.selling_price ELSE 0 END),0) AS cash_revenue,
        COALESCE(SUM(CASE WHEN s.status='success' AND s.payment_method='member_wallet' THEN s.selling_price ELSE 0 END),0) AS wallet_revenue
      FROM cashier_sales s${clause}
    `).bind(...args).first<any>(),
    c.env.DB.prepare(`
      SELECT s.cashier_admin_id,a.username,a.display_name,
        COUNT(*) AS total,
        SUM(CASE WHEN s.status='success' THEN 1 ELSE 0 END) AS success,
        SUM(CASE WHEN s.status='failed' THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN s.status IN ('created','queued','pending','unknown') THEN 1 ELSE 0 END) AS unresolved,
        COALESCE(SUM(CASE WHEN s.status='success' THEN s.selling_price ELSE 0 END),0) AS revenue,
        COALESCE(SUM(CASE WHEN s.status='success' THEN s.profit ELSE 0 END),0) AS profit
      FROM cashier_sales s JOIN admins a ON a.id=s.cashier_admin_id
      ${clause}
      GROUP BY s.cashier_admin_id,a.username,a.display_name
      ORDER BY revenue DESC,a.display_name COLLATE NOCASE
    `).bind(...args).all<any>(),
    c.env.DB.prepare(`
      SELECT date(s.created_at) AS day,COUNT(*) AS total,
        SUM(CASE WHEN s.status='success' THEN 1 ELSE 0 END) AS success,
        COALESCE(SUM(CASE WHEN s.status='success' THEN s.selling_price ELSE 0 END),0) AS revenue,
        COALESCE(SUM(CASE WHEN s.status='success' THEN s.profit ELSE 0 END),0) AS profit
      FROM cashier_sales s${clause}
      GROUP BY date(s.created_at) ORDER BY day DESC LIMIT 90
    `).bind(...args).all<any>(),
    c.env.DB.prepare(`
      SELECT COUNT(*) AS total_shifts,
        SUM(CASE WHEN sh.status='open' THEN 1 ELSE 0 END) AS open_shifts,
        SUM(CASE WHEN sh.status='closed' THEN 1 ELSE 0 END) AS closed_shifts,
        SUM(CASE WHEN sh.status='closed' AND sh.cash_difference<>0 THEN 1 ELSE 0 END) AS shifts_with_difference,
        COALESCE(SUM(CASE WHEN sh.status='closed' THEN sh.cash_difference ELSE 0 END),0) AS net_cash_difference
      FROM cashier_shifts sh${shiftClause}
    `).bind(...shiftArgs).first<any>()
  ]);
  c.header('Cache-Control','no-store');
  return c.json({totals:totals||{},by_cashier:byCashier.results||[],daily:daily.results||[],shift_summary:shiftSummary||{}});
});

app.get('/activity', requireCashierPermission('cashier.audit.read'), async (c) => {
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 50)));
  const rows = await c.env.DB.prepare(`
    SELECT l.id,l.action,l.entity,l.entity_id,l.details,l.created_at,
      a.username AS admin_username,a.display_name AS admin_name
    FROM admin_logs l LEFT JOIN admins a ON a.id=l.admin_id
    WHERE l.action LIKE 'cashier.%'
    ORDER BY l.created_at DESC LIMIT ?
  `).bind(limit).all<any>();
  c.header('Cache-Control','no-store');
  return c.json({items:rows.results||[]});
});

app.patch('/staff/:id', requireCashierPermission('cashiers.manage'), async (c) => {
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
