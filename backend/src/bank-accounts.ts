import { Hono } from 'hono';
import type { Env } from './types';
import { audit } from './security';

const routes = new Hono<{ Bindings: Env; Variables: { admin: any } }>();

function cleanText(value: unknown, max: number): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
}

routes.get('/', async c => {
  const rows = await c.env.DB.prepare(
    'SELECT id,bank_name,account_number,account_name,is_active,created_at,updated_at FROM bank_accounts ORDER BY is_active DESC, bank_name ASC, created_at DESC'
  ).all();
  return c.json({ items: rows.results });
});

routes.post('/', async c => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const bankName = cleanText(body.bank_name, 60);
  const accountName = cleanText(body.account_name, 100);
  const accountNumber = String(body.account_number ?? '').replace(/[\s-]/g, '');
  if (bankName.length < 2 || accountName.length < 2 || !/^\d{5,30}$/.test(accountNumber)) {
    return c.json({ error: 'Nama bank, nama pemilik, dan nomor rekening 5-30 digit wajib valid.' }, 400);
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const isActive = body.is_active === false || body.is_active === 0 ? 0 : 1;
  await c.env.DB.prepare(
    'INSERT INTO bank_accounts(id,bank_name,account_number,account_name,is_active,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
  ).bind(id, bankName, accountNumber, accountName, isActive, now, now).run();
  await audit(c, 'bank_account.created', 'bank_account', id, { bank_name: bankName, is_active: !!isActive });
  return c.json({ id, bank_name: bankName, account_number: accountNumber, account_name: accountName, is_active: isActive }, 201);
});

routes.delete('/:id', async c => {
  const id = c.req.param('id');
  const current = await c.env.DB.prepare('SELECT id,bank_name,is_active FROM bank_accounts WHERE id=?').bind(id).first<any>();
  if (!current) return c.json({ error: 'Rekening tidak ditemukan.' }, 404);
  await c.env.DB.prepare('DELETE FROM bank_accounts WHERE id=?').bind(id).run();
  await audit(c, 'bank_account.deleted', 'bank_account', id, { bank_name: current.bank_name, was_active: !!current.is_active });
  return c.json({ ok: true, deleted: true });
});

routes.patch('/:id', async c => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const id = c.req.param('id');
  const current = await c.env.DB.prepare('SELECT * FROM bank_accounts WHERE id=?').bind(id).first<any>();
  if (!current) return c.json({ error: 'Rekening tidak ditemukan.' }, 404);
  const bankName = body.bank_name === undefined ? String(current.bank_name) : cleanText(body.bank_name, 60);
  const accountName = body.account_name === undefined ? String(current.account_name) : cleanText(body.account_name, 100);
  const accountNumber = body.account_number === undefined ? String(current.account_number) : String(body.account_number).replace(/[\s-]/g, '');
  const isActive = body.is_active === undefined ? Number(current.is_active) : (body.is_active === true || body.is_active === 1 ? 1 : 0);
  if (bankName.length < 2 || accountName.length < 2 || !/^\d{5,30}$/.test(accountNumber)) {
    return c.json({ error: 'Data rekening tidak valid.' }, 400);
  }
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    'UPDATE bank_accounts SET bank_name=?,account_number=?,account_name=?,is_active=?,updated_at=? WHERE id=?'
  ).bind(bankName, accountNumber, accountName, isActive, now, id).run();
  await audit(c, 'bank_account.updated', 'bank_account', id, { bank_name: bankName, is_active: !!isActive });
  return c.json({ ok: true });
});

export default routes;
