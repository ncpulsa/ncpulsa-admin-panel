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

**Versi sumber implementasi:** perubahan popup pada PR berjalan di Gradle `0.5.51 (74)`.

## 12. Standar alur produk Pulsa dan Paket Data (inline)

- Pada kategori Pulsa dan Paket Data, pengguna memasukkan nomor tujuan terlebih dahulu.
- Setelah nomor valid dan operator berhasil dikenali, tampilkan daftar produk yang cocok langsung di halaman yang sama, di bawah area input/aksi nomor.
- Jangan membuka popup, dialog, atau bottom sheet khusus untuk memilih daftar produk. Jangan menambahkan langkah/tombol "Lanjutkan pilih produk".
- Tampilkan hanya produk milik operator yang cocok dengan nomor tujuan. Saat nomor berubah atau operator belum valid, jangan menampilkan produk operator sebelumnya.
- Memilih salah satu produk tetap boleh membuka layar/dialog konfirmasi pembelian yang sudah ada. Aturan ini menghapus popup pemilih produk, bukan popup konfirmasi pembelian.
- Pertahankan urutan produk dan aturan transaksi yang sudah ada; jangan mengubah provider/API/backend untuk perubahan UI ini.
- Uji nomor valid, nomor tidak valid, perubahan operator, loading, daftar kosong, serta ukuran layar ringkas. Pastikan daftar produk tidak menutupi input nomor atau tombol navigasi.

**Versi sumber implementasi saat ini:** Gradle `0.5.50 (73)`, sudah digabung ke `main`.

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


## 11. Standar wajib hasil cetak token PLN (SN)

- Pada struk PLN prabayar, nomor token/SN harus tampil jelas, berukuran besar, tebal (bold), dan memiliki kontras yang mudah dibaca pada kertas thermal.
- Token/SN ditampilkan dalam satu baris jika seluruh digit masih muat pada lebar cetak yang tersedia.
- Jika tidak muat, token boleh membungkus otomatis ke baris kedua; jumlah baris maksimum **dua baris**. Dilarang membuat token menjadi tiga baris atau lebih.
- Pemenggalan hanya boleh dilakukan pada batas kelompok digit yang aman agar digit tidak hilang, berubah, tertukar, atau terpotong. Jangan menambahkan spasi/pemisah yang mengubah nilai token asli.
- Pertahankan seluruh digit dan urutan token persis seperti data transaksi. Jangan memotong, membulatkan, mengganti, atau menghilangkan digit.
- Ukuran huruf harus dioptimalkan untuk keterbacaan tanpa melampaui lebar kertas. Jika token pendek, jangan dipaksa turun baris.
- Aturan ini berlaku pada preview struk dan hasil cetak/print thermal. Keduanya harus konsisten.
- Informasi transaksi lain, nomor pelanggan, nama pelanggan, nominal, tanggal, status, dan footer tidak boleh tertimpa atau hilang akibat pembesaran token.
- Uji token pendek, token panjang, dan printer dengan lebar kertas yang didukung. Simpan bukti hasil preview/cetak; jangan menyatakan lolos uji printer fisik jika perangkat tidak benar-benar diuji.
- Perubahan format struk tidak boleh mengubah nilai token yang berasal dari provider atau logika transaksi.

## 12. Gerbang kepatuhan sebelum APK boleh dibagikan

