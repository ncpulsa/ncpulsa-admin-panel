# NcPulsa — Checklist Kepatuhan Google Play

Tanggal penyusunan: 19 Desember 2026  
Status: DRAF INTERNAL — belum menjadi bukti persetujuan Google Play.

## Dokumen publik yang disiapkan
- [x] Kebijakan Privasi: `/privacy-policy.html`
- [x] Penghapusan Akun: `/delete-account.html` (alur yang sudah ada; wajib uji end-to-end)
- [x] Syarat dan Ketentuan: `/terms-and-conditions.html`
- [x] Pembatalan dan Pengembalian Dana: `/refund-policy.html`
- [x] Informasi fitur saldo, deposit, dan komisi: `/financial-features-disclosure.html`

## Data yang wajib dipastikan oleh pemilik sebelum publikasi
- [x] Nama badan usaha/pengelola yang diberikan pemilik: PT.NCPULSA DIGITAL.
- [x] Alamat operasional/konter/kantor dan tempat pengelolaan layanan diberikan pemilik: GLP Sulu Timur, Jalan Rel Kereta Api, Dusun Bahrul Ulum, Kecamatan Dewantara, Kabupaten Aceh Utara, Aceh, Indonesia.
- [x] Bentuk usaha yang diberikan pemilik: PT.NCPULSA DIGITAL.
- [x] NIB yang diberikan pemilik: 2703230001814 (belum diverifikasi secara independen terhadap dokumen OSS/NIB).
- [ ] Konfirmasi alamat terdaftar dan alamat korespondensi resmi PT.NCPULSA DIGITAL; alamat operasional yang tercantum tidak otomatis menjadi alamat terdaftar.
- [ ] Cocokkan nama badan usaha, NIB, status aktif, bidang usaha, dan alamat terdaftar dengan dokumen OSS/NIB sebelum pengajuan resmi. Jangan menyebut alamat operasional sebagai alamat terdaftar atau alamat server hosting tanpa bukti.
- [x] Kontak privasi/pengaduan publik diberikan pemilik: nurizmacell@gmail.com (pastikan inbox aktif dan dipantau).
- [ ] Retensi aktual per kategori data: akun, dokumen KTP/selfie, bukti transfer, tiket bantuan, log teknis, dan catatan transaksi. Cocokkan dengan konfigurasi penyimpanan dan kewajiban hukum.
- [ ] Nama seluruh prosesor/pemasok aktual, lokasi pemrosesan, dan kategori data yang mereka terima. Hapus penyedia yang tidak digunakan dan tambahkan yang belum tercantum.
- [ ] SLA penanganan pengaduan dan refund yang benar-benar dapat dipenuhi.
- [ ] Prosedur final untuk saldo tersisa, komisi, deposit tertunda, dan penghapusan dokumen saat akun dihapus.

## Google Play Console — deklarasi terpisah dari dokumen website
- [ ] Data Safety: deklarasikan seluruh data yang benar-benar dikumpulkan/dibagikan, tujuan, enkripsi saat transit, penghapusan, dan penyedia pihak ketiga. Cocokkan dengan SDK, API, Worker, dan alur KTP.
- [ ] Account deletion: isi URL penghapusan akun dan verifikasi permintaan dari aplikasi serta website; uji OTP, status antrean admin, penghapusan file Drive, anonimisasi, serta pengecualian retensi ledger.
- [ ] App access: sediakan kredensial akun demo permanen, instruksi akses reviewer, dan pastikan semua fitur yang dinyatakan tersedia dapat ditinjau. Akun demo harus read-only dan tidak boleh memalsukan transaksi.
- [ ] Financial features declaration: laporkan secara akurat saldo internal, deposit via transfer bank, pembayaran tagihan/produk, komisi/referral, serta fungsi penarikan/penukaran jika tersedia.
- [ ] Content rating, target audience, ads declaration, store listing, screenshot, dan deklarasi permissions.
- [ ] Target API dan persyaratan testing akun developer sesuai status akun Play Console.

## Keputusan kebijakan pembayaran — BLOKIR SEBELUM PENGAJUAN
- [ ] Tinjau setiap kategori produk dan alur pembayaran terhadap Google Play Payments policy. Pulsa/paket telekomunikasi dapat diperlakukan berbeda dari item digital seperti diamond/game currency, voucher digital, atau konten digital.
- [x] Pemilik memilih memakai fitur aktif/nonaktif kategori yang sudah tersedia di panel. Tidak ada perubahan fitur, slug, ikon, urutan, database, atau API kategori yang diperlukan untuk keputusan ini.
- [ ] Sebelum rilis ke jalur Google Play, Super Admin menonaktifkan kategori diamond/game/voucher yang belum memenuhi persyaratan pembayaran. Produk dan kategori tetap tersimpan di database/panel; tidak dihapus.
- [ ] Kategori yang dinonaktifkan harus tidak tampil dan transaksi harus ditolak oleh API. Verifikasi perilaku aktual sebelum rilis.
- [ ] Jangan mengaktifkan kembali kategori digital tersebut pada versi/jalur Google Play sampai metode pembayaran memenuhi kebijakan Google Play atau program alternatif yang memenuhi syarat telah diikuti.
- [ ] Transfer bank untuk mengisi saldo tidak otomatis mengecualikan pembelian barang digital dari kewajiban Play Billing. Tinjau model pembayaran dan persyaratan program alternatif sebelum memilih model.

