-- Recover all non-Super-Admin roles by canonical name, even when a legacy
-- fixed role/permission ID is already occupied by an unrelated row.
-- Idempotent: preserves existing rows and only inserts missing names/codes.
-- Does not change admin accounts or existing role assignments.

INSERT INTO roles(id,name,description)
SELECT 'role-product-recovered-0034','Admin produk','Kelola katalog dan harga'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name='Admin produk')
  AND NOT EXISTS (SELECT 1 FROM roles WHERE id='role-product-recovered-0034');

INSERT INTO roles(id,name,description)
SELECT 'role-transaction-recovered-0034','Admin transaksi','Kelola transaksi'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name='Admin transaksi')
  AND NOT EXISTS (SELECT 1 FROM roles WHERE id='role-transaction-recovered-0034');

INSERT INTO roles(id,name,description)
SELECT 'role-deposit-recovered-0034','Admin deposit','Verifikasi deposit'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name='Admin deposit')
  AND NOT EXISTS (SELECT 1 FROM roles WHERE id='role-deposit-recovered-0034');

INSERT INTO roles(id,name,description)
SELECT 'role-customer-recovered-0034','Admin pelanggan','Kelola pengguna'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name='Admin pelanggan')
  AND NOT EXISTS (SELECT 1 FROM roles WHERE id='role-customer-recovered-0034');

INSERT INTO roles(id,name,description)
SELECT 'role-report-recovered-0034','Admin laporan','Akses laporan'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name='Admin laporan')
  AND NOT EXISTS (SELECT 1 FROM roles WHERE id='role-report-recovered-0034');

INSERT INTO permissions(id,code,description)
SELECT 'p-dashboard-recovered-0034','dashboard.read','Lihat dashboard'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code='dashboard.read')
  AND NOT EXISTS (SELECT 1 FROM permissions WHERE id='p-dashboard-recovered-0034');
INSERT INTO permissions(id,code,description)
SELECT 'p-products-recovered-0034','products.manage','Kelola produk'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code='products.manage')
  AND NOT EXISTS (SELECT 1 FROM permissions WHERE id='p-products-recovered-0034');
INSERT INTO permissions(id,code,description)
SELECT 'p-users-recovered-0034','users.manage','Kelola pengguna'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code='users.manage')
  AND NOT EXISTS (SELECT 1 FROM permissions WHERE id='p-users-recovered-0034');
INSERT INTO permissions(id,code,description)
SELECT 'p-transactions-recovered-0034','transactions.manage','Kelola transaksi'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code='transactions.manage')
  AND NOT EXISTS (SELECT 1 FROM permissions WHERE id='p-transactions-recovered-0034');
INSERT INTO permissions(id,code,description)
SELECT 'p-deposits-recovered-0034','deposits.manage','Kelola deposit'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code='deposits.manage')
  AND NOT EXISTS (SELECT 1 FROM permissions WHERE id='p-deposits-recovered-0034');
INSERT INTO permissions(id,code,description)
SELECT 'p-wallet-recovered-0034','wallet.manage','Kelola wallet'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code='wallet.manage')
  AND NOT EXISTS (SELECT 1 FROM permissions WHERE id='p-wallet-recovered-0034');
INSERT INTO permissions(id,code,description)
SELECT 'p-reports-recovered-0034','reports.read','Lihat laporan'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code='reports.read')
  AND NOT EXISTS (SELECT 1 FROM permissions WHERE id='p-reports-recovered-0034');
INSERT INTO permissions(id,code,description)
SELECT 'p-support-recovered-0034','support.manage','Kelola bantuan'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code='support.manage')
  AND NOT EXISTS (SELECT 1 FROM permissions WHERE id='p-support-recovered-0034');

INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.name='Admin produk' AND p.code IN ('dashboard.read','products.manage');
INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.name='Admin transaksi' AND p.code IN ('dashboard.read','transactions.manage');
INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.name='Admin deposit' AND p.code IN ('dashboard.read','deposits.manage','wallet.manage');
INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.name='Admin pelanggan' AND p.code IN ('dashboard.read','users.manage','support.manage');
INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.name='Admin laporan' AND p.code IN ('dashboard.read','reports.read');
