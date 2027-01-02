## 0.6.158 (281) — 2027-01-02
- Normalisasi alias kategori seluler agar label Data, Paket Data, Paket Telepon, Paket Telpon, dan variasi SMS/Telepon selalu masuk ke filter operator berdasarkan prefix nomor tujuan.
- Tambahkan alias kategori produk Paket Telpon pada pencocokan katalog, tanpa mengubah SKU atau metadata provider.
- Pertahankan filter ketat brand/operator untuk mencegah produk Tri, XL, Telkomsel, dan operator lain tercampur.
- Tidak mengubah harga, saldo, API, database, provider, maupun alur pembelian.

## 0.6.157 (280) — 2027-01-02
- Perketat penyaringan katalog Pulsa, Paket Data, Paket Telepon, dan SMS berdasarkan operator yang terdeteksi dari nomor tujuan.
- Kolom brand menjadi acuan utama; produk dari operator berbeda tidak ikut tampil hanya karena teks kategori/nama lain cocok.
- Jika brand tidak tersedia, cocokkan operator pada nama, kategori, dan deskripsi; label campuran/ambigu ditolak agar katalog tidak mencampur operator.
- Pertahankan pemetaan prefix, termasuk 0852/0853 Telkomsel dan 0851 By.U.
- Tidak mengubah SKU, harga, saldo, API, provider, maupun alur pembelian.

## 0.6.156 (279) — 2027-01-01
- Perbarui skema cache katalog lokal agar APK tidak memakai cache lama yang belum memuat penanda `is_promo`.
- Pisahkan produk NORMAL dan PROMO berdasarkan flag resmi katalog; dukung nilai boolean, angka, dan teks agar SKU promo tidak salah tampil sebagai normal.
- Badge PROMO pada kartu produk mengikuti flag katalog yang sama dengan filter pilihan produk.
- Tidak mengubah SKU, harga, saldo, Deposit, API pembelian, maupun alur transaksi.

## 0.6.155 (278)
- Get Kontak tersedia pada seluruh kategori selain Game.
- Pisahkan katalog TV prabayar dan pascabayar dengan deteksi penanda pascabayar saat product_type tidak disediakan.
- Mempertahankan perbaikan navigasi PLN dan E-Money dari 0.6.154.

## 0.6.154 (277) — 2027-01-01
- Kenali kategori PLN/Token PLN dari label maupun slug yang memiliki akhiran, sehingga form nomor meter dan tombol CEK nama pelanggan tetap tersedia.
- Kenali induk E-Money/E-Wallet dari nama dan slug normalisasi; tampilkan submenu penyedia berdasarkan metadata aktif panel sebelum membuka produk.
- Pertahankan urutan kategori, ikon, filter produk, dan seluruh alur transaksi lainnya.
- Tidak mengubah SKU, harga, saldo, Deposit, maupun API pembelian.

## 0.6.153 (276) — 2027-01-01
- Susun shortcut prabayar dalam satu grid berdasarkan `sort_order` kategori induk Admin Panel.
- Jadikan E-Money satu menu induk pada posisi yang diatur panel; penyedia E-Money dibuka dari submenu.
- Tampilkan kategori aktif sesuai konfigurasi panel, empat ikon per baris, dan pertahankan Pascabayar terpisah.
- Pertahankan alur transaksi yang sudah ada; tidak mengubah SKU, harga, saldo, maupun API pembelian.

## 0.6.152 (275) — 2027-01-01
- Urutan menu utama Pulsa, Data, Token PLN, dan Game sekarang mengikuti nilai `sort_order` dari Admin Panel.
- Perubahan urutan tampil setelah metadata kategori diperbarui melalui refresh katalog/menu; urutan bawaan tetap digunakan jika metadata kategori belum tersedia.
- Pertahankan status aktif/nonaktif, label, ikon khusus, dan alur pembelian setiap kategori.
- Tidak mengubah produk, SKU, harga, saldo, maupun transaksi.

## 0.6.151 (274) — 2027-01-01
- Tampilkan ikon resmi setiap brand game yang diatur melalui submenu Game pada Admin Panel.
- Cocokkan induk kategori Game maupun Games agar ikon dan urutan submenu yang disetel di panel terbaca di Member APK.
- Pertahankan fallback katalog lama jika submenu Game belum dikonfigurasi; kategori nonaktif tetap tidak ditampilkan.
- Label game ditampilkan dalam beberapa baris agar nama panjang tidak terpotong.
- Tidak mengubah SKU, harga, tujuan transaksi, maupun alur pembelian.

