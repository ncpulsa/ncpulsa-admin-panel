# Aturan Resmi Build APK NcPulsa

Dokumen ini adalah aturan kerja wajib untuk semua perubahan aplikasi Android NcPulsa. Aturan di sini harus dibaca sebelum mengubah source, menjalankan build, membuat PR, atau menyerahkan APK.

## 1. Sumber kode dan baseline (jangan tertukar)

- **Source untuk pekerjaan baru selalu dimulai dari branch `main` terbaru**, setelah memeriksa SHA commit terbaru. Jangan memulai dari APK lama, branch eksperimen, branch PR terdahulu, atau commit baseline lama.
- `android-member/BASELINE.json` adalah **catatan APK rilis terakhir yang disetujui** untuk pembanding versi dan pelacakan artifact. File itu bukan source tree untuk checkout dan bukan alasan untuk mengembalikan source ke commit lama.
- Sebelum mengedit: periksa `main`, status branch, `android-member/BASELINE.json`, `android-member/app/build.gradle.kts`, workflow build, dan perubahan yang belum selesai.
- Jika branch kerja tertinggal dari `main`, buat branch kerja baru dari `main` terkini atau sinkronkan dengan aman. Jangan menimpa perubahan pengguna atau pekerjaan lain.
- Jangan pernah memakai APK/artifact lama sebagai hasil terbaru setelah source berubah.

## 2. Versi aplikasi

- Satu-satunya sumber `versionName` dan `versionCode` adalah `android-member/app/build.gradle.kts`.
- Setiap perubahan Android yang akan dibuild untuk dibagikan wajib menaikkan `versionCode` dibandingkan nilai tertinggi yang sudah pernah dirilis/dibagikan. Jangan menurunkan atau memakai ulang kode.
- Naikkan `versionName` secara konsisten. Pastikan versi di Gradle, hasil APK, nama artifact, dan laporan sama.
- Jangan mengetik versi secara manual di workflow, nama artifact, perintah verifikasi, atau dokumentasi rilis yang seharusnya mengambil nilai dari Gradle.
- Workflow wajib membaca tepat satu nilai valid untuk masing-masing versi dari Gradle dan gagal jika tidak bisa membacanya.

## 3. Alur wajib setiap pekerjaan Android

1. Baca aturan ini, `docs/ANDROID_APK_BUILD_RULES.md`, dan `android-member/BASELINE.json`.
2. Periksa SHA `main` terbaru, perubahan yang sudah masuk, versi Gradle, baseline terakhir, workflow, dan status CI terkait.
3. Buat branch baru dari SHA `main` terkini. Jangan melanjutkan branch lama kecuali pengguna secara eksplisit meminta melanjutkan PR tersebut.
4. Ubah hanya bagian yang diminta. Pertahankan seluruh fitur, aset, package, struktur, dan alur aplikasi yang sudah ada.
5. Tinjau diff penuh untuk memastikan tidak ada file/fitur lain berubah tanpa alasan.
6. Jalankan build dan pemeriksaan yang sesuai. Untuk APK, gunakan workflow Android resmi dan verifikasi metadata APK.
7. Buka PR ke `main`; periksa semua pemeriksaan wajib berhasil dan pastikan artifact berasal dari SHA PR yang tepat.
8. Merge hanya setelah pengguna memberi izin merge. Setelah merge, verifikasi SHA `main` dan jalankan/periksa build untuk commit hasil merge jika workflow mendukungnya.
9. Serahkan APK hanya setelah artifact build sukses, metadata cocok, dan artifact yang benar-benar dihasilkan dapat diakses.

## 4. Pemeriksaan APK yang wajib lulus

- Bangun modul aplikasi member yang lengkap; jangan membuat APK pengganti yang dipangkas atau kehilangan fitur/aset.
- Verifikasi APK hasil build menggunakan Android build-tools `aapt dump badging`.
- Cocokkan ketiga nilai: application ID `id.ncpulsa.member`, `versionName`, dan `versionCode` terhadap nilai Gradle yang dibaca workflow.
- Pastikan langkah build, pembacaan versi, verifikasi package/version, dan upload artifact semuanya sukses.
- Pastikan nama artifact berasal dari versi Gradle dan SHA commit yang sedang dibangun.
- Periksa nama dan ukuran artifact serta pastikan run/artifact cocok dengan SHA source yang dilaporkan.
- Jika salah satu pemeriksaan gagal, artifact tidak lengkap, atau run masih berjalan, jangan menyebut APK siap dan jangan memberikan tautan artifact lama.
- Dalam laporan, cantumkan versi, versionCode, SHA source, workflow run, nama artifact, dan status verifikasi secara jujur.

## 5. Pengelolaan baseline

- Jangan mengubah `android-member/BASELINE.json` hanya karena build CI sukses atau PR berhasil merge.
- Baseline hanya diperbarui setelah APK baru selesai dibangun, metadata dan artifact diverifikasi, dan pengguna menyetujui APK tersebut sebagai baseline baru.
- Catat package, versionName, versionCode, source commit, workflow run ID/URL, artifact ID/nama, dan checksum bila tersedia.
- Perubahan baseline harus melalui commit yang dapat ditinjau dan mempertahankan riwayat Git. Jangan menghapus jejak baseline sebelumnya.

## 6. Ruang lingkup dan keamanan

