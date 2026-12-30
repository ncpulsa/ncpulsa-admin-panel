# Release Notes — NcPulsa Admin Panel

## 1.2.77 — Akses Aman Domain Panel Kustom
- **Tanggal:** 2026-12-30 (Asia/Jakarta)
- **Status:** Perbaikan disiapkan; menunggu review, pengujian CI, dan deployment Worker.

### Fitur baru
- Dukungan origin resmi untuk https://panel.ncpulsa.my.id.

### Perbaikan
- Permintaan API dan login dari domain panel kustom diizinkan melalui APP_ALLOWED_ORIGINS.
- Origin Pages lama tetap diizinkan melalui APP_ORIGIN.

### Perubahan
- Menambahkan APP_ALLOWED_ORIGINS pada konfigurasi Worker.
- Versi Admin Panel dinaikkan dari 1.2.76 menjadi 1.2.77.

### Fitur lama yang dipertahankan
- URL Pages lama https://ncpulsa-admin-panel.pages.dev tetap menjadi APP_ORIGIN.
- API Worker, D1, konfigurasi Digiflazz, cron, dan relay PHP tidak diubah.
- Origin selain daftar resmi tetap ditolak; origin HTTP dan URL non-origin tetap ditolak.

### Pengujian
- Tes unit allowlist menambahkan kasus domain panel kustom dan memastikan Pages lama tetap lolos.
- Build/typecheck dan seluruh tes backend: menunggu CI.

### Commit / PR
- Branch: `fix/custom-domain-cors-20261230`
- PR / commit: menunggu dibuat.

### Sinkronisasi dan deployment
- ncpulsa main: menunggu review dan merge.
- Ro0TN3T: menunggu sinkronisasi setelah lolos pengujian.
- Worker produksi: belum dideploy.

### Risiko / rollback
- Cabut nilai APP_ALLOWED_ORIGINS untuk menolak kembali origin domain kustom; origin Pages lama tetap aktif.