## 0.6.146 (269)
- Keep provider menus empty when all configured E-Wallet or Game child categories are disabled.
- Do not fall back to catalog-derived shortcuts after the Admin Panel has configured child menus.
- Preserve catalog fallback only when no provider child categories have been configured.

## 0.6.145 (268)
- Display active custom root categories configured from Admin Panel in the Member APK.
- Use category names and optional HTTPS icons from metadata; filter products by the selected category name.
- Keep existing built-in transaction flows and exclude postpaid categories from the additional prepaid shortcuts.

## 0.6.144 (267)
- Correct cached icon file-size validation for Kotlin's Long type.
- Keep remote category icon caching, bounded bitmap decoding, fallback icons, and category refresh behavior.

## 0.6.143 (266)
- Refresh category metadata whenever the member refreshes the product catalog, so panel changes appear without logout/login.
- Keep cached category icons and bundled/Material fallback behavior.
- Use API-compatible content-length checks for the app's minimum Android version.

## 0.6.142 (265)
- Render custom HTTPS icons configured in the Admin Panel for E-Wallet and Game provider shortcuts.
- Cache downloaded icons locally and limit image size/dimensions to protect low-memory devices.
- Fall back to existing bundled icons or Material icons when the URL is empty or image loading fails.
- Continue using configured provider keys and aliases for product filtering.

## 0.6.141 (264)
- Normalize Admin Panel provider keys against Digiflazz display-brand aliases.
- Support stable keys such as `ffmax`, `pubgm`, and `pubglite` without mixing products from other game providers.
- Preserve E-Wallet filtering and existing catalog fallback behavior.

## 0.6.140 (263)
- Integrate active E-Wallet and Game child menus from the Admin category metadata endpoint.
- Display panel-configured names and sort order; use `provider_key` for product filtering.
- Preserve catalog-derived menu fallback when metadata is unavailable or not configured.
- Keep Game shortcuts in a four-column mobile layout.

## 0.6.139 (262) — 2026-12-31
- Ubah daftar penyedia Game menjadi empat menu per baris di halaman Member.
- Mempertahankan pemilihan provider dan alur transaksi Game yang sudah ada.

## [0.6.99] - 2026-12-20

### Penguncian Live Chat setelah diselesaikan admin
- Saat admin menyelesaikan percakapan, APK menampilkan status selesai dan menyembunyikan kolom balasan.
- Member diarahkan membuat chat baru jika masih membutuhkan bantuan.
- API menolak balasan pada percakapan berstatus `resolved` atau `closed`, termasuk saat permintaan dikirim langsung.
- Riwayat chat lama tetap dapat dibaca dan tidak dihapus.

## [0.6.96] - 2026-12-18

### Perbaikan navigasi Isi Saldo dari pop-up pembelian
- Saat saldo tidak mencukupi, tombol **ISI SALDO** menutup pop-up/detail pembelian terlebih dahulu sebelum membuka halaman Deposit.
- Berlaku untuk konfirmasi pembelian prabayar, Telkomsel Omni, dan alur pascabayar.
- Status pilihan produk dan detail pembelian dibersihkan agar pop-up tidak tertinggal di atas halaman Deposit.
- Tidak mengubah perhitungan saldo, nominal transaksi, API pembelian, maupun proses pembuatan deposit.

## [0.6.27] - 2026-12-07

### Perbaikan tampilan scanner Token PLN
- Menghapus seluruh teks mode potret dan petunjuk teks tambahan dari layar scanner; orientasi kamera tetap potret.
- Memindahkan branding NcPulsa ke area footer yang dinaikkan mengikuti inset navigation bar Android agar tidak tertutup tiga tombol navigasi.
- Mempertahankan tombol kembali, tombol lampu flash, dan dukungan barcode linear panjang serta QR Code.
- Tidak mengubah alur transaksi maupun proses cetak struk.

### Catatan pengujian
- Menunggu build Release dan verifikasi tampilan pada perangkat dengan navigasi tiga tombol.

## [0.6.26] - 2026-12-07

