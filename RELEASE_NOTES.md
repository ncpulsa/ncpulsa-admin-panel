# Release Notes — NcPulsa Admin Panel

## 1.2.76 — Ambil Katalog Digiflazz dari Snapshot Terjadwal
- **Tanggal:** 2026-12-28 (Asia/Jakarta)
- **Status:** Dalam review; belum dirilis ke produksi.

### Fitur baru
- Penyimpanan snapshot katalog lengkap yang ringkas dari pengambilan otomatis lima-menit.

### Perbaikan
- Tombol Ambil Katalog menggunakan snapshot otomatis terbaru (maksimal 10 menit), bukan membuat panggilan price-list kedua.
- Menghilangkan benturan manual-versus-cron tanpa melonggarkan batas API Digiflazz lima menit.

### Fitur lama yang dipertahankan
- Snapshot harga untuk proteksi margin.
- Pemeriksaan kesehatan produk otomatis enam-jam.
- Alur impor katalog, pembaruan produk, dan harga jual manual.

### Pengujian
- Tes unit validasi snapshot ditambahkan.
- Build, typecheck, seluruh tes backend, migration, dan pemeriksaan produksi: BELUM DIUJI.

### Commit / PR
- Branch: `fix/digiflazz-manual-catalog-sync-20261228`
- PR: menunggu dibuat.

### Sinkronisasi dan deployment
- ncpulsa: branch perbaikan.
- Ro0TN3T: menunggu sinkronisasi setelah lolos tes.
- Migration 0051 dan Worker deployment: belum diterapkan.

### Risiko / rollback
- Worker baru memerlukan migration 0051 sebelum endpoint impor cache digunakan.
- Jangan deploy Worker sebelum migration berhasil diterapkan dan diverifikasi.