- Workflow wajib gagal (fail closed) jika dokumen kebijakan wajib hilang, versi Gradle tidak ditemukan/duplikat/tidak valid, package salah, versi tidak lebih tinggi dari baseline atau versi rilis GitHub sebelumnya, PR sumber tidak ditemukan, PR bukan menuju `main`, atau seluruh pemeriksaan wajib (CI sumber atau pengulangan setara di builder) belum selesai dengan status sukses.
- Workflow wajib mencatat source ref, SHA penuh, PR terkait, versi Gradle, versi Gradle yang benar-benar digunakan, hasil test/lint/build, metadata APK, identitas sertifikat penandatangan, ukuran APK, dan SHA-256.
- Jalankan pemeriksaan otomatis yang tersedia: unit test, lint, build release, aapt metadata verification, apksigner verification, serta pemeriksaan diff agar file sensitif/di luar lingkup tidak berubah tanpa persetujuan.
- Jangan menganggap pembacaan/penampilan dokumen kebijakan sebagai bukti kepatuhan. Setiap aturan yang dapat diperiksa mesin harus memiliki langkah pemeriksaan yang menggagalkan workflow bila gagal.
- Uji visual/perangkat yang tidak dapat dibuktikan oleh CI harus dicatat sebagai belum diuji, bukan dianggap lulus. Checklist manual harus ditinjau sebelum persetujuan rilis.
- Jangan menimpa GitHub Release/tag lama. Jika tag versi sudah ada, workflow harus berhenti; rilis baru memerlukan versionCode baru.
- Upload artifact hanya setelah semua gerbang wajib lulus. Jangan menyerahkan APK dari run gagal, parsial, atau SHA yang berbeda.
- Baseline yang disetujui pengguna tetap terpisah dari batas versi tertinggi yang pernah dirilis. Catatan baseline tidak boleh diubah otomatis oleh workflow.

- Jika Actions pada akun pemilik source tidak dapat berjalan karena kuota/limit, builder pada akun `ncpulsa` wajib menjalankan ulang seluruh pemeriksaan yang didefinisikan workflow sumber pada SHA yang sama: Android build dan verifikasi sertifikat, backend typecheck/test, dependency security audit, serta Android baseline guard. Kegagalan/ketidaktersediaan CI sumber tidak boleh dianggap lulus dan tidak boleh menjadi alasan melewati pemeriksaan.


## 14. Standar wajib Syarat dan Ketentuan member

- Menu **Syarat dan Ketentuan** harus tersedia sebagai halaman tersendiri yang dapat dibuka dari Profil/Akun.
- Halaman harus berisi delapan bagian ketentuan yang dapat dibuka/tutup dan seluruh halaman dapat digulir; tombol kembali dan tombol Back Android harus kembali ke Profil.
- Pada mode pendaftaran, checkbox persetujuan wajib ditampilkan. Tombol Daftar tidak boleh aktif sebelum checkbox dicentang.
- Tautan/aksi untuk membaca isi ketentuan harus tersedia langsung dari halaman pendaftaran tanpa menghapus data yang sedang diisi.
- Persetujuan wajib di-reset ketika pengguna berpindah dari mode Daftar ke mode Login lalu kembali ke Daftar. Login pengguna lama tidak boleh dipaksa menyetujui ulang.
- Jangan menghapus atau menyederhanakan isi ketentuan, halaman Profil, maupun alur autentikasi ketika menggabungkan perubahan lain.
- Verifikasi source untuk menu Profil, halaman ketentuan, tautan dari pendaftaran, dan guard tombol Daftar sebelum build. CI belum membuktikan keterbacaan/UX; uji layar ringkas dan navigasi Back bila perangkat tersedia.


## 15. Standar wajib pemuatan katalog dan navigasi Home

