## v1.3.10 — Isolasi Toggle Koneksi OtomaX

- Memisahkan state visual tombol Aktifkan koneksi OtomaX ke komponen kecil agar perubahan switch tidak memicu render ulang seluruh workspace OtomaX.
- Mengganti input checkbox tersembunyi dengan tombol switch native ber-`role="switch"` dan `aria-checked`, sehingga interaksi visual tidak bergantung pada input yang diposisikan absolut.
- Nilai switch tetap disimpan sebagai draft lokal dan baru dikirim saat tombol Simpan Pengaturan Otomax ditekan.
- Pengaturan provider, kredensial, endpoint, database, produk, dan alur transaksi tidak diubah.
- Pengujian: menunggu hasil CI build, validasi, audit, dan pemeriksaan regresi.
- Tanggal: 2027-01-02.

## [1.3.9] — Proteksi Layar Kosong Admin Panel & Isolasi Navigasi OtomaX
- **Tanggal:** 2027-01-02 (Asia/Jakarta)
- **Perbaikan:** Menambahkan Error Boundary pada root aplikasi agar error render yang lolos dari panel lokal ditampilkan sebagai pesan diagnostik dan tombol muat ulang, bukan layar putih seluruh aplikasi.
- **Perbaikan:** Navigasi Setting OtomaX dan Cek Saldo OtomaX dikecualikan dari pemuatan data Dashboard yang tidak relevan.
- **Fitur lama dipertahankan:** Seluruh halaman Admin, autentikasi, menu, API, fitur Digiflazz, deposit, produk, transaksi, live chat, pengaturan provider, serta seluruh halaman dan fungsi OtomaX tetap dipertahankan.
- **Pengujian:** Menunggu build/typecheck, version guard, security audit, dan pemeriksaan regresi CI. Uji switch pada perangkat pengguna belum dilakukan.
- **Commit / PR:** Branch `fix/otomax-root-blank-screen-v1.3.9`; PR setelah CI.
- **Sinkronisasi:** Dikembangkan di `ncpulsa`; sinkronisasi ke `Ro0TN3T/main` setelah CI dan merge.
- **Deploy:** Belum. Tidak mengubah Worker, D1, secrets, relay, kredensial provider, maupun transaksi.
- **Risiko/rollback:** Perubahan frontend; rollback dengan mengembalikan `main.tsx`, `App.tsx`, `package.json`, dan changelog.

## [1.3.8] — Stabilitas Toggle & Pemuatan Koneksi OtomaX
- **Tanggal:** 2027-01-02 (Asia/Jakarta)
- **Diperbaiki:** Pemuatan pengaturan koneksi dipisahkan dari endpoint pendukung; kegagalan katalog, pemetaan, status, atau log tidak lagi menggagalkan seluruh halaman koneksi.
- **Diperbaiki:** Pilihan switch yang sudah diubah admin dilindungi dari respons pemuatan lama yang datang terlambat dan menimpa state lokal.
- **Perubahan:** Data status dan daftar pendukung divalidasi sebelum dimasukkan ke state; kegagalan parsial ditampilkan sebagai peringatan yang dapat dipulihkan melalui Muat Ulang.
- **Fitur lama dipertahankan:** Alamat IP Center, metode autentikasi, kredensial tersimpan, interval polling, simpan pengaturan, produk, pemetaan SKU, pola respons, saldo, log, dan tes transaksi tidak dihapus atau diganti.
- **Pengujian:** Menunggu build/typecheck, version guard, security audit, dan pemeriksaan regresi CI; uji perangkat nyata belum dilakukan.
- **PR/commit:** Branch `fix/otomax-toggle-stability-v1.3.8`; PR dibuat setelah perubahan diverifikasi.
- **Sinkronisasi:** Dikembangkan di `ncpulsa`; sinkronisasi ke `Ro0TN3T/main` setelah CI dan merge.
- **Deploy:** Belum; tidak mengubah Worker, D1, secrets, relay, kredensial, atau transaksi.
- **Risiko/rollback:** Frontend saja; rollback dengan mengembalikan `OtomaxPanel.tsx`, versi paket, dan changelog.
 