## Uji sebelum rilis
- [ ] Buka seluruh URL publik melalui browser tanpa login dan pastikan HTTPS, respons sukses, tampilan mobile, serta tautan silang berfungsi.
- [ ] Jalankan penghapusan akun end-to-end dengan akun uji dan pastikan saldo/komisi/transaksi tertunda ditangani sesuai kebijakan.
- [ ] Cocokkan dokumen dengan perilaku aplikasi, backend, panel admin, pemasok, dan Data Safety.
- [ ] Pastikan semua pemeriksaan CI lulus dan lakukan pengujian manual pada perangkat.
- [ ] Jangan deploy produksi atau membuat AAB hanya karena dokumen sudah ditulis. AAB tetap hanya dibuat setelah pemilik menyatakan APK final.

## Catatan
Dokumen kebijakan yang ditulis tidak otomatis membuktikan kepatuhan hukum, izin usaha, kelayakan pembayaran, atau persetujuan Google Play. Isi harus diperiksa oleh pengelola dan, untuk model saldo/pembayaran, penasihat hukum/kepatuhan yang memahami aturan Indonesia serta kebijakan Google Play terbaru.


## Skenario uji manual wajib — sebelum status final

### Akun demo
1. Super Admin membuka menu **Akun Demo Play Store** dan memeriksa bahwa akun berstatus demo, saldo Rp0, serta tidak memiliki riwayat transaksi/aktivitas keuangan.
2. Jika akun belum ada, buat dengan username `demo`, email `demo@demo.com`, nomor `08123456789`, dan kata sandi khusus yang kuat. Jangan menaruh kata sandi di dokumen publik atau catatan PR.
3. Login dari APK pada perangkat uji; pastikan katalog dan halaman yang memang untuk dilihat dapat dibuka.
4. Coba tindakan yang mengubah data/transaksi: pembelian, deposit, inquiry/pembayaran pascabayar, inquiry PLN, penarikan/penukaran referral, pengaturan PIN/harga, push token, dan membuat/membalas tiket bantuan. API harus menolak tindakan terlarang untuk akun demo (umumnya HTTP 403); tidak boleh ada saldo, ledger, atau transaksi yang berubah.
5. Logout, lalu pastikan login akun demo tetap dapat dilakukan dan tidak ada data finansial contoh/fiktif.

### Penghapusan akun — hanya akun uji milik pengelola
1. Gunakan akun uji khusus yang tidak memiliki saldo, komisi, transaksi berjalan, deposit, atau pembayaran tertunda. Jangan gunakan akun owner/member aktif.
2. Buka `/delete-account.html` tanpa login; kirim OTP ke email akun uji dan pastikan email diterima, OTP kedaluwarsa dalam 10 menit, dan OTP hanya dapat dipakai sekali.
3. Kirim permintaan; pastikan status masuk antrean admin dan pengguna menerima konfirmasi.
4. Sebagai Super Admin, coba setujui permintaan dengan saldo/komisi/aktivitas tertunda yang masih ada pada akun uji terpisah; API harus menolak dan menyebutkan penghalangnya. Jangan mengosongkan atau mengubah saldo akun nyata untuk menguji ini.
5. Untuk akun uji tanpa penghalang, setujui lalu selesaikan penghapusan. Pastikan akses akun dinonaktifkan, dokumen KTP/selfie Google Drive terhapus, data profil dianonimkan, dan catatan transaksi/ledger yang wajib dipertahankan tidak terhapus.
6. Uji kegagalan pengiriman email dan kegagalan penghapusan file Drive secara terkendali bila tersedia lingkungan uji; pastikan sistem tidak menandai penghapusan selesai jika pembersihan dokumen gagal.

**Bukti uji:** catat tanggal, versi APK/panel/API, hasil HTTP, dan tangkapan layar yang tidak menampilkan OTP, kata sandi, NIK, atau dokumen identitas. Pengujian penghapusan akun bersifat destruktif; lakukan hanya pada akun uji yang memang boleh dihapus.