- Setiap proses `produceState` yang menyiapkan daftar/kartu produk wajib menulis hasil akhirnya kembali ke `value`; jangan membiarkan state tetap `null` setelah komputasi selesai.
- State loading harus berhenti setelah sukses, hasil kosong, maupun kegagalan. Tampilkan pesan kesalahan yang dapat ditindaklanjuti jika pemuatan gagal; jangan biarkan spinner tanpa batas.
- Daftar produk dan hasil persiapan kartu harus konsisten: loading hanya boleh aktif selama data yang benar-benar dibutuhkan masih diproses.
- Beranda harus mempertahankan state dan katalog selama perpindahan ke Profil/Riwayat/halaman lain dalam sesi yang sama. Hindari membuat ulang HomeScreen yang memicu pemuatan katalog dari awal.
- Pekerjaan filter, pengurutan, pengelompokan, dan pemformatan katalog besar harus dijalankan di dispatcher latar belakang, bukan thread UI.
- Animasi navigasi utama harus ringan pada perangkat kelas menengah/rendah; jangan menambahkan efek/layout mahal yang membuat sentuhan tertunda.
- Uji masuk kategori, daftar produk, pindah Profil lalu kembali ke Beranda, dan pastikan daftar produk tetap tampil tanpa unduhan ulang yang tidak diperlukan.
- CI/build bukan pengganti pengujian pada perangkat. Catat perangkat yang benar-benar diuji dan jangan menyatakan performa semua perangkat terjamin.


## 16. Lebar cetak nomor token PLN pada printer thermal

- Nomor token PLN harus dicetak dengan mode **bold, double-height, dan double-width** agar memanfaatkan lebar kertas, bukan hanya diperbesar ke arah tinggi.
- Perataan token harus menggunakan perintah center printer dan mengabaikan spasi indentasi dari format teks normal.
- Untuk profil 58 mm (32 kolom), batasi satu baris token maksimal 16 karakter cetak; untuk profil 80 mm (48 kolom), maksimal 24 karakter cetak saat double-width aktif.
- Token yang lebih panjang dibagi pada batas kelompok digit menjadi maksimal dua baris. Semua digit dan urutannya wajib dipertahankan.
- Setelah setiap baris token, reset mode ukuran, bold, dan alignment agar bagian struk lain tetap normal.
- Uji printer thermal fisik pada profil 58 mm dan 80 mm jika perangkat tersedia; jangan klaim hasil fisik telah teruji sebelum benar-benar dicetak.


## 17. Pembagian otomatis token PLN 20 digit
- Token PLN yang berisi tepat 20 digit wajib dicetak otomatis menjadi dua baris: **12 digit pertama pada baris pertama dan 8 digit terakhir pada baris kedua**.
- Pertahankan tanda hubung (`-`) sebagai pemisah kelompok empat digit. Untuk token 20 digit, tampilkan tiga kelompok (12 digit) pada baris pertama dan dua kelompok (8 digit) pada baris kedua, misalnya `1234-5678-9012` lalu `3456-7890`. Jangan menghilangkan atau mengubah digit maupun tanda hubung di dalam kelompok. Kedua baris rata tengah, tebal, dan menggunakan ukuran besar yang tetap muat pada lebar kertas.
- Pastikan seluruh 20 digit tetap utuh dan urut; jangan memotong, mengubah, atau menukar digit. Preview harus memakai pembagian baris yang sama dengan hasil printer.
- Token dengan panjang lain tetap dibungkus otomatis maksimal dua baris tanpa kehilangan digit. Uji preview dan printer fisik sebelum menyatakan hasil cetak lolos.


## 18. Proporsi kertas pada preview struk APK
- Kertas preview struk di aplikasi harus ditampilkan lebih ramping dan memanjang, tidak melebar memenuhi seluruh layar.
- Batasi lebar visual kertas preview maksimal 300 dp dan posisikan tepat di tengah layar; tinggi tetap mengikuti jumlah baris isi struk.
- Perubahan proporsi preview tidak boleh mengubah lebar kertas fisik, ukuran cetak Bluetooth, isi struk, atau pemenggalan token.
- Periksa preview pada layar ponsel kecil dan besar agar kertas tetap proporsional, terpusat, dan semua isi terbaca.


