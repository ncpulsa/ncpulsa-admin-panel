# Database
Migration `0001_initial.sql` membuat tabel admin/roles/permissions, users, products/categories, price rules, reseller, wallet ledger, deposits, payment transactions, transactions, callbacks, sync logs, promotions, notifications, support, audit, login attempts.

Jalankan migration sebelum seed role. D1 migration remote: `npx wrangler d1 migrations apply ncpulsa-db --remote`. Seed role: `npx wrangler d1 execute ncpulsa-db --remote --file=database/seeds/0001_roles.sql`.

Saldo harus direkonsiliasi dengan `wallets.balance` dan total ledger. Jangan edit saldo langsung melalui SQL console. Unique key `wallet_ledger(reference_type, reference_id)` membantu mencegah mutasi referensi yang sama dua kali. Tetap lakukan test race/concurrency sebelum produksi.