## [1.3.7] — Perlindungan Render Halaman Koneksi OtomaX
- **Tanggal:** 2027-01-02 (Asia/Jakarta)
- **Diperbaiki:** Pembaruan state sakelar koneksi memakai updater fungsional dan nilai status dari API dinormalisasi menjadi boolean.
- **Perlindungan:** Error render pada komponen OtomaX ditangkap secara lokal agar tidak membuat seluruh Admin Panel menjadi layar putih; halaman menampilkan detail error dan tombol coba ulang.
- **Fitur lama dipertahankan:** Pengaturan koneksi, penyimpanan konfigurasi, kredensial tersimpan, pola respons, pemetaan produk, cek saldo, log, dan tes transaksi tetap menggunakan alur yang ada.
- **Pengujian:** Menunggu build/typecheck, version guard, security audit, dan pemeriksaan regresi CI. Uji perangkat nyata belum dilakukan.
- **Commit / PR:** Branch `fix/otomax-switch-blank-screen-v1.3.7`; PR dicatat setelah dibuat.
- **Sinkronisasi:** Dikembangkan di `ncpulsa`; sinkronisasi ke `Ro0TN3T/main` menunggu CI dan merge.
- **Deploy:** Belum. Tidak ada perubahan Worker, D1, secrets, relay, kredensial, atau transaksi.
- **Risiko/rollback:** Perubahan frontend saja; rollback dengan mengembalikan OtomaxPanel.tsx, package.json, dan changelog ke versi sebelumnya.

## [1.3.6] — Penyempurnaan Popup Pola Respon & Koneksi OtomaX
- **Tanggal:** 2027-01-02 (Asia/Jakarta)
- **Fitur baru:** Form **Tambah Pola Respon** dibuka dalam popup terpisah; tersedia **Preview / Review Respon** dalam dialog yang menampilkan validasi regex, template JSON, dan hasil capture jika contoh cocok.
- **Perbaikan UI:** Kolom Putih (contoh respons) dan Kolom Hitam (regex) ditata berdampingan di layar lebar dan bertumpuk di ponsel. Pengaturan Lanjutan tetap ringkas dan dapat dibuka saat diperlukan.
- **Pengaturan koneksi:** Kontrol **Aktifkan koneksi OtomaX** diperbarui menjadi switch dengan indikator Aktif/Nonaktif dan keterangan bahwa perubahan berlaku setelah pengaturan disimpan. Logika penyimpanan dan status koneksi tidak diubah.
- **Fitur lama dipertahankan:** Pola respons yang sudah ada, status, kata kunci, named capture, Review Respon, prioritas, parameter balasan, penghapusan pola, serta seluruh halaman koneksi/produk/saldo/tes transaksi tetap dipertahankan.
- **Pengujian:** Pemeriksaan kode dan diff; build/typecheck, security audit, serta version guard menunggu CI PR. Uji visual browser/perangkat belum dilakukan.
- **Commit / PR:** Branch `feat/otomax-pattern-modal-settings-ui-v1.3.6`; commit dan PR dicatat setelah dibuat.
- **Sinkronisasi:** Dikembangkan di `ncpulsa`; sinkronisasi ke `Ro0TN3T/main` menunggu CI dan merge.
- **Deploy:** Belum. Tidak ada perubahan Worker, D1, secrets, relay, atau transaksi.
- **Rollback:** Kembalikan `OtomaxPanel.tsx`, CSS, versi paket, dan changelog ke versi sebelumnya.