### Peningkatan scanner Token PLN
- Menambahkan tombol kembali pada layar pemindai PLN.
- Menambahkan tombol lampu flash yang dapat dinyalakan dan dimatikan, dengan status ikon dan deskripsi aksesibilitas yang mengikuti kondisi lampu.
- Menambahkan identitas NcPulsa dan petunjuk posisi barcode di bagian bawah layar.
- Mempertahankan scanner ZXing dalam mode potret serta dukungan barcode linear panjang dan QR Code.
- Kamera, izin, siklus hidup scanner, dan proses decoding tetap dikelola oleh ZXing CaptureActivity.
- Tidak mengubah alur transaksi maupun proses cetak struk.

### Catatan pengujian
- Menunggu build Release dan pemeriksaan UI; uji scan kartu PLN fisik tetap perlu dilakukan pada perangkat.

# NcPulsa Android Member Changelog

## [0.6.25] - 2026-12-07

### Diperbaiki
- Mengunci scanner input Token PLN dalam orientasi potret, terlepas dari orientasi layar perangkat.
- Menambahkan indikator teks mode potret dan memanfaatkan bingkai serta garis laser bawaan ZXing sebagai panduan posisi barcode.
- Tetap mendukung barcode linear panjang dan QR Code; hasil scan tetap mengisi kolom meter/ID pelanggan.
- Tidak mengubah kamera lain maupun format/proses cetak struk.

### Catatan pengujian
- Build CI dan uji scan kartu PLN fisik menunggu verifikasi.


## [0.6.24] - 2026-12-07

### Diperbaiki
- Mengganti pemindai barcode PLN dari Google Code Scanner/ML Kit ke ZXing Embedded yang berjalan langsung di aplikasi.
- Mendukung QR Code dan berbagai format barcode linear, termasuk Code 128, agar barcode panjang pada kartu PLN dapat dibaca.
- Hasil scan otomatis mengisi kolom nomor meter/ID pelanggan PLN setelah validasi 10–13 digit.
- Tidak mengubah format maupun proses cetak struk.

### Catatan pengujian
- Build dan pengujian scan pada kartu PLN fisik masih menunggu verifikasi.

## 0.5.88
- Menghilangkan judul dan keterangan deteksi operator dari tampilan pemilihan produk seluler; proses deteksi dan penyaringan provider tetap berjalan.
- Menghilangkan nama operator dari subjudul daftar produk agar tampilan lebih ringkas.
- Menyejajarkan tombol tindakan pada detail Riwayat menjadi SALIN dan PRINT dengan label singkat.
- Tombol PRINT tetap hanya tersedia untuk transaksi berhasil; fungsi salin detail dan cetak struk tetap dipertahankan.
- Tidak mengubah API, payload transaksi, saldo, provider, atau database.

### Catatan pengujian
- Menunggu hasil build Android otomatis; uji perangkat belum dilakukan.

## 0.5.87
- Batasi tinggi daftar produk Pulsa agar LazyColumn aman saat ditampilkan di dalam layout yang dapat menggulir.
- Pertahankan key unik per baris produk untuk mencegah crash akibat ID/SKU duplikat.
- Tidak mengubah API, jalur transaksi, saldo, maupun database.

# Changelog NcPulsa Android

## [0.5.86] - 2026-12-03

### Perbaikan pengecekan nama Token PLN
- Mengubah tombol dari "CEK TAGIHAN" menjadi "CEK" dan memindahkannya ke sisi kanan kolom nomor meter.
- Nama pelanggan hasil pengecekan ditampilkan langsung di bawah kolom nomor meter, tanpa pop-up.
- Menampilkan pesan kegagalan tepat di bawah kolom nomor meter.
- Tidak mengubah API inquiry, validasi pembelian token, payload, saldo, atau jalur transaksi.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.


## [0.5.85] - 2026-12-03

### Perbaikan crash deteksi operator dan daftar produk seluler
- Membuat key setiap baris produk Pulsa/Paket Data/Paket SMS & Telepon unik walaupun ID atau kode dari katalog berulang.
- Memisahkan prefix 0851 sebagai By.U dari Telkomsel; 0852 tetap Telkomsel.
- Perubahan dibatasi pada deteksi operator dan tampilan daftar produk seluler; tidak mengubah API, payload, saldo, provider, atau jalur transaksi.