## 19. Printer Bluetooth tersimpan dan koneksi ulang otomatis
- Simpan alamat printer Bluetooth terakhir yang dipilih dan profil lebar kertas pada penyimpanan lokal aplikasi; jangan meminta pengguna memilih ulang setiap kali membuka preview atau mencetak.
- Saat preview struk dibuka, sambungkan ulang secara otomatis ke alamat printer tersimpan jika Bluetooth aktif dan izin tersedia.
- Sebelum setiap perintah cetak, periksa koneksi dan lakukan reconnect otomatis bila socket terputus. Tampilkan pesan yang jelas bila Bluetooth mati, izin belum diberikan, atau printer tidak tersedia.
- Tombol Putuskan harus menghapus pilihan printer tersimpan hanya jika pengguna memang memilih Putuskan. Memilih printer baru harus mengganti alamat yang tersimpan.
- Perubahan koneksi ulang tidak boleh mengubah format/ukuran cetak fisik yang sudah tervalidasi. Uji dengan menutup preview, membuka kembali, mematikan/menyalakan Bluetooth, dan mencetak ulang.

## 20. Proporsi preview struk yang ramping
- Lebar maksimum visual kertas preview adalah 300 dp, selalu rata tengah, dengan padding horizontal dan vertikal yang proporsional.
- Ukuran tipografi isi dan token harus menyesuaikan agar tidak terlihat melebar/terlalu gemuk; seluruh isi tetap terbaca dan token tidak terpotong.
- Aturan ini hanya berlaku pada preview APK. Jangan mengubah format teks, perintah ESC/POS, ukuran huruf printer, lebar fisik, maupun pembagian token saat mencetak.
- Uji pada layar ponsel kecil dan besar; catat bahwa uji visual perangkat belum dilakukan bila tidak ada perangkat.


## 21. Preview mengikuti lebar profil kertas
- Perbaiki urutan modifier Compose: batas `widthIn` harus diterapkan sebelum `fillMaxWidth` agar batas lebar benar-benar dihormati.
- Preview 58 mm (32 kolom) gunakan lebar visual maksimum sekitar 220 dp; preview 80 mm (48 kolom) gunakan maksimum sekitar 280 dp. Selalu posisikan kertas di tengah dan biarkan tinggi mengikuti isi.
- Aturan ini hanya mengubah tampilan preview. Jangan mengubah format teks, token, ESC/POS, lebar fisik, atau hasil cetak.
- Periksa bahwa token tetap muat dan semua teks dapat dibaca pada kedua profil. Pengujian perangkat/printer fisik wajib dicatat terpisah dan tidak boleh diklaim bila belum dilakukan.

- Untuk profil preview 58 mm, ukuran font token harus disesuaikan agar baris token tidak melewati lebar kertas visual yang dibatasi; penyesuaian ini hanya untuk preview dan tidak boleh mengubah ukuran cetak fisik.


## 25. Pemindai input Token PLN (lokal, tanpa Google)
- Tombol Scan pada halaman Token PLN wajib memakai pemindai ZXing lokal di perangkat, bukan Google ML Kit, Google Code Scanner, atau API pemindaian barcode Google Play services.
- Dukung barcode linear umum (termasuk Code 128) dan QR Code standar pada pemindai yang sama. Jangan menganggap semua kartu PLN menggunakan Code 128 sebelum ada verifikasi sampel fisik.
- Normalisasi hasil scan menjadi angka saja, validasi panjang nomor pelanggan PLN yang didukung, lalu isi kolom destination yang sudah ada. Bersihkan hasil inquiry lama ketika nomor baru dipindai.
- Izin kamera hanya untuk fitur scan; jangan meminta izin lokasi. Jika scan dibatalkan, isi kolom saat ini tidak boleh berubah.
- Hapus dependensi Google ML Kit/Code Scanner khusus scanner dan metadata ML Kit di manifest. Firebase Authentication, Firebase Messaging, dan Google Sign-In adalah fitur akun terpisah dan wajib tetap dipertahankan.
- Uji Code 128, QR Code, data tidak valid, pembatalan, dan penolakan izin. Build CI bukan bukti barcode kartu PLN fisik dapat dibaca; jangan klaim pengujian perangkat tanpa scan nyata.