## [1.3.5] — Tombol Tutup Pesan Customer Service
- **Tanggal:** 2027-01-02 (Asia/Jakarta)
- **Fitur baru:** Tombol **Tutup Pesan** muncul setelah percakapan berstatus `resolved` dan menggunakan endpoint Worker `POST /api/support/tickets/:id/close`.
- **Perbaikan:** Status `closed` kini ditampilkan sebagai **Ditutup**. Tombol **Hapus Permanen** hanya ditampilkan untuk Super Admin ketika tiket sudah `closed`.
- **Perubahan:** Penambahan dialog konfirmasi penutupan; penutupan hanya mengubah status tiket dan mempertahankan seluruh pesan. Versi Admin Panel dinaikkan dari 1.3.4 menjadi 1.3.5.
- **Fitur lama dipertahankan:** Daftar/cari/filter tiket, balas chat, polling pesan, penyelesaian tiket, dan penghapusan permanen yang sudah ada tetap dipertahankan.
- **Pengujian:** Pemeriksaan kode memastikan endpoint close yang sudah ada digunakan; build/typecheck dan seluruh CI masih menunggu hasil PR. Uji visual browser/perangkat belum dilakukan.
- **Commit / PR:** Branch `feat/customer-service-close-button-v1.3.5`; commit dan PR akan dicatat setelah dibuat.
- **Sinkronisasi:** Perubahan dikembangkan pada `ncpulsa`; sinkronisasi ke `Ro0TN3T/main` menunggu CI dan merge.
- **Deploy:** Belum; tidak ada perubahan Worker produksi, D1, secrets, atau data chat.
- **Risiko / rollback:** Perubahan UI dan versi frontend saja; rollback dengan mengembalikan file CustomerServicePanel dan versi paket ke rilis sebelumnya.

