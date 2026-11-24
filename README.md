# NcPulsa Admin Panel

React + Vite, Hono Cloudflare Workers, D1, R2.

## Provider transaksi
Digiflazz Buyer API adalah satu-satunya provider transaksi. Otomax route dan panel tidak dipasang. Transaksi prabayar/pascabayar, katalog, saldo, status, dan webhook memakai backend Digiflazz melalui relay HTTPS PHP. Production gate tetap false sampai hosting, whitelist IP, webhook, dan pengujian staging diverifikasi.

## Menjalankan
1. Node.js 20+, npm 10+, Wrangler 4.
2. `npm install`
3. Pastikan D1 ID pada `backend/wrangler.toml` benar.
4. `npm run db:migrate:local`
5. `npm run dev:api` dan `npm run dev`.

## Keamanan dan konfigurasi
- Simpan `SESSION_SECRET`, `BOOTSTRAP_SECRET`, `NCPULSA_RELAY_SECRET`, `DIGIFLAZZ_WEBHOOK_SECRET` sebagai Worker secrets; jangan commit rahasia.
- Simpan Username Buyer dan API Key pada menu API Katalog; API Key dienkripsi di D1.
- Unggah `hosting/digiflazz-relay.php` ke hosting HTTPS, siapkan `relay-config.php` privat dengan `$NCPULSA_RELAY_SECRET` yang sama.
- Daftarkan IP outbound hosting pada whitelist Digiflazz.
- Atur `NCPULSA_RELAY_URL`, `DIGIFLAZZ_WEBHOOK_SECRET`, `DIGIFLAZZ_WEBHOOK_ID`.
- Daftarkan webhook `/api/provider/digiflazz/webhook`.
- Biarkan `DIGIFLAZZ_PRODUCTION_ENABLED=false` sampai semua tes staging lulus.

Baca `docs/INSTALL-ID.md`, `docs/API.md`, dan `docs/FEATURE-STATUS.md`.