### Catatan pengujian
- Build otomatis diminta melalui push ke branch main; hasil build dan uji perangkat harus diverifikasi sebelum dinyatakan berhasil.


## [0.5.84] - 2026-12-03

### UI transaksi tahap 26 - Alur E-Wallet
- Mengubah tombol E-Wallet menjadi pemilih provider, bukan langsung menampilkan gabungan nominal seluruh dompet.
- Daftar provider menampilkan jumlah produk tersedia; setelah provider dipilih, hanya nominal provider tersebut yang ditampilkan.
- Nomor HP harus berisi 10-13 digit sebelum tombol pemilih provider aktif.
- Penyaringan produk dompet tetap memakai klasifikasi provider yang ada; operator seluler seperti AXIS tidak dimasukkan sebagai provider e-wallet.
- Tidak mengubah payload transaksi, API, provider, saldo, maupun proses pembayaran.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.


## [0.5.83] - 2026-12-03

### UI transaksi tahap 25 - Petunjuk input ID Game
- Memperjelas judul dan label kolom menjadi User ID / Player ID.
- Petunjuk input menjelaskan agar pengguna mengikuti format tujuan dari game/provider apabila game meminta Zone ID.
- Tetap memakai satu kolom tujuan karena kontrak aplikasi/API saat ini mengirim satu nilai destination; tidak menambahkan separator atau format gabungan yang belum didukung.
- Tidak mengubah payload transaksi, API, provider, saldo, validasi server, maupun proses pembayaran.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.


## [0.5.82] - 2026-12-03

### UI transaksi tahap 24 - Pemilihan provider dan game
- Mengganti label tombol pemilihan pada kategori Game menjadi Pilih Game dan Voucher menjadi Pilih Provider Voucher.
- Daftar pilihan provider/game kini menampilkan jumlah produk aktif yang tersedia pada setiap pilihan.
- Mempertahankan pemilihan grup, urutan katalog, kondisi stok, callback produk, dan alur konfirmasi transaksi.
- Tidak mengubah API, provider transaksi, saldo, atau proses pembayaran.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.


## [0.5.81] - 2026-12-03

### UI transaksi tahap 23 - Petunjuk input kategori non-Pulsa
- Menambahkan petunjuk ringkas di bawah kolom tujuan untuk Game, E-Wallet, Pascabayar, Voucher, dan Aktivasi.
- Petunjuk menekankan pemeriksaan ID/nomor sebelum memilih produk atau mengecek tagihan.
- Tidak mengubah jumlah kolom input, format ID, validasi, filter provider, pilihan produk, maupun callback transaksi.
- Tidak ada perubahan API, provider, saldo, atau proses pembayaran.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.


## [0.5.80] - 2026-12-03

### UI transaksi tahap 22 - Input nomor dan deteksi operator
- Memindahkan status operator ke bawah kolom nomor agar pengguna mengisi nomor terlebih dahulu sebelum membaca hasil deteksi.
- Mengubah status operator menjadi label ringkas dengan latar hijau saat dikenali dan amber saat belum dikenali.
- Menyamakan jarak tombol kontak/favorit/tambah menjadi 10dp dan radius menjadi 12dp.
- Pembatasan input nomor, deteksi prefix, filter produk operator, callback kontak/favorit, dan pemilihan katalog tidak diubah.
- Tidak ada perubahan API, provider, saldo, atau proses transaksi.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.


## [0.5.79] - 2026-12-03

### UI transaksi tahap 21 - Kartu status transaksi
- Menyeragamkan kartu status Berhasil, Gagal, dan Peringatan pada komponen bersama Prabayar/Pascabayar.
- Ikon diberi bidang lingkaran lembut agar status lebih cepat dikenali.
- Menambahkan garis tepi halus dan merapikan jarak, ukuran teks, serta tinggi baris pesan.
- Pemetaan status, pesan provider, data transaksi, callback, refund, dan proses pembayaran tidak diubah.
- Tidak ada perubahan API, provider, saldo, atau settlement.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.


## [0.5.78] - 2026-12-03

