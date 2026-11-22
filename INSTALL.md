# Instalasi

Panduan lengkap bahasa Indonesia ada di [`docs/INSTALL-ID.md`](docs/INSTALL-ID.md). Ikuti urutannya, khususnya membuat D1, mengisi database ID, migration, seed role, Worker Secrets, dan bootstrap Super Admin.

## Tambahan konfigurasi Digiflazz katalog

Katalog API Buyer menggunakan kredensial yang berbeda dari Otomax Buyer. Atur Worker Secrets berikut sesuai mode:

```bash
npx wrangler secret put DIGIFLAZZ_API_DEV_USERNAME --config backend/wrangler.toml
npx wrangler secret put DIGIFLAZZ_API_DEV_KEY --config backend/wrangler.toml
npx wrangler secret put DIGIFLAZZ_API_PROD_USERNAME --config backend/wrangler.toml
npx wrangler secret put DIGIFLAZZ_API_PROD_KEY --config backend/wrangler.toml
```

Atur juga secret Otomax `DIGIFLAZZ_DEV_ID`, `DIGIFLAZZ_DEV_PIN`, `DIGIFLAZZ_DEV_USER`, `DIGIFLAZZ_DEV_PASS` dan versi `PROD` setelah whitelist IP Development/Production selesai di Buyer Area. Jalankan migration terbaru sebelum memakai endpoint Upgrade 2:

```bash
npm run db:migrate:local
npm run db:migrate:remote
```

Sinkronisasi katalog manual tersedia pada menu Produk atau Pengaturan Provider. Mulai dari Development. Pastikan aturan margin default dibuat sebelum mengaktifkan produk untuk penjualan; tanpa aturan margin, produk otomatis mengikuti harga modal.
