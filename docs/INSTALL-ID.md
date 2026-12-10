# Panduan instalasi NcPulsa (Cloudflare)

## A. Persiapan
1. Buat akun di https://dash.cloudflare.com/ dan verifikasi email.
2. Pasang Node.js 20 atau lebih baru dari https://nodejs.org/.
3. Buka terminal/PowerShell, lalu `npm install -g wrangler` dan `wrangler login`.
4. Domain sendiri opsional. Untuk awal gunakan subdomain `*.pages.dev` dan `*.workers.dev`.

## B. Frontend Pages
1. Dari folder project jalankan `npm install`.
2. Buat `frontend/.env` berisi `VITE_API_BASE_URL=https://ALAMAT-WORKER-ANDA.workers.dev` (lokal: `http://127.0.0.1:8787`).
3. Build dengan `npm run build -w frontend`.
4. Dashboard Cloudflare → **Workers & Pages** → **Create** → **Pages** → upload/deploy melalui Wrangler.
5. Deploy CLI: `npx wrangler pages project create ncpulsa-admin` (jika belum ada), lalu `npx wrangler pages deploy frontend/dist --project-name ncpulsa-admin`.
6. Atur custom domain di Pages → Custom domains jika domain tersedia.

## C. Backend Worker
1. Edit `backend/wrangler.toml`; ganti `REPLACE_WITH_D1_DATABASE_ID` setelah membuat D1.
2. Jalankan `npx wrangler secret put SESSION_SECRET --config backend/wrangler.toml`, masukkan string acak panjang (minimal 32 byte).
3. Jalankan `npx wrangler secret put BOOTSTRAP_SECRET --config backend/wrangler.toml`, masukkan secret bootstrap sementara yang kuat.
4. Isi `APP_ORIGIN` di `backend/wrangler.toml` dengan URL Pages sebenarnya.
5. Deploy: `npm run deploy:api`.
6. Tes `https://ALAMAT-WORKER.workers.dev/health`, hasil yang diharapkan `ok: true`.

## D. D1 Database
1. Buat database: `npx wrangler d1 create ncpulsa-db`.
2. Salin `database_id` dari output ke `backend/wrangler.toml`.
3. Jalankan migration: `npm run db:migrate:remote` (atau `npm run db:migrate:local` untuk lokal).
4. Seed role dan permission:
   `npx wrangler d1 execute ncpulsa-db --remote --file=database/seeds/0001_roles.sql`
   Untuk lokal ganti `--remote` menjadi `--local`.
5. Pastikan tabel `roles`, `admins`, `users`, `products`, `wallets`, dan `transactions` muncul di D1 → Console.
6. Buat Super Admin pertama hanya setelah migration + seed. Bootstrap dilakukan dengan POST `/api/auth/bootstrap`, header `X-Bootstrap-Secret`, body JSON:
   `{"username":"adminutama","email":"admin@domainanda.id","display_name":"Super Admin","password":"GANTI-DENGAN-PASSWORD-PANJANG"}`
   Contoh curl:
   `curl -X POST https://ALAMAT-WORKER.workers.dev/api/auth/bootstrap -H "Content-Type: application/json" -H "X-Bootstrap-Secret: SECRET_BOOTSTRAP" -d '{"username":"adminutama","display_name":"Super Admin","password":"PASSWORD-PANJANG-ANDA"}'`
7. Setelah berhasil, hapus secret bootstrap: `npx wrangler secret delete BOOTSTRAP_SECRET --config backend/wrangler.toml`.

## E. R2 File Storage
1. Dashboard Cloudflare → R2 Object Storage → Create bucket → `ncpulsa-files`.
2. Pastikan binding `FILES` pada `backend/wrangler.toml` sesuai nama bucket.
3. Upload bukti transfer harus memakai Worker, validasi MIME (JPEG/PNG/PDF), ukuran maksimum, nama object acak, dan akses privat. Jangan membuat bucket publik untuk bukti transfer.
4. Pada rilis ini binding R2 sudah disiapkan, tetapi endpoint upload/deposit dengan signed URL belum diaktifkan.

## F. Provider transaksi Digiflazz Buyer API (satu-satunya provider)

1. Upload `hosting/digiflazz-relay.php` ke hosting HTTPS, misalnya `https://ncpulsa.my.id/digiflazz-relay.php`.
2. Pastikan PHP 7.2+ dan ekstensi cURL aktif. Buat `relay-config.php` privat yang menetapkan `$NCPULSA_RELAY_SECRET` dengan string acak minimal 32 karakter.
3. Simpan shared secret yang sama sebagai Worker Secret `NCPULSA_RELAY_SECRET`; atur `NCPULSA_RELAY_URL` ke alamat relay HTTPS tersebut.
4. Daftarkan IP outbound hosting pada whitelist Digiflazz. Action `ip_check` pada relay dapat digunakan untuk membaca IP keluar.
5. Pada menu Pengaturan Provider → API Katalog Produk, simpan Username Buyer dan API Key Production. API Key disimpan terenkripsi dan dipakai bersama untuk katalog dan transaksi.
6. Atur `DIGIFLAZZ_WEBHOOK_SECRET` (minimal 32 karakter) dan `DIGIFLAZZ_WEBHOOK_ID` sesuai hook yang didaftarkan.
7. Daftarkan webhook `https://ALAMAT-WORKER.workers.dev/api/provider/digiflazz/webhook`; pastikan ping/handshake berhasil.
8. Sinkronkan katalog dan cek saldo. Lakukan tes hanya di staging/akun yang disetujui; jangan membuat transaksi uang sungguhan sebagai tes.
9. Biarkan `DIGIFLAZZ_PRODUCTION_ENABLED=false` sampai relay, whitelist, webhook, saldo, dan seluruh tes staging diverifikasi. Baru kemudian buka gate secara sengaja.

## G. Payment gateway
1. Pilih gateway berizin dan buat akun merchant.
2. Isi API key/secret hanya dengan `wrangler secret put PAYMENT_GATEWAY_API_KEY` dan `PAYMENT_GATEWAY_SECRET`.
3. Implementasi adapter gateway, validasi signature, create invoice, inquiry status, dan webhook belum tersedia di rilis ini. Jangan menerima screenshot redirect halaman sukses sebagai pembayaran.
4. Aktifkan production hanya setelah adapter diuji dengan sandbox resmi gateway.

## H. Penggunaan pertama
1. Buka URL Pages, login dengan Super Admin.
2. Periksa dashboard dan audit log.
3. Tambahkan kategori/produk setelah endpoint manajemen yang sesuai diselesaikan. Saat ini list dan pembuatan produk tersedia melalui API, UI tabel masih tahap monitoring.
4. Jangan jalankan transaksi uang sungguhan sebelum ledger, alur transaksi end-to-end, refund, callback, dan test integrasi diselesaikan.

## I. Pemeliharaan
- Backup D1: `npx wrangler d1 export ncpulsa-db --remote --output=backup.sql`.
- Simpan backup terenkripsi di lokasi terpisah; backup R2 secara terpisah.
- Restore dilakukan ke database baru terlebih dahulu, verifikasi constraint dan saldo ledger, baru alihkan Worker binding.
- Update: backup → review migration → `npm install` → test/build → apply migration → deploy Worker → deploy Pages.
- Periksa Worker → Logs dan D1 → Query/Console. Jangan menyalin kredensial atau payload sensitif ke tiket publik.
