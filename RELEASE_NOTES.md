## 1.2.80 — Pengaturan Submenu E-Wallet dan Game
- **Tanggal:** 2026-12-31 (Asia/Jakarta)
- **Status:** Branch PR #197; menunggu CI, validasi katalog, dan build Release APK. Belum merge/deploy.
- **Fitur:** API kategori member mengirim status aktif/nonaktif serta slug induk; APK dapat membedakan kategori yang belum dikonfigurasi dari kategori yang sengaja dinonaktifkan.
- **Perbaikan:** Parent E-Wallet/Game yang nonaktif tidak ditampilkan kembali oleh fallback katalog. Kunci provider seperti `ffmax`, `pubgm`, dan `pubglite` dinormalisasi agar pemilihan produk tidak mencampur provider game.
- **Perubahan:** Admin Panel dinaikkan dari 1.2.79 ke 1.2.80; Member APK dinaikkan menjadi 0.6.146 (269).
- **Fitur lama yang dipertahankan:** Fallback katalog lama tetap berjalan saat metadata belum tersedia; alur transaksi Game/E-Wallet dan Pascabayar tidak diganti.
- **Ikon APK:** URL HTTPS dari panel kini ditampilkan pada submenu E-Wallet/Game, di-cache lokal, dibatasi ukuran/dimensi, dan kembali ke ikon bawaan jika gagal dimuat.
- **Pengujian:** CI PR terbaru masih antre; Android Release APK belum dibangun. Wajib validasi provider_key dengan brand katalog aktual, uji parent/child aktif-nonaktif, serta regression test sebelum merge.
- **Commit:** akan diverifikasi pada head branch terbaru setelah perubahan ini.
- **Sinkronisasi:** ncpulsa/main belum merge; Ro0TN3T/main belum sync.
- **Deployment:** Pages/Worker produksi dan D1 produksi belum diubah.

## Member APK 0.6.139 (262) — 2026-12-31
- Menu penyedia Game kini ditampilkan empat kolom per baris (mis. Free Fire, Free Fire MAX, PUBG, PUBG LITE jika tersedia di katalog).
- Pemilihan provider dan alur transaksi Game tetap menggunakan alur yang sudah ada.
- Status: perubahan kode masuk ke branch PR #197; menunggu CI dan build Release APK. Belum merge/deploy.

# Release Notes — NcPulsa Admin Panel

## 1.2.78 — Manajemen Kategori dan Penyedia E-Wallet Dinamis
- **Tanggal:** 2026-12-31 (Asia/Jakarta)
- **Status:** Implementasi pada branch fitur; belum digabung, belum diterapkan ke D1/produksi, dan masih menunggu build serta pengujian CI.

### Fitur baru
- Manajemen kategori dan subkategori penyedia melalui Admin Panel.
- Mendukung kategori induk dan penyedia E-Wallet sebagai anak kategori dengan kode provider/brand.
- Form kategori mendukung ikon bawaan, URL ikon HTTPS dengan preview, urutan, status, serta kategori induk.
- Endpoint member menyediakan daftar kategori aktif beserta metadata ikon dan penyedia.

### Perbaikan
- Produk dari penyedia E-Wallet yang dinonaktifkan dapat dikeluarkan dari katalog member berdasarkan provider_key yang cocok dengan brand produk.
- Kategori induk nonaktif menyembunyikan kategori anak dan produk yang terkait.
- Penghapusan kategori ditolak bila kategori masih dipakai produk atau memiliki subkategori; riwayat transaksi tidak dihapus.

### Perubahan
- Migrasi additive 0052 menambahkan icon_url, parent_id, dan provider_key beserta indeks.
- Versi Admin Panel dinaikkan dari 1.2.77 menjadi 1.2.78.
- Member APK dinaikkan menjadi 0.6.138 (261) untuk pintasan E-Wallet yang mengikuti merek aktif di katalog.

