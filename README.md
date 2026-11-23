# NcPulsa Admin Panel

Admin console berbasis React + Vite (Cloudflare Pages), Hono (Cloudflare Workers), D1, R2, dan Cron Triggers.

> **Status rilis:** NcPulsa memakai Otomax Buyer Production sebagai satu-satunya jalur provider. Katalog produk dikelola di database lokal karena Otomax Buyer tidak menyediakan endpoint daftar harga; saldo terakhir dibaca dari respons transaksi/inquiry, bukan live balance. Jangan membuka transaksi produksi sebelum saldo, relay, callback, dan pengujian diverifikasi.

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
- Kredensial Otomax Production disimpan terenkripsi di D1; request provider dikirim melalui relay HTTPS.

Baca `docs/INSTALL-ID.md`, `docs/API.md`, dan `docs/OTOMAX.md` sebelum deploy.


## Upgrade 2

Upgrade ini memakai Otomax Buyer untuk transaksi prabayar/pascabayar, callback/refund/komisi, katalog lokal NcPulsa, quote harga berprioritas, harga khusus pengguna, deposit proof R2, laporan CSV, promo, customer service, audit log, dan kontrol UI. Lihat `docs/FEATURE-STATUS.md` untuk batasan dan hasil pengujian aktual.
