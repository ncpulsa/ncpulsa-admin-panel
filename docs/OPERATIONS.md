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
- Otomax gagal: pastikan ID, User, Production PIN/Password, `NCPULSA_RELAY_URL`, `NCPULSA_RELAY_SECRET`, IP Production, dan pengunci relay sesuai.
- Produk tidak muncul: katalog bersumber dari database NcPulsa, bukan endpoint price-list Otomax. Pastikan produk diimpor/dimasukkan dengan `provider_sku` yang tepat dan status aktif.
- Saldo provider kosong/tidak terbaru: saldo hanya dapat dibaca dari field saldo pada respons transaksi/inquiry Otomax; bukan cek saldo live. Jangan membuat transaksi dummy untuk memperbarui saldo.
- Callback tidak diterima: cek callback URL, protokol GET, parameter documented, allowlist IP, log Worker, dan pencocokan `clientid` pending.
- Transaksi pending: jangan polling lebih cepat dari 1 menit; gunakan `idtrx` yang sama dan jangan cek transaksi lebih dari 90 hari.
- Refund/deposit tidak masuk: periksa status transaksi/deposit, wallet ledger unik, wallet pengguna, dan log audit; jangan mengkredit saldo manual tanpa ledger.
- Payment gateway gagal: adapter belum disediakan; cek dokumen provider dan jangan menganggap redirect sukses sebagai pembayaran.
- Worker error: cek Workers → Logs, `wrangler tail`, secret bindings, dan kompatibilitas runtime.