- Jangan mengubah backend, API, database/D1, konfigurasi provider, transaksi, rahasia, atau deployment produksi sebagai efek samping tugas APK tanpa izin terpisah.
- Jangan menjalankan transaksi nyata, migrasi database, atau deployment produksi tanpa instruksi eksplisit.
- Jangan menghapus, menyederhanakan, mengganti desain, atau mengubah fitur lain tanpa izin.
- Pertahankan package `id.ncpulsa.member` agar APK tetap dapat menjadi pembaruan, kecuali pengguna meminta migrasi package.
- Jangan merge PR hanya karena PR dibuat atau build selesai; tunggu semua pemeriksaan wajib dan izin pengguna.
- Bila build gagal, cari penyebab, perbaiki, lalu ulangi pemeriksaan. Jangan menyembunyikan kegagalan atau mengirim hasil build yang gagal.

## 7. Batas klaim kompatibilitas

- CI sukses membuktikan proses yang dijalankan berhasil, bukan bahwa aplikasi pasti sempurna di semua model HP.
- Untuk perubahan UI, tinjau layar pada lebar ringkas sekitar 320–360dp dan skala font besar minimal 1.2x menggunakan emulator/perangkat bila tersedia.
- Catat perangkat/emulator yang benar-benar diuji. Jangan menjanjikan kompatibilitas 100% atau menyatakan uji perangkat jika tidak dilakukan.


## 8. Standar wajib tombol konfirmasi BATAL/BELI

- Pada layar konfirmasi pembelian prabayar, tombol **BATAL** dan **BELI** wajib berada sejajar dalam satu baris, dengan lebar seimbang menggunakan bobot yang sama.
- Tinggi kedua tombol wajib tepat **60dp** dan tidak boleh memakai `heightIn(min = ...)` yang membuat tinggi aktual berbeda.
- Jarak horizontal antara kedua tombol wajib tepat **18dp**.
- Jarak vertikal dari tepi bawah tombol ke area navigasi sistem Android wajib tepat **18dp**, setelah inset navigation bar diterapkan pada container luar.
- Terapkan `navigationBarsPadding()` pada container luar sheet/dialog, bukan berulang pada container dalam. Sisakan padding bawah konten sebesar 18dp agar jarak visual dari tombol ke batas area navigasi tepat.
- Jangan mengubah tombol menjadi bertumpuk hanya berdasarkan lebar layar atau font scale untuk layar konfirmasi ini tanpa persetujuan pengguna. Pastikan label tetap terbaca dan tombol tetap dapat ditekan pada lebar layar ringkas.
- Verifikasi struktur layout: satu `Row`, `Arrangement.spacedBy(18.dp)`, kedua tombol `weight(1f).height(60.dp)`, dan padding bawah konten `18.dp`.
- Pengujian CI tidak membuktikan jarak fisik di semua perangkat. Uji tampilan dan area sentuh pada emulator/perangkat dengan gesture navigation dan 3-button navigation jika tersedia.


## 9. Standar wajib alur Token PLN

- Hasil cek nomor meter/ID pelanggan PLN wajib tampil langsung di halaman Token PLN, tepat di bawah input dan tombol Cek. Jangan tampilkan hasil inquiry dalam popup, dialog, bottom sheet, atau jendela terpisah.
- Nomor meter/ID pelanggan tetap terlihat pada input. Jangan tampilkan baris kedua seperti "No. Pengisian" atau mengulang nomor tersebut pada detail hasil inquiry.
- Setelah inquiry sukses, tampilkan nama pelanggan secara inline dan rata kiri. Tampilkan informasi tarif/daya di bawahnya, misalnya `R1 / 900 VA`.
- Jangan menampilkan nama pelanggan melalui popup. Jika inquiry gagal, tampilkan pesan kesalahan inline dan jangan menampilkan data pelanggan lama.
- Perubahan nomor tujuan harus membersihkan hasil inquiry sebelumnya agar nama dan tarif tidak tertaut ke nomor yang berbeda.
- Pertahankan alur pemilihan nominal dan konfirmasi pembelian yang sudah ada; jangan mengubah jalur transaksi/provider hanya untuk perubahan tampilan ini.


## 10. Standar warna status bar dan ikon sistem

- Pada Android 12+ (API 31+), latar status bar mengikuti warna netral dinamis sistem yang bersumber dari tema/wallpaper HP: warna terang untuk tema terang dan warna gelap untuk tema gelap.
- Ikon status bar (baterai, Wi-Fi, sinyal, dan jam) harus memilih mode terang/gelap berdasarkan kontras latar. Jangan memaksa ikon selalu putih.
- Pada Android 6–11, gunakan fallback Teal NcPulsa `#17A2B8` dengan ikon terang karena Android versi tersebut tidak menyediakan palet warna dinamis sistem yang sama.
- Aplikasi pihak ketiga tidak dapat memberi tint warna bebas pada ikon baterai/Wi-Fi/sinyal di status bar; Android/ System UI yang menggambar ikon tersebut. Jangan menjanjikan ikon sistem akan berubah menjadi warna aksen tertentu.
- Pertahankan warna teal pada header dan komponen brand di dalam aplikasi. Perubahan ini hanya mengatur latar status bar dan mode kontras ikon sistem.
- Validasi tema terang/gelap pada Android 12+ serta fallback Android 6–11. Perhatikan Android 15+ edge-to-edge yang dapat mengabaikan warna statusBarColor; uji pada perangkat nyata bila tersedia.