### UI transaksi tahap 20 - Ringkasan konfirmasi pembayaran
- Baris ringkasan konfirmasi Prabayar diselaraskan dengan hierarki label dan nominal pada Pascabayar.
- Total Bayar diberi latar teal lembut, label tegas, dan nominal lebih menonjol.
- Nilai nomor tujuan, produk, dan saldo dibuat lebih rapi dengan label sekunder dan nilai tebal.
- Tombol BATAL/BELI, validasi harga, validasi saldo, cashback, dan callback pembelian tidak diubah.
- Tampilan total Pascabayar yang sudah menggunakan panel penekanan tetap dipertahankan.
- Tidak ada perubahan API, provider, perhitungan nominal, atau pemotongan saldo.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.77] - 2026-12-03

### UI transaksi tahap 19 - Panel pemilihan produk
- Panel pemilihan produk diperluas menjadi 88% tinggi layar agar daftar lebih lega.
- Header panel memakai latar lembut, menampilkan tujuan/operator dan jumlah produk secara terpisah.
- Jarak antarproduk diseragamkan menjadi 10dp untuk katalog umum dan Pulsa.
- Padding awal/akhir daftar dirapikan agar kartu tidak menempel ke tepi panel.
- Tombol tutup, status loading/error, daftar produk, dan callback pemilihan tetap dipertahankan.
- Tidak mengubah urutan harga, filter operator, stok, API, provider, maupun proses pembelian.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.76] - 2026-12-03

### UI transaksi tahap 18 - Hierarki kartu katalog produk
- Merapikan susunan nama, deskripsi, harga, dan status ketersediaan produk.
- Harga ditempatkan sejajar dengan badge status agar lebih mudah dipindai.
- Badge status memakai latar sesuai kondisi: tersedia, gangguan/stok habis, atau belum diperiksa.
- Memadatkan padding vertikal kartu tanpa mengubah data produk, urutan katalog, status stok, atau callback pemilihan.
- Komponen bersama tetap dipakai oleh katalog Pulsa dan kategori lainnya.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.75] - 2026-12-03

### UI transaksi tahap 17 - Konsistensi kontrol nomor tujuan
- Menyamakan jarak tombol Get Kontak, Favorit, dan Tambah menjadi 10dp pada alur kategori yang menggunakan kontrol tersebut.
- Menyamakan radius tombol kontrol menjadi 12dp.
- Tombol Ubah Nomor dan Ubah User ID kini memiliki tinggi 54dp dan radius 12dp.
- Callback kontak, favorit, tambah favorit, dan edit tujuan tetap menggunakan alur yang sudah ada.
- Tidak mengubah validasi nomor, deteksi operator, katalog, API, provider, atau proses transaksi.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.74] - 2026-12-03

### UI transaksi tahap 16 - Preview dan aksi cetak struk
- Menyeragamkan tombol PRINT dan BAGIKAN menjadi tinggi 54dp, jarak 10dp, dan radius 12dp.
- Merapikan label tombol serta penanganan status proses cetak dan pembuatan gambar.
- Status printer Bluetooth sekarang memakai panel indikator yang lebih jelas.
- Alur cetak Bluetooth, simpan/bagikan PNG, pengaturan printer, dan pilihan kertas 58/80mm tetap dipertahankan.
- Template khusus Token PLN Prabayar dan PLN Pascabayar dari tahap sebelumnya tetap digunakan tanpa perubahan.
- Tidak mengubah API, provider, atau proses transaksi.

### Catatan pengujian
- Build APK dan uji printer fisik belum diverifikasi.

## [0.5.73] - 2026-12-03

### UI transaksi tahap 15 - Preview dan struk PLN
- Mempertahankan template khusus struk Token PLN prabayar dan PLN Pascabayar.
- Deteksi jenis pascabayar kini menerima nilai product_type postpaid, pascabayar, pasca-bayar, dan post paid.
- Preview struk menampilkan penanda jenis: Token PLN, PLN Pascabayar, Prabayar, atau Pascabayar.
- Format data IDPEL, nama pelanggan, tarif/daya, nominal/tagihan, referensi PLN, periode, denda, biaya admin, dan token tetap digunakan sesuai jenis transaksi.
- Tombol cetak tetap tersedia untuk transaksi berhasil, termasuk Token PLN dan PLN Pascabayar; transaksi gagal/pending tidak diberi tombol cetak.
- Tidak mengubah API, jalur provider, atau proses transaksi.

### Catatan pengujian
- Build APK dan uji printer fisik belum diverifikasi.

## [0.5.72] - 2026-12-03

