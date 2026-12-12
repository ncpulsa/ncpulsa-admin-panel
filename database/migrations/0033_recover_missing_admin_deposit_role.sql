-- Recover the missing Admin deposit role without touching existing role rows.
-- The original 0032 migration may have skipped this row if its fixed ID was
-- already occupied. Use a distinct fallback ID, but keep the canonical role
-- name so existing API lookups and role-permission joins continue to work.

INSERT INTO roles(id,name,description)
SELECT 'role-deposit-recovered-0033','Admin deposit','Verifikasi deposit'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name='Admin deposit')
  AND NOT EXISTS (SELECT 1 FROM roles WHERE id='role-deposit-recovered-0033');

-- Ensure the permissions needed by the deposit role exist, without replacing
-- any existing permission IDs or descriptions.
INSERT INTO permissions(id,code,description)
SELECT 'p-dashboard-recovered-0033','dashboard.read','Lihat dashboard'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code='dashboard.read')
  AND NOT EXISTS (SELECT 1 FROM permissions WHERE id='p-dashboard-recovered-0033');

INSERT INTO permissions(id,code,description)
SELECT 'p-deposits-recovered-0033','deposits.manage','Kelola deposit'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code='deposits.manage')
  AND NOT EXISTS (SELECT 1 FROM permissions WHERE id='p-deposits-recovered-0033');

INSERT INTO permissions(id,code,description)
SELECT 'p-wallet-recovered-0033','wallet.manage','Kelola wallet'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code='wallet.manage')
  AND NOT EXISTS (SELECT 1 FROM permissions WHERE id='p-wallet-recovered-0033');

INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id
FROM roles r CROSS JOIN permissions p
WHERE r.name='Admin deposit'
  AND p.code IN ('dashboard.read','deposits.manage','wallet.manage');
