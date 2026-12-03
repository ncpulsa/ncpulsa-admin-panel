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

- Latar status bar wajib selalu memakai warna Teal NcPulsa `#17A2B8` pada semua versi Android yang didukung (Android 6/API 23 hingga versi terbaru), baik tema terang maupun gelap.
- Jangan mengganti latar status bar dengan palet wallpaper, warna netral sistem, atau warna dinamis Android.
- Pada latar teal, minta ikon status bar terang agar jam dan glyph sistem memiliki kontras yang baik.
- Aplikasi pihak ketiga tidak dapat memberi tint bebas pada glyph baterai, Wi-Fi, dan sinyal; Android/System UI yang menggambarnya. Pertahankan warna latar teal dan gunakan mode ikon terang.
- Terapkan warna yang sama secara konsisten pada seluruh layar/Activity NcPulsa dan periksa perilaku edge-to-edge pada Android 15+.


## 11. Standar popup Detail Pembelian Prabayar yang responsif (aturan terbaru)

- Popup tetap berupa bottom sheet putih dengan sudut atas membulat, handle di tengah, dan judul Detail Pembelian.
- Tinggi sheet harus adaptif terhadap ruang layar yang tersedia; jangan menetapkan tinggi minimum tetap dan jangan memaksa sheet memenuhi layar.
- Hitung batas tinggi dengan `BoxWithConstraints`, perhitungkan inset status bar, sisakan jarak aman 16dp di bawah status bar, dan batasi maksimum 760dp.
- Rincian pembelian berada di area yang dapat digulir ketika konten melebihi ruang yang tersedia.
- Footer aksi harus terpisah dari area scroll dan selalu terlihat di bagian bawah sheet.
- **Tombol BATAL dan BELI wajib sejajar dalam satu baris**: BATAL di kiri dan BELI di kanan, lebar sama (`weight(1f)`), tinggi 60dp, jarak horizontal 18dp, margin horizontal 20dp, dan padding bawah 18dp.
- Tombol BATAL menggunakan outline teal NcPulsa; tombol BELI memakai isi teal NcPulsa `#17A2B8`. Pertahankan teks, aksi, status loading, validasi harga, dan aturan saldo yang sudah ada. Struktur wajib satu `Row`, kedua tombol `weight(1f).height(60.dp)`, dan `Arrangement.spacedBy(18.dp)`.
- Scrim/dim harus memenuhi seluruh layar termasuk area navigation bar. Sheet dan footer harus berada di atas navigation bar dengan menerapkan inset navigasi tepat satu kali pada container konten sheet, bukan pada scrim.
- Jangan sampai footer terpotong pada layar pendek, font scale besar, gesture navigation, atau navigasi 3 tombol. Jika tinggi layar terbatas, area detail yang mengecil dan menggulir; footer tetap utuh.
- Jangan mengubah provider, API, saldo, settlement, atau jalur transaksi saat mengubah layout UI.
- Validasi lebar 320–360dp, font scale minimal 1.2x, serta navigasi gesture dan 3 tombol jika emulator/perangkat tersedia. Jangan mengklaim semua HP telah diuji tanpa pengujian nyata.


## 12. Standar alur produk Pulsa dan Paket Data (inline)

- Pada kategori Pulsa dan Paket Data, pengguna memasukkan nomor tujuan terlebih dahulu.
- Setelah nomor valid dan operator berhasil dikenali, tampilkan daftar produk yang cocok langsung di halaman yang sama, di bawah area input/aksi nomor.
- Jangan membuka popup, dialog, atau bottom sheet khusus untuk memilih daftar produk. Jangan menambahkan langkah/tombol "Lanjutkan pilih produk".
- Tampilkan hanya produk milik operator yang cocok dengan nomor tujuan. Saat nomor berubah atau operator belum valid, jangan menampilkan produk operator sebelumnya.
- Memilih salah satu produk tetap boleh membuka layar/dialog konfirmasi pembelian yang sudah ada. Aturan ini menghapus popup pemilih produk, bukan popup konfirmasi pembelian.
- Pertahankan urutan produk dan aturan transaksi yang sudah ada; jangan mengubah provider/API/backend untuk perubahan UI ini.
- Uji nomor valid, nomor tidak valid, perubahan operator, loading, daftar kosong, serta ukuran layar ringkas. Pastikan daftar produk tidak menutupi input nomor atau tombol navigasi.