## Temuan audit lampiran Customer Service — BELUM DITUTUP
- [x] Skema awal D1 menyediakan kolom `support_messages.attachment_key`.
- [x] Endpoint chat member dan balasan admin yang diperiksa hanya menerima teks JSON; tidak ditemukan endpoint unggah lampiran pada alur chat saat ini.
- [x] Penghapusan akun menghapus baris `support_messages` dan `support_tickets`, tetapi belum membaca atau menghapus objek berdasarkan `attachment_key`.
- [x] Pembersihan riwayat Customer Service terjadwal menghapus pesan/tiket berumur lebih dari 30 hari dari D1 tanpa penghapusan objek penyimpanan.
- [ ] Sebelum menyatakan penghapusan data lengkap, telusuri apakah ada data historis/nonaktif yang pernah mengisi `attachment_key` dan identifikasi bucket serta pola key yang sah.
- [ ] Jika objek lampiran memang pernah disimpan, buat pembersihan terkontrol: kumpulkan key yang terverifikasi hanya milik tiket terkait, hapus objek penyimpanan terlebih dahulu, lalu hapus baris D1 setelah penghapusan berhasil. Kegagalan penyimpanan harus menghentikan penyelesaian penghapusan akun dan dicatat untuk retry.
- [ ] Untuk cron retensi 30 hari, pastikan penghapusan objek lampiran berhasil sebelum baris pesan/tiket dihapus; gunakan batch terbatas dan aman untuk retry.
- [ ] Uji dengan objek dummy di lingkungan uji: objek terhapus, pesan/tiket terhapus, kegagalan R2 tidak menyebabkan data D1 hilang, dan tidak ada objek milik akun lain yang tersentuh.
- [ ] Jangan menganggap kolom kosong atau endpoint chat teks membuktikan tidak ada lampiran historis. Verifikasi data aktual melalui query read-only sebelum mengubah atau menghapus objek.
- [ ] Sampai seluruh verifikasi selesai, status penghapusan lampiran Customer Service tetap BELUM TERVERIFIKASI dan tidak boleh diklaim sudah lengkap.

### Langkah verifikasi read-only — D1 dan binding R2
Jalankan hanya query SELECT berikut pada database produksi yang benar (ncpulsa-db). Query ini tidak mengubah data.

```sql
SELECT
  COUNT(*) AS total_support_messages,
  SUM(CASE
    WHEN attachment_key IS NOT NULL AND TRIM(attachment_key) <> '' THEN 1
    ELSE 0
  END) AS messages_with_attachment_key
FROM support_messages;

SELECT id, ticket_id, attachment_key, created_at
FROM support_messages
WHERE attachment_key IS NOT NULL
  AND TRIM(attachment_key) <> ''
ORDER BY created_at DESC
LIMIT 100;
```

Jangan menyalin atau mempublikasikan nilai key jika mengandung informasi internal. Catat jumlah baris dan pola prefix saja; verifikasi setiap key terhadap bucket secara privat sebelum tindakan apa pun. Bila hasil pertama menunjukkan nol, tetap periksa apakah ada tabel lain atau sumber historis yang pernah menyimpan lampiran.

**Temuan konfigurasi kode:** tipe Worker mendeklarasikan FILES?: R2Bucket secara opsional, tetapi backend/wrangler.toml yang diperiksa tidak mendeklarasikan blok [[r2_buckets]]. Ini belum membuktikan binding tidak dipasang lewat Dashboard; periksa Settings > Bindings pada Worker produksi. Jangan menambah binding atau mengubah bucket sebelum nama bucket dan lingkungan dipastikan.

**Batas audit:** koneksi GitHub dapat memeriksa source code, tetapi bukan isi database D1 atau daftar objek bucket R2 produksi. Karena itu, hasil query dan pemeriksaan binding harus dicatat sebelum status temuan diubah. Jangan jalankan DELETE, bulk delete, atau perubahan cron sebagai bagian dari pemeriksaan read-only ini.


## Hasil pemeriksaan produksi — 19 Desember 2026

### Lampiran Customer Service dan R2
- [x] Query read-only pada D1 produksi `ncpulsa-db`: 114 baris `support_messages`, 0 baris dengan `attachment_key` tidak kosong.
- [x] Pemeriksaan Worker produksi `ncpulsa-api` > Settings > Bindings oleh pemilik: hanya binding D1 `DB`; tidak ada binding R2.
- [x] Pemeriksaan halaman Cloudflare R2 Object Storage oleh pemilik: R2 belum diaktifkan pada akun.
- [x] Kesimpulan terbatas: konfigurasi produksi yang diperiksa saat ini tidak memakai R2 untuk lampiran CS dan tidak ada referensi lampiran pada baris `support_messages` saat pemeriksaan. Tidak perlu menambahkan penghapusan objek R2 untuk data yang tidak ada.
- [ ] Jangan mengubah alur dokumen KTP/selfie Google Drive; itu jalur penyimpanan identitas yang berbeda dan masih memiliki 3 record verifikasi dengan key KTP, 3 key selfie, dan 3 NIK terenkripsi saat pemeriksaan.