### Fitur lama yang dipertahankan
- Pengelolaan produk dan katalog Digiflazz tetap memakai kategori produk yang sudah ada.
- Produk dan transaksi lama tidak dihapus.
- Endpoint transaksi, deposit, harga, dan pascabayar tidak diubah.

### Pengujian
- Belum dijalankan. Build frontend, backend typecheck/tests, SQL workflow tests, migrasi D1 staging, dan Android Release build wajib lulus sebelum merge/deploy.
- Ikon URL sudah memiliki preview di Admin Panel; integrasi pemuatan ikon jarak jauh pada tampilan APK masih belum selesai.

### Commit / PR
- Branch: feat/dynamic-member-category-management.
- Commit implementasi terakhir: akan diverifikasi saat PR dibuat.
- PR: belum dibuat.

### Sinkronisasi dan deployment
- ncpulsa main: belum digabung.
- Ro0TN3T main: belum disinkronkan.
- Pages/Worker produksi dan D1 produksi: tidak diubah.

### Risiko / rollback
- Migrasi hanya menambah kolom dan indeks; jangan menjalankan migrasi produksi sebelum uji staging.
- Kategori yang masih digunakan produk harus dinonaktifkan, bukan dihapus.
- Untuk rollback aplikasi, kembalikan rilis sebelumnya; jangan menghapus kolom metadata tanpa audit dependensi.

---

## 1.2.77 — Akses Aman Domain Panel Kustom
- **Tanggal:** 2026-12-30 (Asia/Jakarta)
- **Status:** Perubahan sudah digabung pada kedua akun dan konfigurasi Worker produksi sudah diperbarui; menunggu uji login langsung dari pengguna.

### Fitur baru
- Dukungan origin resmi untuk https://panel.ncpulsa.my.id.

### Perbaikan
- Login dan permintaan API dari domain panel kustom diizinkan melalui APP_ALLOWED_ORIGINS.
- Origin Pages lama tetap diizinkan melalui APP_ORIGIN.

### Perubahan
- Menambahkan APP_ALLOWED_ORIGINS pada konfigurasi Worker.
- Versi Admin Panel dinaikkan dari 1.2.76 menjadi 1.2.77.

### Fitur lama yang dipertahankan
- URL Pages lama https://ncpulsa-admin-panel.pages.dev tetap menjadi APP_ORIGIN.
- API Worker, D1, rahasia lain, cron, konfigurasi Digiflazz, dan relay PHP tetap dipertahankan.
- Origin selain daftar resmi tetap ditolak; origin HTTP dan URL non-origin tetap ditolak.

### Pengujian
- Tes unit allowlist: LULUS; domain kustom dan Pages lama sama-sama diterima, origin asing ditolak.
- Frontend build: LULUS.
- Backend typecheck: LULUS.
- Backend tests: LULUS.
- SQL workflow tests: LULUS.
- Version guard dan npm audit: LULUS.
- CI pada mirror Ro0TN3T gagal tanpa detail langkah/log yang dapat dibaca; perubahan identik sudah lolos validasi di ncpulsa.
- Login live dari panel.ncpulsa.my.id: menunggu konfirmasi pengguna.

### Commit / PR
- ncpulsa: PR #196 MERGED — commit e35052ff52c67876a11a8749347fb6f11733b98a.
- Ro0TN3T: PR #327 MERGED — commit c13d3de7b61f5343f8d0e6e4789a0c4d0d38449e.

### Sinkronisasi dan deployment
- ncpulsa main: sudah tergabung.
- Ro0TN3T main: sudah disinkronkan dan tergabung.
- Worker produksi: binding APP_ALLOWED_ORIGINS berhasil ditambahkan; APP_ORIGIN Pages lama dan binding lain terverifikasi tetap ada.
- D1 migration: tidak ada.
- Relay PHP: tidak diubah.

### Risiko / rollback
- Menghapus binding APP_ALLOWED_ORIGINS akan mencabut akses domain panel kustom; Pages lama tetap aktif.
