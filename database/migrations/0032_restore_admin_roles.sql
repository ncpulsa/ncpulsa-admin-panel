-- Restore the non-Super-Admin roles required by the admin account form.
-- Keep the existing production Super Admin row untouched (its ID may differ
-- from historical seed data). All inserts are idempotent.

INSERT OR IGNORE INTO roles(id,name,description) VALUES
  ('role-product','Admin produk','Kelola katalog dan harga'),
  ('role-transaction','Admin transaksi','Kelola transaksi'),
  ('role-deposit','Admin deposit','Verifikasi deposit'),
  ('role-customer','Admin pelanggan','Kelola pengguna'),
  ('role-report','Admin laporan','Akses laporan');

INSERT OR IGNORE INTO permissions(id,code,description) VALUES
  ('p-dashboard','dashboard.read','Lihat dashboard'),
  ('p-products','products.manage','Kelola produk'),
  ('p-users','users.manage','Kelola pengguna'),
  ('p-transactions','transactions.manage','Kelola transaksi'),
  ('p-deposits','deposits.manage','Kelola deposit'),
  ('p-wallet','wallet.manage','Kelola wallet'),
  ('p-reports','reports.read','Lihat laporan'),
  ('p-provider','provider.manage','Kelola provider'),
  ('p-support','support.manage','Kelola bantuan'),
  ('p-settings','settings.manage','Kelola pengaturan');

INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r, permissions p
WHERE r.name='Admin produk' AND p.code IN ('dashboard.read','products.manage');

INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r, permissions p
WHERE r.name='Admin transaksi' AND p.code IN ('dashboard.read','transactions.manage');

INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r, permissions p
WHERE r.name='Admin deposit' AND p.code IN ('dashboard.read','deposits.manage','wallet.manage');

INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r, permissions p
WHERE r.name='Admin pelanggan' AND p.code IN ('dashboard.read','users.manage','support.manage');

INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r, permissions p
WHERE r.name='Admin laporan' AND p.code IN ('dashboard.read','reports.read');
