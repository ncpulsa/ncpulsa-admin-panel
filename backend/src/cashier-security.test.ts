import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { Admin } from './types';
import { authenticatedCashierId, requireCashierPermission } from './cashier-security';

const cashier: Admin = {
  id: 'cashier-01',
  username: 'kasir01',
  display_name: 'Kasir Satu',
  role: 'Kasir',
  permissions: ['cashier.catalog.read', 'cashier.sell', 'cashier.history.self', 'cashier.recheck.self']
};

function testApp(admin: Admin | null) {
  const app = new Hono<{ Variables: { admin: Admin } }>();
  app.use('*', async (c, next) => {
    if (admin) c.set('admin', admin);
    await next();
  });
  app.get('/catalog', requireCashierPermission('cashier.catalog.read'), c => c.json({ ok: true }));
  app.get('/sales', requireCashierPermission('cashier.sell'), c => c.json({ ok: true }));
  return app;
}

describe('cashier authorization foundation', () => {
  it('allows a cashier with the exact required permission', async () => {
    const response = await testApp(cashier).request('/catalog');
    expect(response.status).toBe(200);
  });

  it('denies a cashier missing the exact permission', async () => {
    const limited = { ...cashier, permissions: ['cashier.catalog.read'] };
    const response = await testApp(limited).request('/sales');
    expect(response.status).toBe(403);
  });

  it('denies unauthenticated requests', async () => {
    const response = await testApp(null).request('/catalog');
    expect(response.status).toBe(401);
  });

  it('allows Super Admin by explicit default policy', async () => {
    const superAdmin = { ...cashier, id: 'admin-01', role: 'Super Admin', permissions: [] };
    const response = await testApp(superAdmin).request('/sales');
    expect(response.status).toBe(200);
  });

  it('uses the authenticated identity as the cashier owner', () => {
    expect(authenticatedCashierId(cashier)).toBe('cashier-01');
  });

  it('rejects a missing authenticated identity', () => {
    expect(() => authenticatedCashierId({ ...cashier, id: '' })).toThrow();
  });
});
