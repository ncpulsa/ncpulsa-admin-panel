# NcPulsa Android Member Changelog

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

## [0.6.25] - 2026-12-07

### Diperbaiki
- Mengunci scanner input Token PLN dalam orientasi potret, terlepas dari orientasi layar perangkat.
- Menambahkan indikator teks mode potret dan memanfaatkan bingkai serta garis laser bawaan ZXing sebagai panduan posisi barcode.
- Tetap mendukung barcode linear panjang dan QR Code; hasil scan tetap mengisi kolom meter/ID pelanggan.
- Tidak mengubah kamera lain maupun format/proses cetak struk.

### Catatan pengujian
- Build Release CI berhasil; pemindaian kartu PLN fisik belum diverifikasi.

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
- Menunggu hasil build Android otomatis; uji perangkat belum diverifikasi.

