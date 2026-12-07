import { Hono } from 'hono';
import type { Env, Admin } from './types';
import { auth, audit } from './security';
import { authenticatedCashierId, requireCashierPermission } from './cashier-security';

const app = new Hono<{ Bindings: Env; Variables: { admin: Admin } }>();
app.use('*', auth);

type ShiftRow = {
  id: string;
  cashier_admin_id: string;
  opening_cash: number;
  closing_cash: number | null;
  expected_cash: number | null;
  cash_difference: number | null;
  status: 'open' | 'closed';
  opened_at: string;
  closed_at: string | null;
};

function validMoney(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) &&
    value >= 0 && value <= Number.MAX_SAFE_INTEGER;
}

function shiftSummary(row: ShiftRow) {
  return {
    id: row.id,
    opening_cash: Number(row.opening_cash),
    closing_cash: row.closing_cash === null ? null : Number(row.closing_cash),
    expected_cash: row.expected_cash === null ? null : Number(row.expected_cash),
    cash_difference: row.cash_difference === null ? null : Number(row.cash_difference),
    status: row.status,
    opened_at: row.opened_at,
    closed_at: row.closed_at
  };
}

// Current shift is always resolved from the authenticated session, never from a client-supplied cashier ID.
app.get('/shifts/current', requireCashierPermission('cashier.shift.manage'), async (c) => {
  const ownerId = authenticatedCashierId(c.get('admin'));
  const row = await c.env.DB.prepare(`
    SELECT id,cashier_admin_id,opening_cash,closing_cash,expected_cash,cash_difference,
      status,opened_at,closed_at
    FROM cashier_shifts WHERE cashier_admin_id=? AND status='open'
    ORDER BY opened_at DESC LIMIT 1
  `).bind(ownerId).first<ShiftRow>();
  c.header('Cache-Control', 'no-store');
  return c.json({ shift: row ? shiftSummary(row) : null });
});

app.post('/shifts/open', requireCashierPermission('cashier.shift.manage'), async (c) => {
  const ownerId = authenticatedCashierId(c.get('admin'));
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const openingCash = body.opening_cash;
  if (!validMoney(openingCash)) {
    return c.json({ error: 'Modal awal harus berupa rupiah bulat, bilangan bulat non-negatif.' }, 400);
  }

  const existing = await c.env.DB.prepare(`
    SELECT id,cashier_admin_id,opening_cash,closing_cash,expected_cash,cash_difference,
      status,opened_at,closed_at
    FROM cashier_shifts WHERE cashier_admin_id=? AND status='open'
    LIMIT 1
  `).bind(ownerId).first<ShiftRow>();
  if (existing) return c.json({ error: 'Masih ada shift aktif. Tutup shift tersebut sebelum membuka shift baru.', shift: shiftSummary(existing) }, 409);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    await c.env.DB.prepare(`
      INSERT INTO cashier_shifts
        (id,cashier_admin_id,opening_cash,status,opened_at,created_at,updated_at)
      VALUES (?,?,?,'open',?,?,?)
    `).bind(id, ownerId, openingCash, now, now, now).run();
  } catch {
    // The partial unique index is the concurrency gate if two PCs submit simultaneously.
    const active = await c.env.DB.prepare(`
      SELECT id,cashier_admin_id,opening_cash,closing_cash,expected_cash,cash_difference,
        status,opened_at,closed_at
      FROM cashier_shifts WHERE cashier_admin_id=? AND status='open' LIMIT 1
    `).bind(ownerId).first<ShiftRow>();
    return c.json({
      error: 'Shift aktif sudah dibuat dari sesi atau komputer lain. Muat ulang status shift.',
      shift: active ? shiftSummary(active) : null
    }, 409);
  }

  await audit(c, 'cashier.shift.open', 'cashier_shift', id, { opening_cash: openingCash });
  const row = await c.env.DB.prepare(`
    SELECT id,cashier_admin_id,opening_cash,closing_cash,expected_cash,cash_difference,
      status,opened_at,closed_at FROM cashier_shifts WHERE id=?
  `).bind(id).first<ShiftRow>();
  c.header('Cache-Control', 'no-store');
  return c.json({ ok: true, shift: row ? shiftSummary(row) : null }, 201);
});