### Penghapusan akun dan retensi log
- [x] Struktur `account_deletion_requests` memiliki kolom `reason` dan `admin_note`; saat pemeriksaan tabel berisi 0 permintaan.
- [x] Perbaikan pada branch ini: ketika status permintaan berubah menjadi `completed`, `reason` dan `admin_note` diatur menjadi NULL. Status serta waktu permintaan/review/penyelesaian tetap dipertahankan.
- [x] Audit log keputusan hanya mencatat apakah catatan diberikan (`note_provided`), bukan menyalin isi catatan admin.
- [x] Tidak ada perubahan pada wallet, wallet ledger, komisi, transaksi, deposit, atau riwayat keuangan.
- [ ] Uji end-to-end penghapusan akun pada akun uji setelah perubahan melewati CI dan ditinjau; jangan menguji pada akun owner/member aktif.
- [x] Snapshot awal `login_attempts`: 27 baris, terdiri dari 9 lebih tua dari 2 hari dan 18 dalam 2 hari terakhir.
- [x] Setelah jadwal cleanup harian pukul 10.00 WIB berjalan pada 19 Desember 2026, pemilik mengulang query read-only: 13 baris tersisa dan 0 baris lebih tua dari 2 hari.
- [x] Kesimpulan: cleanup otomatis `login_attempts` terverifikasi bekerja; tidak diperlukan penghapusan manual atau perubahan jadwal Cron.
- [x] Pemeriksaan read-only setelah cleanup: `support_messages` yang lebih tua dari 30 hari = 0; `support_tickets` yang tidak diperbarui lebih dari 30 hari = 0. Tidak ada baris lama yang perlu dibersihkan saat pemeriksaan ini.
- [x] Pemeriksaan agregat verifikasi identitas: 3 record terhubung ke akun berstatus `active`; ketiganya memiliki key KTP dan selfie. Tidak ada ID akun, NIK, nama, atau key yang dimasukkan ke catatan ini.
- [ ] Jangan hapus 3 record atau file Google Drive tersebut; semuanya saat ini terkait akun aktif. Penghapusan hanya diuji nanti menggunakan akun uji khusus yang memang boleh dihapus.


### Audit lanjutan alur penghapusan akun — 19 Desember 2026
- [x] Kode verifikasi email: hash OTP disimpan, masa berlaku 10 menit, percobaan dibatasi maksimal 5, dan kode yang dipakai ditandai terpakai.
- [x] Keputusan admin dan penyelesaian penghapusan dibatasi untuk role Super Admin.
- [x] Penghapusan file Drive dilakukan sebelum anonimisasi profil; kegagalan Drive menghentikan proses dan mengembalikan 503.
- [x] Penghapusan file Drive menerima respons 404 sebagai kondisi file sudah tidak ada; ini memungkinkan retry setelah sebagian file berhasil dihapus pada percobaan sebelumnya.
- [x] Operasi pembersihan profil dilakukan dalam batch D1; tabel wallet, wallet ledger, commissions, commission_withdrawals, transactions, dan deposits tidak dihapus oleh batch tersebut.
- [x] Pemeriksaan produksi read-only: `commission_withdrawals` memiliki kolom `status` (default `pending`) dan jumlah baris saat pemeriksaan = 0; `GROUP BY status` juga tidak menghasilkan baris. Tidak ada pengajuan penarikan yang sedang berjalan pada saat pemeriksaan.
- [x] Perbaikan pada branch ini: `deletionBlockers()` kini menahan penghapusan jika akun memiliki baris `commission_withdrawals` dengan status selain `paid`, `rejected`, atau `cancelled`. Status yang belum dikenal juga ditahan (fail-closed), sehingga tidak terlewat sebagai penarikan yang belum selesai.
- [x] Pemeriksaan tetap read-only dan hanya menambah query COUNT; tidak ada perubahan skema, migrasi, atau perubahan data produksi.
- [ ] Jangan menguji penghapusan atau mengubah status penarikan pada tiga akun aktif. Uji blocker dengan akun uji di lingkungan terpisah sebelum deploy.
- [ ] Uji konkurensi dan retry penghapusan hanya di lingkungan uji: dua permintaan complete bersamaan, kegagalan setelah file pertama terhapus, serta pemulihan setelah error Drive/D1. Belum ada uji tersebut yang dijalankan pada produksi.
