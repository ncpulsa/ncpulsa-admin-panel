# NcPulsa Admin Panel

Admin console berbasis React + Vite (Cloudflare Pages), Hono (Cloudflare Workers), D1, R2, dan Cron Triggers.

> **Status rilis:** NcPulsa memakai Digiflazz Buyer API sebagai satu-satunya jalur provider transaksi. Katalog dan saldo menggunakan API Digiflazz melalui relay HTTPS khusus. Production gate tetap nonaktif sampai relay, webhook, whitelist IP, dan seluruh pengujian staging diverifikasi. Jangan membuka transaksi produksi sebelum saldo, relay, callback, dan pengujian diverifikasi.

## Struktur
- `frontend/` UI responsif React
- `backend/` API Worker Hono
- `database/migrations/` skema D1
- `database/seeds/` role dan permission awal
- `docs/` panduan instalasi, API, integrasi, operasi
- `cloudflare/` contoh konfigurasi Pages dan Worker
- `scripts/` utilitas bootstrap
- `tests/` pengujian backend

## Persyaratan
Node.js 20+, npm 10+, akun Cloudflare, Wrangler 4.

## Jalankan lokal
1. `npm install`
2. Buat database D1 lokal: `npx wrangler d1 create ncpulsa-db` (simpan ID database ke `backend/wrangler.toml`).
3. `npm run db:migrate:local`
4. Seed role: lihat `docs/INSTALL-ID.md` bagian database.
5. Jalankan API: `npm run dev:api`
6. Di terminal lain: `npm run dev`
7. Buka `http://localhost:5173`.

Frontend menggunakan `VITE_API_BASE_URL` dan API lokal default `http://127.0.0.1:8787`.

## Security
- Buat `SESSION_SECRET` dan `BOOTSTRAP_SECRET` kuat secara acak, lalu simpan sebagai Worker Secrets.
- Jangan commit `.dev.vars`, `.env`, atau kredensial provider.
- Bootstrap hanya bisa dilakukan sekali saat tabel admin kosong.
- Untuk production, gunakan HTTPS dan sesuaikan `APP_ORIGIN`.
- Kredensial Digiflazz Buyer disimpan terenkripsi di D1; request provider dikirim melalui relay HTTPS khusus.

Baca `docs/INSTALL-ID.md`, `docs/API.md`, dan `docs/FEATURE-STATUS.md` sebelum deploy.


## Upgrade 2

Upgrade ini memakai Digiflazz Buyer API untuk transaksi prabayar/pascabayar, webhook/refund/komisi, sinkronisasi katalog, quote harga berprioritas, harga khusus pengguna, deposit proof R2, laporan CSV, promo, customer service, audit log, dan kontrol UI. Lihat `docs/FEATURE-STATUS.md` untuk batasan dan hasil pengujian aktual.

## Cashier postpaid (development branch)

Branch `feature/cashier-backend-foundation` contains a dedicated postpaid lifecycle and additive migration `database/migrations/0026_cashier_postpaid.sql` (not applied to production):
- `POST /api/cashier/postpaid/inquiries` calls Digiflazz `inq-pasca` and stores a server-side snapshot of customer identity, bill period, tariff, bill amount, admin fee, provider cost, total, and expiry.
- `POST /api/cashier/postpaid/inquiries/:id/pay` re-runs `inq-pasca` with the same inquiry reference immediately before payment reservation/debit. Every snapshot field must match; provider uncertainty or any change cancels the quote and blocks payment.
- Only after a matching verification does the endpoint reserve the cashier sale and send `pay-pasca`. Idempotency and the original inquiry reference are retained.
- `POST /api/cashier/postpaid/sales/:id/recheck` uses `status-pasca` with the same reference and never submits a second payment.

Unit tests for strict snapshot matching are added in `backend/src/cashier-postpaid.test.ts`. They have not yet been executed in this environment. Desktop device authentication, Windows UI wiring, staging integration, full typecheck, and final release build remain outstanding. Do not apply migration or deploy this branch without explicit approval.
