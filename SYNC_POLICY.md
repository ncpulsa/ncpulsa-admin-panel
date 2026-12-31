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


## 6. Gerbang wajib sebelum masuk ke `main` (NON-NEGOTIABLE)

**DILARANG menggabungkan PR, melakukan push langsung, atau memasukkan perubahan ke `main` pada salah satu repository sebelum sinkronisasi dua arah selesai dan diverifikasi.**

Urutan wajib untuk SETIAP perubahan:

1. Buat branch kerja; jangan mengerjakan perubahan langsung di `main`.
2. Sebelum PR disetujui, ambil kondisi terbaru `main` dari KEDUA repository.
3. Bandingkan kedua repository dan selaraskan seluruh perubahan yang belum tercermin di sisi lain. Sinkronisasi harus mencakup perubahan dari kedua arah, bukan sekadar menyalin satu sisi.
4. Jalankan pemeriksaan konflik, daftar file, dan diff. Perubahan unik dari kedua sisi harus tetap ada.
5. Pastikan hasil akhir pada branch kandidat kedua repository sudah memuat perubahan yang sama. Perbedaan metadata yang memang disengaja harus dicatat secara eksplisit.
6. Jalankan pemeriksaan/build yang tersedia. Jika pemeriksaan wajib gagal atau tidak dapat dijalankan karena limit, PR tidak boleh dianggap lolos; minta pemeriksaan alternatif dan catat keterbatasannya.
7. Buka/ perbarui PR untuk kedua repository. Cantumkan tautan PR pasangan, commit sumber, commit tujuan, ringkasan diff, hasil pemeriksaan, dan bukti bahwa sinkronisasi dua arah telah selesai.
8. **Kedua PR harus siap dan saling cocok sebelum salah satunya digabungkan.** Jika salah satu PR belum siap, tertinggal, konflik, atau gagal diverifikasi, TIDAK BOLEH merge PR yang lain.
9. Setelah kedua PR digabungkan, bandingkan kembali branch `main` kedua repository. Jika tidak cocok, hentikan perubahan berikutnya dan selesaikan ketidaksesuaian terlebih dahulu.

### Syarat penolakan PR

PR wajib ditahan/ditolak apabila:
- Tidak menyertakan PR pasangan atau bukti sinkronisasi dua arah.
- Salah satu repository masih tertinggal.
- Ada konflik, file hilang/ekstra yang tidak dijelaskan, atau perubahan unik tertimpa.
- Pemeriksaan wajib belum selesai atau statusnya tidak jelas.
- Perubahan melanggar perlindungan produksi pada Bagian 4.

### Format bukti sinkronisasi pada deskripsi PR

- Repository pasangan dan tautan PR:
- Base commit kedua repository:
- Head commit kedua repository:
- File berubah/ditambah/dihapus:
- Hasil perbandingan dua arah:
- Konflik: tidak ada / rincian:
- Build dan pemeriksaan: lulus / gagal / tidak tersedia beserta alasan:
- Konfirmasi kedua PR siap digabung: ya / tidak:

Tidak ada pengecualian karena terburu-buru atau karena satu akun terkena limit. Jika sinkronisasi belum dapat diverifikasi, perubahan tetap berada di branch/PR dan **tidak boleh masuk ke `main`**.
