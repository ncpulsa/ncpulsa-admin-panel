# Release Notes — NcPulsa Admin Panel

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