### UI transaksi tahap 14 - Detail transaksi
- Menyeragamkan kartu informasi detail dengan radius 16dp, padding 16dp, dan jarak antarbaris 12dp.
- Status transaksi ditampilkan sebagai badge berwarna untuk Berhasil, Gagal, dan Pending.
- Tombol salin detail dan cetak struk diseragamkan menjadi tinggi 54dp.
- Aturan cetak struk tetap hanya tersedia untuk transaksi berhasil.
- Tidak mengubah data transaksi, endpoint, proses komplain, atau mekanisme cetak.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.71] - 2026-12-03

### UI transaksi tahap 13 - Kartu Riwayat bersama
- Menambahkan NcTransactionHistoryCard.kt sebagai komponen kartu riwayat transaksi.
- Menyeragamkan ukuran kartu, padding, jarak informasi, badge status, tipografi, dan tombol detail.
- Status Pending, Berhasil, dan Gagal ditampilkan dengan label serta warna yang konsisten.
- Nomor referensi menggunakan provider_ref dan fallback ke ID transaksi bila referensi kosong.
- SN ditampilkan lebih jelas saat tersedia; tombol detail tetap membuka data transaksi yang sama.
- Tidak mengubah endpoint, data riwayat, debit/refund, maupun proses transaksi.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.70] - 2026-12-03

### UI transaksi tahap 12 - Detail semua status Riwayat
- Tombol detail transaksi kini tersedia untuk transaksi Pending, Berhasil, dan Gagal; sebelumnya hanya transaksi sukses yang dapat dibuka.
- Detail menampilkan kartu status dengan label yang mudah dipahami, warna dan ikon konsisten.
- Status pending menampilkan pesan aman agar member menunggu konfirmasi dan tidak mengirim pesanan duplikat.
- Status gagal menampilkan pesan provider bila tersedia, tanpa mengubah proses refund.
- Tombol cetak struk tetap hanya tersedia untuk transaksi Berhasil.
- Tidak mengubah endpoint, pemrosesan transaksi, debit/refund saldo, maupun data Riwayat.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.69] - 2026-12-03

### UI transaksi tahap 11 - Status transaksi bersama
- Menambahkan NcTransactionStatusCard.kt sebagai komponen status bersama untuk transaksi.
- Kartu status Prabayar untuk harga tidak valid dan saldo tidak cukup kini memakai tampilan yang sama dengan status Pascabayar.
- Kartu status Pascabayar menggunakan komponen bersama tanpa mengubah pemetaan status inquiry.
- Ikon, warna status sukses/gagal/peringatan, radius, padding, dan tipografi dipusatkan agar konsisten.
- Hanya presentasi UI yang diubah; validasi harga/saldo, callback, endpoint, provider, proses debit/refund, dan navigasi Riwayat tetap dipertahankan.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.68] - 2026-12-03

### UI transaksi tahap 10 - Rincian Pascabayar
- Kartu detail pelanggan dan rincian pembayaran memakai padding 18 dp serta jarak isi 12 dp.
- Total pembayaran diberi bidang sorotan lembut agar nominal akhir lebih mudah dibaca.
- Informasi nama pelanggan, ID, layanan, tarif/daya, periode, tagihan, admin, dan saldo tetap menggunakan data inquiry yang sama.
- Validasi nominal dan saldo, status inquiry, tombol bayar/batal, callback, endpoint, dan provider tidak diubah.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.67] - 2026-12-03

### UI transaksi tahap 9 - Konsistensi daftar dan footer
- Daftar produk Pulsa/paket seluler kini mengisi area panel pemilihan yang tersedia, bukan dibatasi tinggi tetap.
- Daftar Pulsa dan katalog kategori lain memakai perilaku gulir dan ruang panel yang lebih konsisten pada layar berbeda.
- Footer review Pascabayar diselaraskan dengan Prabayar: padding 20 dp horizontal, 14 dp atas, 12 dp bawah, dan jarak 10 dp.
- Tombol aksi dan tombol alternatif pada footer Pascabayar diseragamkan menjadi tinggi 54 dp.
- Tidak mengubah API, provider, validasi nominal, saldo, atau callback transaksi.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.66] - 2026-12-03

