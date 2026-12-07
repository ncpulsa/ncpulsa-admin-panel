import { Hono } from 'hono';
import type { Env, Admin } from './types';
import { auth } from './security';
import { requireCashierPermission } from './cashier-security';

// Cashier API sub-router. The global legacy permission mapper exempts only this
// namespace; auth and exact cashier permissions are enforced here.
const app = new Hono<{ Bindings: Env; Variables: { admin: Admin } }>();

app.use('*', auth);

app.get('/me', requireCashierPermission('cashier.catalog.read'), async (c) => {
  const admin = c.get('admin');
  c.header('Cache-Control', 'no-store');
  return c.json({ cashier: { id: admin.id, username: admin.username, display_name: admin.display_name, role: admin.role }, permissions: admin.permissions.filter((permission) => permission.startsWith('cashier.')) });
});

app.get('/catalog', requireCashierPermission('cashier.catalog.read'), async (c) => {
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 50)));
  const offset = Math.max(0, Number(c.req.query('offset') || 0));
  const search = String(c.req.query('search') || '').trim().slice(0, 80);
  const category = String(c.req.query('category') || '').trim().slice(0, 80);
  const term = '%' + search + '%';

  const where = [
    "p.status='active'",
    "(p.provider_active=1 OR p.provider_sku IS NULL)",
    "cat.status='active'"
  ];
  const args: unknown[] = [];
  if (search) {
    where.push('(p.name LIKE ? OR p.provider_sku LIKE ? OR p.brand LIKE ?)');
    args.push(term, term, term);
  }
  if (category) {
    where.push('cat.slug=?');
    args.push(category);
  }

  const clause = ' WHERE ' + where.join(' AND ');
  const [rows, total, categories] = await Promise.all([
    c.env.DB.prepare(`SELECT p.id,p.name,p.brand,p.product_type,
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
      ),p.selling_price)) AS selling_price,
      cat.name AS category_name,cat.slug AS category_slug
      FROM products p JOIN categories cat ON cat.id=p.category_id${clause}
      ORDER BY cat.sort_order ASC,p.name COLLATE NOCASE ASC LIMIT ? OFFSET ?`).bind(...args, limit, offset).all<any>(),
    c.env.DB.prepare(`SELECT COUNT(*) total FROM products p
      JOIN categories cat ON cat.id=p.category_id${clause}`).bind(...args).first<any>(),
    c.env.DB.prepare(`SELECT DISTINCT cat.name,cat.slug,cat.sort_order
      FROM categories cat JOIN products p ON p.category_id=cat.id
      WHERE cat.status='active' AND p.status='active'
        AND (p.provider_active=1 OR p.provider_sku IS NULL)
      ORDER BY cat.sort_order ASC,cat.name COLLATE NOCASE ASC`).all<any>()
  ]);

  c.header('Cache-Control', 'no-store');
  return c.json({
    items: rows.results || [],
    total: Number(total?.total || 0),
    limit,
    offset,
    categories: categories.results || []
  });
});

export default app;