## 13. Area status bar dan navigation bar Android (wajib)

- Latar kedua area sistem Android (status bar dan navigation bar) wajib memakai Teal NcPulsa `#17A2B8`, termasuk Android 15+ yang memaksa edge-to-edge.
- Ikon jam, Wi-Fi, sinyal, baterai, dan tombol navigasi sistem harus memakai mode ikon terang di atas latar teal. Glyph sistem digambar Android; aplikasi hanya memilih mode terang/gelap, bukan tint warna bebas.
- Gunakan edge-to-edge secara konsisten: gambar latar teal di belakang system bars, lalu letakkan seluruh konten aplikasi di dalam safe area dengan inset status bar dan navigation bar.
- Terapkan inset system bars tepat satu kali pada root Activity. Jangan menerapkan `navigationBarsPadding()` lagi pada bottom navigation Activity bila root sudah mengonsumsi inset.
- Dialog/bottom sheet yang memakai window terpisah harus mengelola inset-nya sendiri tepat satu kali; footer aksi harus berada di atas navigation bar dengan jarak aman yang ditentukan.
- Jangan biarkan header, tombol navigasi aplikasi, atau tombol BATAL/BELI tertutup system bars. Uji gesture navigation dan 3-button navigation pada perangkat/emulator bila tersedia.
- Pertahankan warna brand NcPulsa `#17A2B8`; jangan mengganti warna tema aplikasi demi meniru warna brand lain.


## Google sign-in and keyboard-safe authentication

- Keep username/password login and registration available; Google sign-in is an additional option on both modes.
- Authenticate Google through Firebase Authentication, send only the Firebase ID token to the NcPulsa API, and have the API validate it with Firebase Identity Toolkit before issuing a NcPulsa member session.
- Only link an existing member by an exact, Firebase-verified email address. Never trust client-supplied email/UID or silently create a duplicate account.
- The Firebase Google provider, Android package SHA-1/SHA-256 fingerprints, and OAuth Web Client ID must be configured in Firebase Console. Keep API keys and tokens out of source control and chat; set the server-side `FIREBASE_WEB_API_KEY` Worker variable.
- Auth forms must use a scrollable layout with IME/keyboard insets so every focused input and submit action remains reachable while typing. Prefer top-aligned content on compact screens; do not vertically center a tall form behind the keyboard.
- Validate compact width and enlarged font scale; CI compilation is not proof of physical-device keyboard behavior.


## 14. Pencegahan salah versi dan salah build (wajib)

Dokumen ini harus dibaca bersama `docs/ANDROID_APK_BUILD_RULES.md` dan `docs/ANDROID_VERSION_CATALOG.md`. Jika ada perbedaan informasi, gunakan urutan sumber kebenaran berikut sesuai tujuannya:
1. `android-member/app/build.gradle.kts` = versi yang benar-benar akan dibangun dari source/branch tersebut.
2. `docs/ANDROID_VERSION_CATALOG.md` = riwayat versi, status build, artifact, dan versi berikutnya yang sudah dicatat.
3. `android-member/BASELINE.json` = metadata APK baseline yang secara eksplisit disetujui pengguna; bukan penentu source terbaru.
4. Informasi versi dari chat/perangkat pengguna = bukti versi yang sedang dipakai pengguna, tetapi harus dicocokkan dengan source dan artifact sebelum disebut sebagai versi main atau baseline resmi.

### Pemeriksaan wajib sebelum menyentuh versi
- Baca katalog versi dan periksa `main` terbaru, Gradle, baseline, semua PR Android yang masih terbuka, serta workflow/artifact terbaru.
- Catat versi tertinggi yang pernah dibangun, dibagikan, atau disetujui. Gunakan versionCode baru yang lebih tinggi dari nilai tertinggi tersebut, bukan hanya lebih tinggi dari angka di branch saat ini.
- Periksa apakah PR lain sudah memakai atau memesan versionCode yang sama. VersionCode yang sudah dipakai pada branch/PR/build yang masih aktif tidak boleh dipakai ulang.
- Jika versi pada `main`, PR, katalog, baseline, dan perangkat pengguna berbeda, hentikan perubahan versi dan dokumentasikan perbedaannya terlebih dahulu. Jangan menebak, menurunkan, atau menyamakan angka secara otomatis.
- Untuk pekerjaan dokumentasi saja, jangan menaikkan versionName/versionCode aplikasi.