## [1.2.99] — Penyempurnaan Tampilan Profesional Otomax
- **Tanggal:** 2027-01-01 (Asia/Jakarta)
- **Fitur baru:** Tidak ada perubahan fitur atau alur transaksi.
- **Diperbaiki:** Hierarki judul, jarak antarbagian, keterbacaan tabel, tampilan formulir, area hasil, dan perilaku layout pada layar ponsel.
- **Diubah:** Styling Otomax diberi ruang lingkup khusus agar tidak mengubah tampilan halaman admin lain; tabel tetap dapat digeser horizontal pada layar kecil.
- **Fitur lama diverifikasi:** Perubahan hanya pada class wrapper dan CSS presentasi. Koneksi, pemetaan produk, pola respons, cek saldo, serta form tes transaksi tetap dipertahankan pada source; pengujian runtime belum dilakukan.
- **Pengujian CI sumber Ro0TN3T:** Frontend and Workspace Build Check LULUS (run #262); Admin Panel Version Guard LULUS (run #339); Deposit feature validation LULUS (run #847); Dependency Security Audit GAGAL (run #1357) dengan 3 temuan high. **Validasi akun ncpulsa:** baseline v1.2.93 sudah lulus audit dengan 0 kerentanan; audit/build untuk port v1.2.99 menunggu hasil CI PR #215. Uji browser manual tetap BELUM dilakukan.
- **PR/commit:** PR #345; perubahan v1.2.99 ditambahkan pada branch `feature/otomax-menu-cleanup-1.2.94`.
- **Sinkronisasi:** Belum disinkronkan ke ncpulsa; branch ini berada di Ro0TN3T.
- **Deploy:** Belum; menunggu review, pengujian, dan merge.
- **Risiko/rollback:** Perubahan CSS presentasi dan class wrapper; rollback dengan mengembalikan commit perubahan v1.2.99.

# Changelog NcPulsa Admin Panel

## [1.2.98] — Panduan Lengkap Pola Respons Otomax
- **Tanggal:** 2027-01-01 (Asia/Jakarta)
- **Dokumentasi:** Menjelaskan seluruh named capture, simbol regex utama, wildcard versus titik literal, digit, character class, pengulangan, slash, serta penanda awal/akhir.
- **Pengaturan pola:** Menjelaskan nama pola, regex, status, prioritas, template balasan, aktif/nonaktif, Review lokal, dan pengujian API.
- **Panduan penggunaan:** Menambahkan alur membaca pola dari kiri ke kanan dan anjuran menguji menggunakan respons asli provider.
- **Fitur lama dipertahankan:** Editor pola, Review, hasil capture, pengujian API, menu saldo dan tes transaksi.
- **Pengujian:** Belum menjalani build/typecheck dan regresi CI.
- **PR/commit:** Perubahan lanjutan pada PR #345.
- **Sinkronisasi:** Branch PR Ro0TN3T; belum disinkronkan ke ncpulsa.
- **Deploy:** Belum.
- **Risiko/rollback:** Dokumentasi UI saja; tidak mengubah parser, API, database, atau alur transaksi.

## [1.2.97] — Penjelasan Named Capture Pola Respons Otomax
- **Tanggal:** 2027-01-01 (Asia/Jakarta)
- **Dokumentasi UI:** Menambahkan tabel arti capture `refid`, `tujuan`, `serial_number`, `price`, `balance`, dan `skip2` pada halaman Pola Respons Otomax.
- **Penjelasan khusus skip2:** Ditegaskan bahwa `(?<skip2>.+)` menangkap sisa teks setelah saldo, hanya sebagai data tambahan; bukan perintah skip transaksi atau status transaksi. Dijelaskan pula bahwa `.*` dapat dipakai jika bagian tambahan boleh kosong.
- **Fitur lama dipertahankan:** Review regex lokal, hasil capture, uji pola API, pengaturan prioritas/status, dan pola respons yang sudah ada.
- **Pengujian:** Perubahan dokumentasi UI belum menjalani build/typecheck atau regresi CI.
- **PR/commit:** Perubahan lanjutan pada PR #345.
- **Sinkronisasi:** Pada branch PR Ro0TN3T; belum disinkronkan ke ncpulsa.
- **Deploy:** Belum.
- **Risiko/rollback:** Penjelasan UI saja; tidak mengubah regex tersimpan, parser server, endpoint, atau transaksi.
 
## [1.2.96] — Review Pola Respons Otomax & Named Capture
- **Tanggal:** 2027-01-01 (Asia/Jakarta)
- **Fitur baru:** Tombol Review pada setiap pola untuk memvalidasi sintaks regex, menampilkan nama named capture, mengidentifikasi capture penting yang belum tersedia, dan mencoba pencocokan terhadap contoh respons.
- **Contoh pola:** Menambahkan contoh format respons SUKSES dengan capture `refid`, `tujuan`, `serial_number`, `price`, `balance`, dan `skip2`; titik literal dijelaskan agar tidak menjadi wildcard.
- **Fitur lama dipertahankan:** Simpan pola, prioritas, status, aktif/nonaktif, template balasan, uji pola melalui API, halaman saldo dan tes transaksi Otomax.
- **Pengujian:** Review regex sisi browser disiapkan; build/typecheck dan regresi CI belum dijalankan.
- **PR/commit:** Perubahan lanjutan pada PR #345.
- **Sinkronisasi:** Ro0TN3T; ncpulsa belum disinkronkan.
- **Deploy:** Belum.
- **Risiko/rollback:** UI review berjalan lokal; tidak mengubah parser transaksi server atau database. Regex produksi tetap perlu dites melalui endpoint API.

## [1.2.95] — Kategori Produk & Cek Saldo Otomax Mandiri
- **Tanggal:** 2027-01-01 (Asia/Jakarta)
- **Fitur baru:** Submenu khusus Cek Saldo Otomax; saldo dan diagnostik koneksi ditampilkan pada halaman tersendiri tanpa menumpuk di Setting Otomax.
- **Perbaikan kategori:** Form pemetaan Produk Otomax mengelompokkan pilihan berdasarkan kategori NcPulsa dan tabel pemetaan menampilkan kolom Kategori serta Produk secara terpisah.
- **Fitur lama dipertahankan:** Setting koneksi/kredensial, pola respons, pemetaan SKU, harga modal/jual, status, hapus mapping, dan tes transaksi manual dengan pop-up serta persetujuan risiko.
- **Pengujian:** Menunggu build/typecheck dan pemeriksaan regresi.
- **PR/commit:** Perubahan lanjutan pada PR #345; menunggu commit baru.
- **Sinkronisasi:** Ro0TN3T; ncpulsa belum disinkronkan.
- **Deploy:** Belum; menunggu verifikasi dan merge.
- **Risiko/rollback:** Perubahan UI; endpoint saldo `/api/provider/otomax/balance` yang sudah ada tetap digunakan; tidak ada migrasi database.

## [1.2.94] — Provider Otomax Terpisah & Tes Manual
- **Tanggal:** 2027-01-01 (Asia/Jakarta)
- **Fitur baru:** Menu mandiri Provider Otomax di sidebar dengan tiga submenu: Setting Otomax, Produk Otomax, dan Tes Transaksi Otomax.
- **Perbaikan:** Membuka submenu Tes Transaksi Otomax tidak lagi langsung memunculkan modal; form tes baru muncul setelah admin menekan tombol Buka Form Tes Transaksi.
- **Perubahan:** Pola Respons Otomax tetap tersedia di halaman Setting Otomax agar seluruh pengaturan provider berada dalam satu kelompok tanpa menambah submenu keempat.
- **Fitur lama dipertahankan:** Koneksi dan kredensial terenkripsi, cek saldo dan diagnostik, mapping SKU, harga modal/jual, status mapping, hapus mapping, pola respons dan uji pola, serta endpoint tes transaksi tetap dipertahankan.
- **Keamanan:** Form tes tetap menampilkan peringatan transaksi nyata dan meminta persetujuan eksplisit sebelum pengiriman.
- **Pengujian:** Menunggu build dan pemeriksaan regresi CI.
- **PR/commit:** Branch `feature/otomax-menu-cleanup-1.2.94`; PR menunggu.
- **Sinkronisasi:** Perubahan dibuat pada repo resmi Ro0TN3T; ncpulsa belum disinkronkan.
- **Deploy:** Menunggu merge dan deployment Cloudflare Pages.
- **Risiko/rollback:** UI saja; tidak ada perubahan API atau migrasi database. Rollback dengan revert commit rilis ini.

## [1.2.93] — Otomax Lebih Rapi: Halaman Terpisah & Tes Transaksi Pop-up
- **Tanggal:** 2027-01-01 (Asia/Jakarta)
- **Fitur baru:** Menu Otomax dipisah menjadi Koneksi Otomax, Produk Otomax, dan Pola Respons Otomax; Tes Transaksi Otomax dibuka melalui dialog pop-up.
- **Perbaikan:** Form tes transaksi tidak lagi menumpuk di halaman koneksi; konfirmasi browser bawaan diganti dialog dengan peringatan dan persetujuan eksplisit.
- **Fitur lama dipertahankan:** API koneksi, cek saldo, penyimpanan kredensial terenkripsi, mapping SKU, harga modal/jual, status mapping, hapus mapping, pola respons, dan endpoint transaksi tes tetap menggunakan endpoint yang sama.
- **Keamanan:** Mapping produk tetap nonaktif secara default; tes transaksi tetap diperingatkan sebagai transaksi nyata yang dapat memotong saldo.
- **Pengujian:** Menunggu build frontend, typecheck backend, test backend, dan pemeriksaan regresi.
- **PR/commit:** Branch feature/otomax-ui-pages-1.2.93; PR menunggu hasil pemeriksaan.
- **Sinkronisasi:** ncpulsa; Ro0TN3T menunggu verifikasi limit dan sinkronisasi terpisah.
- **Deploy:** Belum; produksi tidak diubah.
- **Risiko/rollback:** Kembalikan rilis sebelumnya bila ditemukan regresi; tidak ada migrasi database pada perubahan UI ini.

## [1.2.85] — Pratinjau Ikon Kategori di Panel
- **Tanggal:** 2027-01-01 (Asia/Jakarta)
- **Fitur:** Kolom Ikon pada Manajemen Kategori menampilkan thumbnail dari `icon_url`; URL tetap dapat diubah melalui form Edit/Tambah yang sudah memiliki preview.
- **Kompatibilitas:** Kategori tanpa URL gambar tetap menampilkan nilai ikon lama; alur kategori, status, urutan, provider_key, dan manajemen member tidak diubah.
- **Pengujian:** Menunggu pemeriksaan build dan regression test CI.
- **Deploy:** Belum; perubahan menunggu PR dan pemeriksaan.
- **Sinkronisasi Ro0TN3T:** Menunggu hasil pemeriksaan ncpulsa.

Semua perubahan penting dicatat di sini. Gunakan format [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) dengan judul rilis yang deskriptif.

## [1.2.77] — Akses Aman Domain Panel Kustom
- **Tanggal:** 2026-12-30 (Asia/Jakarta)
- **Diperbaiki:** Login dan permintaan API dari https://panel.ncpulsa.my.id sebelumnya ditolak karena origin belum masuk allowlist Worker.
- **Perubahan:** Menambahkan APP_ALLOWED_ORIGINS untuk mengizinkan hanya origin HTTPS panel kustom; APP_ORIGIN Pages lama tetap dipertahankan.
- **Fitur lama diverifikasi:** Origin Pages utama tetap diizinkan; origin asing, HTTP, dan URL yang bukan origin tetap ditolak.
- **Pengujian ncpulsa:** LULUS — frontend build, backend typecheck, backend tests, SQL workflow tests, version guard, dan npm audit.
- **PR/commit ncpulsa:** PR #196 MERGED; commit e35052ff52c67876a11a8749347fb6f11733b98a.
- **Sinkronisasi Ro0TN3T:** PR #327 MERGED; commit c13d3de7b61f5343f8d0e6e4789a0c4d0d38449e. CI mirror gagal tanpa detail langkah/log yang dapat dibaca; source telah disamakan dengan commit teruji ncpulsa.
- **Deploy:** Binding APP_ALLOWED_ORIGINS telah ditambahkan ke Worker produksi dan terlihat pada konfigurasi aktif. APP_ORIGIN Pages lama serta binding DB, secret, cron, dan relay tetap ada.
- **Verifikasi akhir:** Login langsung dari domain kustom menunggu uji pengguna; tes unit allowlist lulus.
- **Risiko/rollback:** Hapus binding APP_ALLOWED_ORIGINS untuk mencabut izin domain kustom; APP_ORIGIN Pages lama tetap berjalan.

## [1.2.76] — Ambil Katalog Digiflazz dari Snapshot Terjadwal
- **Tanggal:** 2026-12-28 (Asia/Jakarta)
- **Diperbaiki:** Tombol Ambil Katalog tidak lagi mengirim permintaan price-list kedua yang berbenturan dengan cron lima menit.
- **Perubahan:** Worker menyimpan salinan ringkas katalog penuh dari pengambilan terjadwal; sinkronisasi manual mengimpor snapshot tersebut selama berumur maksimal 10 menit.
- **Perlindungan:** Batas API lima menit tetap dipertahankan; snapshot harga dan pemeriksaan kesehatan produk tetap berjalan.
- **Database:** Menambahkan tabel `provider_catalog_snapshots` melalui migration 0051.
- **Pengujian:** BELUM DIUJI di CI pada saat catatan ini dibuat.
- **PR/commit:** Menunggu review dan merge.
- **Sinkronisasi:** ncpulsa; Ro0TN3T menunggu.
- **Deploy:** Belum.

## [1.2.75] — Baseline sebelum penerapan tata kelola rilis
- Versi baseline yang diketahui pada 28 Desember 2026.
- Catatan rinci perubahan historis belum direkonstruksi sepenuhnya dari commit/PR; jangan menganggap bagian ini sebagai daftar lengkap fitur versi 1.2.75.
- Rincian historis harus ditambahkan setelah audit commit dan catatan rilis yang tersedia.

## Format entri untuk setiap rilis berikutnya

### [x.y.z] — Nama rilis yang menjelaskan isi
- **Tanggal:** YYYY-MM-DD (Asia/Jakarta)
- **Fitur baru:** ...
- **Diperbaiki:** ...
- **Diubah:** ...
- **Fitur lama diverifikasi:** ... (sebutkan tes dan hasil)
- **Pengujian:** LULUS / GAGAL / BELUM DIUJI; rincian ...
- **PR/commit:** ...
- **Sinkronisasi:** ncpulsa ...; Ro0TN3T ...
- **Deploy:** ...
- **Risiko/rollback:** ...
