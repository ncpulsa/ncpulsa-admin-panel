# Changelog NcPulsa Admin Panel

Semua perubahan penting dicatat di sini. Gunakan format [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) dengan judul rilis yang deskriptif.

## [1.2.75] — Baseline sebelum penerapan tata kelola rilis
- Versi baseline yang diketahui pada 28 Desember 2026.
- Catatan rinci perubahan historis belum direkonstruksi sepenuhnya dari commit/PR; jangan menganggap bagian ini sebagai daftar lengkap fitur versi 1.2.75.
- Rincian historis harus ditambahkan setelah audit commit dan catatan rilis yang tersedia.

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