### Aturan kenaikan versi
- `versionCode` harus selalu naik satu arah dan tidak pernah digunakan ulang, termasuk setelah build gagal jika artifact/build tersebut pernah dibagikan atau dipakai untuk pengujian pengguna.
- Rekomendasi normal: naikkan `versionCode` satu angka dari nilai tertinggi yang tercatat; `versionName` mengikuti pola rilis yang konsisten (patch/minor sesuai ruang lingkup perubahan).
- Sebelum commit, pastikan hanya ada satu deklarasi valid untuk `versionName` dan `versionCode` di Gradle.
- Jangan menentukan versi berdasarkan nama branch, nama file APK lama, nomor PR, atau asumsi dari percakapan.

### Pemeriksaan akhir untuk mencegah APK tertukar
- Catat dan cocokkan versi Gradle, metadata APK hasil `aapt dump badging`, source SHA, workflow run, artifact ID/nama, ukuran, serta checksum bila tersedia.
- Artifact harus berasal dari source SHA yang sama dengan commit/PR yang dilaporkan. Jangan mengambil artifact dari run lain meskipun nama versinya sama.
- Bedakan dengan jelas APK debug, release, release bertanda tangan, PR build, dan APK dari main. Jangan menyebut PR build sebagai rilis main.
- Jangan mengirim APK jika versi, source SHA, signature, atau asal artifact tidak dapat diverifikasi.
- Setelah pengguna mengonfirmasi APK tertentu berfungsi dan menyetujuinya sebagai patokan, catat statusnya di katalog. Perbarui `BASELINE.json` hanya setelah persetujuan eksplisit tersebut dan verifikasi artifact.
- Setiap laporan build wajib menyebut: branch/PR, source SHA, versionName, versionCode, tipe APK, status CI, status verifikasi metadata/signature, artifact ID/nama, dan apakah sudah diuji di perangkat nyata.

### Perlindungan fitur yang sudah berfungsi
- Sebelum perubahan, catat layar/alur yang menjadi ruang lingkup dan fitur penting yang harus tetap utuh.
- Jangan mengubah WebView Omni, JavaScript bridge, listener clipboard, deteksi/penangkapan kode pembayaran, navigasi Telkomsel, maupun alur pembayaran Omni tanpa izin eksplisit baru dari pengguna.
- Jangan mengubah backend, API, D1, provider, transaksi, saldo, atau deployment produksi sebagai efek samping pekerjaan Android tanpa izin terpisah.
- CI sukses tidak sama dengan uji fungsi di HP. Catat hasil uji perangkat secara terpisah dan jangan mengklaim fitur teruji jika belum dilakukan.


## 15. Versi acuan wajib NcPulsa (keputusan pengguna 2026-12-03)

- **Satu-satunya acuan operasional aplikasi untuk pekerjaan selanjutnya adalah NcPulsa Android `0.6.2 (125)`.** Jangan gunakan versi lebih lama sebagai baseline kerja, pembanding fitur aktif, atau sumber untuk membuat APK baru.
- Versi `0.5.x`, `0.6.0 (123)`, dan `0.6.1 (124)` hanya arsip riwayat. Versi tersebut tidak boleh dipilih kembali atau dipakai sebagai titik awal pengembangan.
- Pertahankan seluruh fungsi yang sudah berjalan pada `0.6.2 (125)`. Semua perubahan berikutnya harus bersifat tambahan/perbaikan terarah dan tidak boleh menghilangkan perilaku yang sudah ada.
- Build aplikasi berikutnya harus memakai versionCode minimal `126` dan versionName yang lebih baru dari `0.6.2`. Jangan membuat APK update dengan versionCode `125` atau lebih rendah.
- Catatan teknis: pada rekonsiliasi 2026-12-03, `0.6.2 (125)` berada pada PR #163, sedangkan `main` yang diperiksa masih `0.6.0 (123)`. Sebelum build berikutnya, pastikan source 0.6.2 telah menjadi dasar branch kerja (melalui penyelesaian/merge PR yang disetujui pengguna atau sinkronisasi source yang setara). Jangan diam-diam kembali ke main lama dan jangan merge PR tanpa persetujuan pengguna.
- Katalog boleh menyimpan versi lama untuk audit sejarah, tetapi hanya `0.6.2 (125)` yang menjadi acuan operasional. Jangan meminta pengguna memilih lagi antara versi-versi lama.
