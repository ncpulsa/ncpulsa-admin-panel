# Changelog NcPulsa Admin Panel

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