### UI transaksi tahap 8 - Panel adaptif
- Panel pilih produk/kategori menggunakan tinggi proporsional layar (86%) agar lebih konsisten pada berbagai ukuran HP.
- Daftar produk memakai ruang tersisa dan dapat digulir; header tetap terlihat.
- Keadaan loading, error, dan katalog kosong dipusatkan pada area panel.
- Jarak antarkartu dalam panel diseragamkan menjadi 8 dp.
- Popup konfirmasi Prabayar menggunakan tinggi adaptif 90% layar.
- Rincian konfirmasi dapat digulir sementara tombol BATAL dan BELI/ISI SALDO tetap berada di bagian bawah.
- Tidak mengubah callback, endpoint, provider, validasi saldo, maupun proses transaksi.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.65] - 2026-12-03

### UI transaksi tahap 7 - Kartu katalog bersama
- Menambahkan NcCatalogProductCard.kt sebagai komponen kartu produk lintas kategori.
- Katalog Pulsa/paket seluler dan kategori lainnya kini memakai susunan kartu yang sama.
- Menyamakan ikon produk, padding, radius, ukuran teks, posisi harga, dan informasi status.
- Menyamakan jarak vertikal antarkartu katalog menjadi 8 dp pada Pulsa dan kategori lainnya.
- Keterangan produk dan pesan gangguan tetap ditampilkan jika tersedia.
- Produk yang tidak dapat dibeli tetap nonaktif; callback pemilihan produk tidak diubah.
- Tidak mengubah urutan katalog, harga, endpoint, provider, atau proses transaksi.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.64] - 2026-12-03

### UI transaksi tahap 6 - Tombol utama kategori
- Menambahkan NcPrimaryActionButton.kt sebagai komponen tombol utama full-width untuk halaman kategori.
- Tombol CEK TAGIHAN Token PLN dan tombol lanjut/pilih produk memakai komponen yang sama.
- Ukuran tombol diseragamkan menjadi tinggi 54 dp, radius 12 dp, dan teks 14 sp.
- Status loading serta validasi nomor dan pemuatan katalog tetap dipertahankan.
- Warna NcPulsa #17A2B8 dan warna disabled tetap digunakan.
- Tidak mengubah callback, endpoint, provider, atau proses transaksi.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.63] - 2026-12-03

### UI transaksi tahap 5 - Komponen aksi bersama
- Menambahkan NcTransactionActionRow.kt sebagai komponen footer konfirmasi bersama.
- Komponen dipakai oleh popup konfirmasi Prabayar dan panel review Pascabayar.
- Ukuran tombol dipusatkan: tinggi 54 dp, jarak 10 dp, radius 12 dp, teks 14 sp.
- Warna identitas NcPulsa #17A2B8 dipertahankan.
- Status loading, enabled/disabled, validasi harga, dan callback BELI/BAYAR/ISI SALDO tetap mengikuti logika layar masing-masing.
- Tidak mengubah API, provider, saldo, maupun proses transaksi.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.62] - 2026-12-03

### UI transaksi tahap 4 - Konfirmasi Prabayar
- Menyamakan jarak tombol BATAL dan BELI/ISI SALDO menjadi 10 dp.
- Menyamakan tinggi kedua tombol menjadi 54 dp dan radius sudut 12 dp.
- Menyamakan ukuran teks tombol menjadi 14 sp agar konsisten dengan footer Pascabayar.
- Warna utama NcPulsa dan isi ringkasan pembelian dipertahankan.
- Validasi harga, saldo, cashback, callback pembelian, dan jalur transaksi tidak diubah.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.61] - 2026-12-03

### UI transaksi tahap 3 - Pascabayar
- Panel review tagihan menggunakan lembar bawah dengan tinggi 92% area layar.
- Area isi tetap dapat digulir, sementara footer aksi tetap di bagian bawah panel.
- Tombol BATAL dan BAYAR sejajar dalam satu baris, masing-masing setengah lebar dan tinggi 54 dp.
- Saat saldo kurang, tombol BATAL dan ISI SALDO memakai ukuran serta jarak yang sama.
- Gestur tarik panel tetap aktif; tombol tetap menjadi bagian panel dan ikut bergerak.
- Inquiry, validasi nominal, pemeriksaan saldo, endpoint pembayaran, dan proses transaksi tidak diubah.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.60] - 2026-12-03

