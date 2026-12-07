import type { MiddlewareHandler } from 'hono';
import type { Env, Admin } from './types';

/**
 * Route-level authorization for cashier APIs.
 *
 * Mount AFTER the existing admin auth middleware. This intentionally does not
 * infer access from legacy route-prefix permissions such as transactions.manage.
 * Every cashier route must name its exact cashier.* permission.
 */
type CashierContext = {
  Bindings: Env;
  Variables: { admin: Admin };
};

export function requireCashierPermission(
  permission: string,
  options: { allowSuperAdmin?: boolean } = {}
): MiddlewareHandler<CashierContext> {
  const allowSuperAdmin = options.allowSuperAdmin ?? true;

  return async (c, next) => {
    const admin = c.get('admin');

    if (!admin?.id) {
      return c.json({ error: 'Autentikasi diperlukan' }, 401);
    }

    if (allowSuperAdmin && admin.role === 'Super Admin') {
      await next();
      return;
    }

    const permissions = Array.isArray(admin.permissions)
      ? admin.permissions
      : [];

    if (!permissions.includes(permission)) {
      return c.json({ error: 'Tidak memiliki izin untuk fitur kasir' }, 403);
    }

    await next();
  };
}

/**
 * Use this authenticated ID as the cashier owner filter in every self-service
 * history/detail/recheck query. Never accept cashier_admin_id from request JSON
 * or query parameters for self-service routes.
 */
export function authenticatedCashierId(admin: Admin): string {
  if (!admin?.id) {
    throw new Error('Authenticated cashier identity is required');
  }
  return admin.id;
}
