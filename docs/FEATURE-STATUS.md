# Matriks status fitur — Digiflazz-only

## Provider
- Digiflazz Buyer API Production adalah satu-satunya provider transaksi yang didukung.
- Worker memakai relay PHP HTTPS khusus untuk transaksi, cek saldo, dan price-list; API key hanya berada di backend.
- UI Pengaturan Provider menampilkan status Digiflazz dan konfigurasi katalog. Route Otomax tidak dipasang.
- Transaksi member prabayar/pascabayar memakai service Digiflazz, referensi unik, settlement bersyarat, status history, dan refund satu kali.
- Webhook Digiflazz diverifikasi HMAC-SHA1.
- `DIGIFLAZZ_PRODUCTION_ENABLED` tetap false secara default.

## Syarat produksi
1. Upload `hosting/digiflazz-relay.php` ke hosting HTTPS.
2. PHP cURL aktif; TLS verification aktif; file `relay-config.php` privat dan shared secret minimal 32 karakter.
3. Simpan Username + API Key Buyer di menu API Katalog.
4. Atur `NCPULSA_RELAY_URL`, `NCPULSA_RELAY_SECRET`, `DIGIFLAZZ_WEBHOOK_SECRET`, `DIGIFLAZZ_WEBHOOK_ID`.
5. Daftarkan IP outbound hosting ke whitelist Digiflazz.
6. Daftarkan webhook dan pastikan handshake sukses.
7. Jalankan typecheck, Vitest, frontend build, SQL tests, dan pengujian relay staging.

## Batasan dan keselamatan
Payment gateway QRIS/VA belum terintegrasi. Status pending harus direkonsiliasi menggunakan ref yang sama sesuai interval resmi. Timeout/ambigu tetap pending; jangan refund berdasarkan dugaan. Audit RBAC sebelum memberi akses provider ke role non-Super Admin. Jangan membuka gate sebelum kredensial, saldo, relay, whitelist, webhook, dan alur refund diuji.

## Pengujian
Parser Digiflazz dan tes unit tersedia. Build/typecheck/runtime belum dapat dinyatakan lulus dari perubahan source saja. Tidak ada transaksi live yang dijalankan.