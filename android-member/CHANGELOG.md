# Changelog NcPulsa Android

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
