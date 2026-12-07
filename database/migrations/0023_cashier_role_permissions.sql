-- Add a dedicated least-privilege cashier role.
-- This migration is additive and has NOT been applied to any database.
INSERT OR IGNORE INTO roles(id,name,description)
VALUES('role-cashier','Kasir','Melayani transaksi loket dan melihat transaksi milik sendiri');

INSERT OR IGNORE INTO permissions(id,code,description) VALUES
('p-cashier-catalog','cashier.catalog.read','Melihat katalog produk untuk transaksi loket'),
('p-cashier-sell','cashier.sell','Membuat transaksi loket'),
('p-cashier-history','cashier.history.self','Melihat riwayat transaksi milik sendiri'),
('p-cashier-recheck','cashier.recheck.self','Memeriksa status transaksi milik sendiri'),
('p-cashiers-manage','cashiers.manage','Mengelola akun kasir'),
('p-cashier-reports','cashier.reports.all','Melihat laporan seluruh kasir'),
('p-cashier-audit','cashier.audit.read','Melihat aktivitas kasir');

-- Kasir receives only the four permissions required for their own workflow.
INSERT OR IGNORE INTO role_permissions(role_id,permission_id)
SELECT 'role-cashier',id FROM permissions
WHERE code IN(
  'cashier.catalog.read',
  'cashier.sell',
  'cashier.history.self',
  'cashier.recheck.self'
);

-- Management/report permissions are intentionally not granted to Kasir.