app.post('/shifts/:id/close', requireCashierPermission('cashier.shift.manage'), async (c) => {
  const ownerId = authenticatedCashierId(c.get('admin'));
  const shiftId = c.req.param('id');
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const closingCash = body.closing_cash;
  if (!shiftId || shiftId.length > 80 || !validMoney(closingCash)) {
    return c.json({ error: 'ID shift atau uang hasil hitung tidak valid.' }, 400);
  }

  const now = new Date().toISOString();
  const expectedExpression = `opening_cash + COALESCE((
    SELECT SUM(s.selling_price) FROM cashier_sales s
    WHERE s.shift_id=cashier_shifts.id AND s.payment_method='cash' AND s.status='success'
  ),0)`;
  const result = await c.env.DB.prepare(`
    UPDATE cashier_shifts
    SET closing_cash=?,
      expected_cash=${expectedExpression},
      cash_difference=? - (${expectedExpression}),
      status='closed',closed_at=?,updated_at=?
    WHERE id=? AND cashier_admin_id=? AND status='open'
      AND NOT EXISTS(
        SELECT 1 FROM cashier_sales s
        WHERE s.shift_id=cashier_shifts.id AND s.status IN ('created','queued','pending','unknown')
      )
  `).bind(closingCash, closingCash, now, now, shiftId, ownerId).run();

  const row = await c.env.DB.prepare(`
    SELECT id,cashier_admin_id,opening_cash,closing_cash,expected_cash,cash_difference,
      status,opened_at,closed_at
    FROM cashier_shifts WHERE id=? AND cashier_admin_id=?
  `).bind(shiftId, ownerId).first<ShiftRow>();
  if (!row) return c.json({ error: 'Shift tidak ditemukan atau bukan milik kasir ini.' }, 404);

  if (Number(result.meta?.changes || 0) === 1) {
    await audit(c, 'cashier.shift.close', 'cashier_shift', shiftId, {
      closing_cash: Number(row.closing_cash),
      expected_cash: Number(row.expected_cash),
      cash_difference: Number(row.cash_difference)
    });
  } else if (row.status !== 'closed') {
    const unresolved = await c.env.DB.prepare(
      "SELECT COUNT(*) AS total FROM cashier_sales WHERE shift_id=? AND status IN ('created','queued','pending','unknown')"
    ).bind(shiftId).first<{total:number}>();
    if (Number(unresolved?.total || 0) > 0) {
      return c.json({ error: 'Shift belum dapat ditutup karena masih ada transaksi belum final. Periksa status transaksi sampai sukses atau gagal.', unresolved_sales: Number(unresolved?.total || 0) }, 409);
    }
    return c.json({ error: 'Shift tidak dapat ditutup. Muat ulang status dan coba lagi.' }, 409);
  }

  // Repeated close requests return the original closed record without recalculating or overwriting it.
  c.header('Cache-Control', 'no-store');
  return c.json({ ok: true, duplicate: Number(result.meta?.changes || 0) !== 1, shift: shiftSummary(row) });
});

app.get('/shifts/history', requireCashierPermission('cashier.shift.manage'), async (c) => {
  const ownerId = authenticatedCashierId(c.get('admin'));
  const requestedLimit = Number(c.req.query('limit') || 30);
  const requestedOffset = Number(c.req.query('offset') || 0);
  const limit = Number.isSafeInteger(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 30;
  const offset = Number.isSafeInteger(requestedOffset) ? Math.max(0, requestedOffset) : 0;
  const rows = await c.env.DB.prepare(`
    SELECT id,cashier_admin_id,opening_cash,closing_cash,expected_cash,cash_difference,
      status,opened_at,closed_at
    FROM cashier_shifts WHERE cashier_admin_id=?
    ORDER BY opened_at DESC LIMIT ? OFFSET ?
  `).bind(ownerId, limit, offset).all<ShiftRow>();
  const count = await c.env.DB.prepare(
    'SELECT COUNT(*) AS total FROM cashier_shifts WHERE cashier_admin_id=?'
  ).bind(ownerId).first<{ total: number }>();
  c.header('Cache-Control', 'no-store');
  return c.json({ items: (rows.results || []).map(shiftSummary), total: Number(count?.total || 0), limit, offset });
});

export default app;
