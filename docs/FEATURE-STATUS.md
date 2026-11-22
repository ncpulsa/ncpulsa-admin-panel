# Matriks status fitur — Upgrade 2

## Implementasi yang ditambahkan
- API Buyer Price List Digiflazz resmi (prepaid/pasca), tanda tangan MD5 sesuai dokumentasi, kredensial katalog Development/Production terpisah dari Otomax.
- Sinkronisasi produk/kategori: insert dan update, harga modal, provider active flag, stok, deskripsi, log sync; harga jual manual dipertahankan.
- Mesin quote harga dengan urutan user override, level, product, category, brand, default; endpoint pengaturan harga khusus user dan histori harga.
- Alur transaksi admin: idempotency key, harga dari DB, debit wallet bersyarat, wallet ledger, transaksi pending, request provider, response log, interpretasi response sukses/gagal yang eksplisit.
- Callback Otomax GET: allowlist IP, dedupe, pencocokan clientid, status history, refund gagal satu kali, komisi upline satu kali setelah sukses.
- Deposit manual: pengajuan admin-side, kode referensi, upload bukti R2 dengan limit 5 MB dan MIME allowlist, persetujuan/penolakan dari UI.
- Mutasi wallet, riwayat ledger, pengajuan penarikan komisi, validasi promo, laporan agregat, ekspor CSV, balasan tiket CS, audit log.
- UI halaman Harga, Pengaturan Provider, pilihan Development/Production untuk sinkronisasi, aksi setujui/tolak deposit, dan ekspor CSV.
- Migration 0002 untuk idempotency, status history, price history, promo redemption, withdrawal, data stok provider.

## Belum tersedia / belum aman untuk produksi
- Portal pelanggan dengan autentikasi pelanggan, registrasi dan alur deposit/transaksi dari sisi pengguna. Endpoint operasional yang ada masih berada di belakang sesi admin.
- Payment gateway QRIS/VA belum diintegrasikan karena belum ada provider dan kredensial yang ditentukan.
- Sinkronisasi otomatis terjadwal belum diaktifkan; Cron saat ini hanya housekeeping. Sinkronisasi katalog manual telah tersedia.
- Pengecekan status pending otomatis terjadwal belum diaktifkan. Jangan polling kurang dari 1 menit atau transaksi lebih dari 90 hari.
- Pengaturan RBAC belum ditegakkan secara menyeluruh pada setiap endpoint; gunakan akses Super Admin saja sampai permission audit selesai.
- CRUD pengguna/agen/reseller, pengelolaan level dan aturan harga lengkap melalui UI masih belum lengkap.
- R2 bukti deposit sudah dapat disimpan, tetapi endpoint penyajian/download privat dan kebijakan retensi belum selesai.
- Callback GET Otomax tidak mencantumkan HMAC/signature pada dokumentasi yang diperiksa; keamanan bergantung pada allowlist IP yang dikonfirmasi, pencocokan transaksi dan deduplikasi. Lakukan uji callback nyata.
- Penarikan komisi masih workflow approval dasar; belum ada payout otomatis.

## Pengujian yang dilakukan pada lingkungan ini
- Migration SQL 0001 dan 0002 dijalankan pada SQLite in-memory: 35 tabel, berhasil.
- TypeScript/TSX transpile syntax check untuk backend, types, dan frontend: berhasil.
- Implementasi MD5 diuji dengan test vector `abc`: hasil cocok `900150983cd24fb0d6963f7d28e17f72`.
- `npm install` berulang kali timeout; karena dependency tidak terpasang, build Vite, typecheck lengkap dan Vitest tidak dapat dijalankan.
- Belum ada kredensial Digiflazz/payment gateway; koneksi provider nyata belum diuji.

## Catatan keselamatan
Jangan menerima pembayaran atau memproses saldo pelanggan produksi sampai dependency build, integration tests, callback allowlist, D1 concurrency/race tests, customer auth, RBAC dan rekonsiliasi transaksi lulus pengujian staging. Transaksi yang request provider-nya mengalami timeout harus direkonsiliasi sebelum refund; jangan otomatis mengembalikan saldo jika status provider belum diketahui.
