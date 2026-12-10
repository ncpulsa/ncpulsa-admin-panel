# Backup, Restore, dan Troubleshooting

## Backup
`npx wrangler d1 export ncpulsa-db --remote --output=backup.sql`
Simpan file backup terenkripsi, batasi akses, dan backup object R2 secara terpisah.

## Restore
Buat database baru, import backup sesuai prosedur D1 terbaru, jalankan pemeriksaan foreign key dan rekonsiliasi wallet-ledger, lalu ubah binding Worker. Jangan restore langsung di database aktif tanpa maintenance window.

## Troubleshooting
- Pages tidak terbuka: periksa deployment Pages, build log, `frontend/dist`, dan custom domain/DNS.
- API tidak merespons: buka `/health`, cek Worker logs dan status deployment.
- D1 gagal: pastikan `database_id`, binding `DB`, database name, dan migration sudah benar.
- Migration gagal: cek urutan migration, nama tabel/kolom yang sudah ada, dan backup sebelum mengulang.
- Admin gagal login: pastikan seed role sudah dijalankan, bootstrap hanya sekali, status admin aktif, dan cookie Secure dipakai lewat HTTPS. Lokal HTTPS/cookie bisa berbeda.
- API 401: cek cookie, domain Pages/Worker, `APP_ORIGIN`, dan credentials include.
- CORS: set `APP_ORIGIN` persis sama dengan origin Pages termasuk protokol.
- Digiflazz gagal: periksa Username/API Key Buyer, URL relay HTTPS, shared secret, ekstensi PHP cURL, IP whitelist, dan log Worker.
- Produk tidak muncul: pastikan kredensial Buyer tersimpan, relay price-list dapat diakses, sinkronisasi katalog berhasil, dan SKU aktif.
- Saldo provider kosong: cek endpoint saldo Digiflazz melalui relay, kredensial, dan respons provider. Jangan membuat transaksi dummy untuk memperbarui saldo.
- Webhook tidak diterima: cek URL webhook Digiflazz, hook ID, secret HMAC-SHA1, handshake, dan log Worker.
- Transaksi pending: jangan polling lebih cepat dari 1 menit; gunakan `idtrx` yang sama dan jangan cek transaksi lebih dari 90 hari.
- Refund/deposit tidak masuk: periksa status transaksi/deposit, wallet ledger unik, wallet pengguna, dan log audit; jangan mengkredit saldo manual tanpa ledger.
- Payment gateway gagal: adapter belum disediakan; cek dokumen provider dan jangan menganggap redirect sukses sebagai pembayaran.
- Worker error: cek Workers → Logs, `wrangler tail`, secret bindings, dan kompatibilitas runtime.
