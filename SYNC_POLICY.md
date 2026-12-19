# Kebijakan Sinkronisasi Dua Arah NcPulsa

**Berlaku untuk:** `ncpulsa/ncpulsa-admin-panel` dan `Ro0TN3T/ncpulsa-admin-panel`  
**Status:** WAJIB DIIKUTI  
**Tanggal penetapan:** 19 Desember 2026

## 1. Aturan utama

Kedua repository wajib saling menyinkronkan setiap perubahan. Tidak ada repository yang menjadi tempat perubahan eksklusif atau boleh tertinggal.

- Perubahan baru/perbaikan di `ncpulsa` wajib diteruskan ke `Ro0TN3T`.
- Perubahan baru/perbaikan di `Ro0TN3T` wajib diteruskan ke `ncpulsa`.
- Berlaku untuk kode, fitur, bug fix, konfigurasi, workflow, dokumentasi, dan file proyek lainnya.
- Perubahan harus diselaraskan dan diverifikasi pada kedua repository.

## 2. Prosedur sebelum sinkronisasi

1. Periksa commit terbaru dan bandingkan kedua branch `main`.
2. Identifikasi semua file yang ditambah, diubah, atau dihapus pada masing-masing repository.
3. Gabungkan perubahan dari kedua sisi; jangan menganggap salah satu sisi selalu boleh menimpa sisi lainnya.
4. Jika ada konflik atau perubahan yang maksudnya belum jelas, hentikan sinkronisasi pada bagian tersebut dan minta keputusan pemilik proyek.
5. Jangan menghapus perubahan unik yang belum diamankan atau diselaraskan.

## 3. Setelah sinkronisasi

- Pastikan perubahan dari kedua arah sudah tercakup.
- Bandingkan daftar file dan isi file penting pada kedua branch `main`.
- Catat commit sumber dan tujuan serta hasil verifikasi.
- Periksa status build/deployment secara terpisah. Jangan menyatakan berhasil jika belum ada bukti.
- Jika GitHub Actions terkena limit, gunakan metode sinkronisasi lain yang tersedia; jangan menganggap kegagalan Actions berarti perubahan tidak perlu disinkronkan.

## 4. Perlindungan produksi

- Jangan menjalankan migrasi atau perubahan skema D1 produksi tanpa izin eksplisit.
- Jangan mengubah rahasia, token, kredensial, atau konfigurasi produksi secara sembarangan.
- Pertahankan Firebase Authentication dan Firebase Cloud Messaging (FCM).
- Firebase Storage tidak digunakan dan harus tetap dihapus dari kode/konfigurasi kedua repository. Jangan menghapus data bucket lama di layanan cloud tanpa pemeriksaan dan izin terpisah.

## 5. Ketentuan wajib

Setiap pekerjaan berikutnya yang mengubah salah satu repository harus menyertakan pemeriksaan sinkronisasi dua arah sebagai bagian dari penyelesaian tugas. Jika sinkronisasi belum selesai, nyatakan dengan jelas repository mana yang masih tertinggal dan alasannya.

**Prinsip:** perubahan dari mana pun harus hadir di kedua repository; tidak boleh ada perubahan yang hilang, tertimpa diam-diam, atau dibiarkan berbeda tanpa alasan yang dicatat.
