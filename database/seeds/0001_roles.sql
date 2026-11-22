INSERT INTO roles(id,name,description) VALUES
('role-super','Super Admin','Akses penuh'),('role-product','Admin produk','Kelola katalog dan harga'),('role-transaction','Admin transaksi','Kelola transaksi'),('role-deposit','Admin deposit','Verifikasi deposit'),('role-customer','Admin pelanggan','Kelola pengguna'),('role-report','Admin laporan','Akses laporan');
INSERT INTO permissions(id,code,description) VALUES
('p-dashboard','dashboard.read','Lihat dashboard'),('p-products','products.manage','Kelola produk'),('p-users','users.manage','Kelola pengguna'),('p-transactions','transactions.manage','Kelola transaksi'),('p-deposits','deposits.manage','Kelola deposit'),('p-wallet','wallet.manage','Kelola wallet'),('p-reports','reports.read','Lihat laporan'),('p-provider','provider.manage','Kelola provider'),('p-support','support.manage','Kelola bantuan'),('p-settings','settings.manage','Kelola pengaturan');
INSERT INTO role_permissions(role_id,permission_id) SELECT 'role-product',id FROM permissions WHERE code IN('dashboard.read','products.manage');
INSERT INTO role_permissions(role_id,permission_id) SELECT 'role-transaction',id FROM permissions WHERE code IN('dashboard.read','transactions.manage');
INSERT INTO role_permissions(role_id,permission_id) SELECT 'role-deposit',id FROM permissions WHERE code IN('dashboard.read','deposits.manage','wallet.manage');
INSERT INTO role_permissions(role_id,permission_id) SELECT 'role-customer',id FROM permissions WHERE code IN('dashboard.read','users.manage','support.manage');
INSERT INTO role_permissions(role_id,permission_id) SELECT 'role-report',id FROM permissions WHERE code IN('dashboard.read','reports.read');