### UI transaksi tahap 2
- Hasil inquiry Token PLN kini ditampilkan dalam bottom sheet, bukan lagi menempel di halaman input.
- Popup menampilkan status verifikasi, nama pelanggan, ID pelanggan, serta tarif/daya.
- Rincian nominal tagihan dan biaya admin ditampilkan hanya jika field tersedia dari respons API.
- Menambahkan tombol TUTUP dengan lebar penuh; panel dapat ditutup melalui tombol atau gestur tarik.
- Tombol CEK TAGIHAN tetap berada di bawah kolom nomor pelanggan.
- Endpoint inquiry dan jalur transaksi tidak diubah.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.59] - 2026-12-03

### UI transaksi tahap 1
- Memindahkan tombol CEK TAGIHAN Token PLN ke bawah kolom nomor pelanggan.
- Tombol menggunakan lebar penuh dan tinggi 54 dp agar konsisten serta mudah disentuh pada berbagai ukuran layar.
- Warna dan identitas NcPulsa tetap dipertahankan.
- Perubahan hanya pada tata letak; endpoint inquiry dan alur transaksi tidak diubah.

### Tahap berikutnya
- Memindahkan detail hasil inquiry PLN ke bottom sheet.
- Menyatukan komponen popup konfirmasi prabayar dan pascabayar.
- Menyeragamkan komponen tombol, kartu produk, jarak, dan ukuran lintas kategori.

### Catatan pengujian
- Build APK dan uji perangkat belum diverifikasi.

## [0.5.58] - 2026-12-03

### Penyempurnaan UI transaksi SERPAY-style
- Mempertahankan warna utama NcPulsa (#17A2B8), logo, dan identitas aplikasi.
- Panel pemilihan produk Prabayar/Pascabayar dibuka penuh, dapat ditarik untuk ditutup, dan menampilkan area daftar produk yang lebih luas.
- Panel review tagihan Pascabayar dapat ditarik ke bawah melalui handle untuk ditutup; konten daftar tetap dapat digulir tanpa mengubah alur cek/bayar.
- Jalur transaksi dan validasi server tidak diubah.

### Catatan pengujian
- Build APK dan pengujian perangkat fisik menunggu verifikasi CI.

## [0.5.57] - 2026-12-03

### Penyegaran UI katalog Prabayar dan Pascabayar
- Menyamakan aksen warna pemilih produk dengan warna utama NcPulsa (#17A2B8), tanpa mengganti identitas visual aplikasi.
- Pemilih produk dibuka dalam keadaan penuh agar daftar produk lebih mudah dijelajahi, dan tetap dapat ditarik untuk ditutup.
- Memperluas area daftar produk agar lebih banyak pilihan terlihat pada layar ponsel.
- Mempertahankan alur input nomor, deteksi operator, pemilihan produk, cek tagihan, konfirmasi, dan transaksi yang sudah ada.

### Catatan pengujian
- Build APK dan pengujian pada perangkat fisik belum diverifikasi.

## [0.5.56] - 2026-12-02

### Penyesuaian popup konfirmasi pembelian
- Menyamakan perilaku pembukaan panel dengan pola SERPAY: panel langsung terbuka dalam keadaan penuh, bukan berhenti di posisi setengah.
- Tetap menggunakan panel bawah yang dapat digeser dengan drag handle.
- Tombol **BATAL** dan **BELI** tetap berada di dalam panel dan bergerak bersama panel.
- Mempertahankan desain dan alur pembelian NcPulsa.

### Catatan pengujian
- Build dan uji perangkat fisik menunggu hasil verifikasi.


Semua perubahan aplikasi Android Member dicatat di sini berdasarkan versi rilis.

## [0.5.55] - 2026-12-02

### Diperbaiki
- Memperbaiki popup konfirmasi pembelian agar lebih adaptif terhadap ukuran layar Android yang berbeda.
- Mengubah popup menjadi bottom sheet yang dapat digeser ke atas dan ke bawah.
- Memastikan tombol **BATAL** dan **BELI** berada di dalam popup dan ikut bergerak bersama popup, sehingga tidak terpotong di bagian bawah layar pada perangkat dengan layar lebih pendek seperti Redmi 12.
- Mempertahankan informasi konfirmasi dan aksi pembelian yang sudah ada.

### Catatan pengujian
- Perubahan kode sudah dikirim ke repository.
- Keberhasilan build APK dan pengujian langsung di perangkat fisik dicatat setelah hasilnya tersedia.
