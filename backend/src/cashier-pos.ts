import { Hono } from 'hono';
import type { Env, Admin } from './types';
import { auth } from './security';
import { authenticatedCashierId, requireCashierPermission } from './cashier-security';

const app = new Hono<{ Bindings: Env; Variables: { admin: Admin } }>();
app.use('*', auth);

function validDestination(value: unknown): string | null {
  const destination = String(value ?? '').trim();
  if (destination.length < 3 || destination.length > 40) return null;
  if (!/^[0-9A-Za-z+*#(). -]+$/.test(destination)) return null;
  return destination;
}

app.post('/quotes', requireCashierPermission('cashier.sell'), async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const productId = String(body.product_id ?? '').trim();
  const destination = validDestination(body.destination);
  const paymentMethod = String(body.payment_method ?? '');
  const memberId = paymentMethod === 'member_wallet' ? String(body.member_id ?? '').trim() : null;
  if (!productId || productId.length > 80 || !destination ||
      !['cash', 'member_wallet'].includes(paymentMethod) ||
      (paymentMethod === 'member_wallet' && (!memberId || memberId.length > 80))) {
    return c.json({ error: 'Data produk, tujuan, atau metode pembayaran tidak valid.' }, 400);
  }

  const product = await c.env.DB.prepare(`
    SELECT p.id,p.name,p.provider_sku,p.product_type,p.cost_price,
      MAX(COALESCE(p.cost_price,0),COALESCE((
        SELECT CASE
          WHEN pr.markup_type='fixed' THEN COALESCE(p.cost_price,0)+pr.markup_value
          WHEN pr.markup_type='percent' THEN -CAST(-(COALESCE(p.cost_price,0)*(1+pr.markup_value/100.0)) AS INTEGER)
          WHEN pr.markup_type='manual' THEN pr.markup_value
          ELSE p.selling_price
        END
        FROM price_rules pr
        WHERE (pr.scope='product' AND pr.scope_id=p.id)
          OR (pr.scope='category' AND pr.scope_id=p.category_id)
          OR (pr.scope='brand' AND pr.scope_id=p.brand)
          OR pr.scope='default'
        ORDER BY CASE pr.scope WHEN 'product' THEN 1 WHEN 'category' THEN 2 WHEN 'brand' THEN 3 ELSE 4 END
        LIMIT 1
      ),p.selling_price)) AS selling_price
    FROM products p JOIN categories cat ON cat.id=p.category_id
    WHERE p.id=? AND p.status='active' AND cat.status='active'
      AND (p.provider_active=1 OR p.provider_sku IS NULL)
  `).bind(productId).first<any>();

  if (!product) return c.json({ error: 'Produk tidak ditemukan atau sedang tidak aktif.' }, 404);
  const amount = Number(product.selling_price);
  const cost = Number(product.cost_price);
  if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(cost) || cost < 0) {
    return c.json({ error: 'Harga produk belum valid. Hubungi admin.' }, 409);
  }

  if (memberId) {
    const member = await c.env.DB.prepare(
      'SELECT id FROM users WHERE id=? AND status="active"'
    ).bind(memberId).first<{ id: string }>();
    if (!member) return c.json({ error: 'Member tidak ditemukan atau tidak aktif.' }, 404);
  }

  const id = crypto.randomUUID();
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString();
  await c.env.DB.prepare(`
    INSERT INTO cashier_quotes
      (id,cashier_admin_id,product_id,destination,selling_price,cost_price,payment_method,member_id,status,expires_at,created_at)
    VALUES (?,?,?,?,?,?,?,?, 'open',?,?)
  `).bind(id, authenticatedCashierId(c.get('admin')), product.id, destination,
    amount, cost, paymentMethod, memberId, expiresAt, createdAt).run();

  c.header('Cache-Control', 'no-store');
  return c.json({
    quote: {
      id, product_id: product.id, product_name: product.name,
      product_type: product.product_type, destination,
      payment_method: paymentMethod, member_id: memberId,
      selling_price: amount, expires_at: expiresAt,
      // A quote is only a price lock. It does not charge a wallet or submit an order.
      payment_status: 'not_paid'
    }
  }, 201);
});

app.get('/history', requireCashierPermission('cashier.history.self'), async (c) => {
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 30)));
  const offset = Math.max(0, Number(c.req.query('offset') || 0));
  const status = String(c.req.query('status') || '').trim();
  if (status && !['created','queued','pending','success','failed','cancelled','unknown'].includes(status)) {
    return c.json({ error: 'Filter status tidak valid.' }, 400);
  }
  const ownerId = authenticatedCashierId(c.get('admin'));
  const where = status ? ' AND s.status=?' : '';
  const args = status ? [ownerId, status] : [ownerId];
  const [rows, count] = await Promise.all([
    c.env.DB.prepare(`
      SELECT s.id,s.quote_id,s.product_id,p.name AS product_name,s.destination,
        s.payment_method,s.member_id,s.selling_price,s.cash_received,s.change_amount,
        s.status,s.provider_ref,s.provider_serial,s.provider_message,s.created_at,s.updated_at
      FROM cashier_sales s JOIN products p ON p.id=s.product_id
      WHERE s.cashier_admin_id=?${where}
      ORDER BY s.created_at DESC LIMIT ? OFFSET ?
    `).bind(...args, limit, offset).all<any>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS total FROM cashier_sales s WHERE s.cashier_admin_id=?${where}`)
      .bind(...args).first<{ total: number }>()
  ]);
  c.header('Cache-Control', 'no-store');
  return c.json({ items: rows.results || [], total: Number(count?.total || 0), limit, offset });
});

export default app;
