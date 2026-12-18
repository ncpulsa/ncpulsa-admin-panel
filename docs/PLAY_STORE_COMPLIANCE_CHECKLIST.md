# NcPulsa — Checklist Kepatuhan Google Play

Tanggal penyusunan: 19 Desember 2026  
Status: DRAF INTERNAL — belum menjadi bukti persetujuan Google Play.

## Dokumen publik yang disiapkan
- [x] Kebijakan Privasi: `/privacy-policy.html`
- [x] Penghapusan Akun: `/delete-account.html` (alur yang sudah ada; wajib uji end-to-end)
- [x] Syarat dan Ketentuan: `/terms-and-conditions.html`
- [x] Pembatalan dan Pengembalian Dana: `/refund-policy.html`
- [x] Informasi fitur saldo, deposit, dan komisi: `/financial-features-disclosure.html`

## Data yang wajib dipastikan oleh pemilik sebelum publikasi
- [x] Nama owner/pengelola yang diberikan pemilik: RIZKI SAPUTRA.
- [x] Alamat operasional/konter/kantor dan tempat pengelolaan layanan diberikan pemilik: GLP Sulu Timur, Jalan Rel Kereta Api, Dusun Bahrul Ulum, Kecamatan Dewantara, Kabupaten Aceh Utara, Aceh, Indonesia.
- [x] Bentuk usaha saat ini dikonfirmasi pemilik: dikelola sendiri/perseorangan oleh RIZKI SAPUTRA; belum berbentuk CV/PT.
- [ ] Konfirmasi apakah alamat operasional juga merupakan alamat korespondensi resmi.
- [ ] Jika kelak berubah menjadi CV/PT, perbarui identitas pengelola, dokumen kebijakan, informasi kontak, dan data akun/developer terkait sebelum perubahan diberlakukan. Jangan menyebutnya alamat server hosting.
- [x] Kontak privasi/pengaduan publik diberikan pemilik: nurizmacell@gmail.com (pastikan inbox aktif dan dipantau).
- [ ] Retensi aktual per kategori data: akun, dokumen KTP/selfie, bukti transfer, tiket bantuan, log teknis, dan catatan transaksi. Cocokkan dengan konfigurasi penyimpanan dan kewajiban hukum.
- [ ] Nama seluruh prosesor/pemasok aktual, lokasi pemrosesan, dan kategori data yang mereka terima. Hapus penyedia yang tidak digunakan dan tambahkan yang belum tercantum.
- [ ] SLA penanganan pengaduan dan refund yang benar-benar dapat dipenuhi.
- [ ] Prosedur final untuk saldo tersisa, komisi, deposit tertunda, dan penghapusan dokumen saat akun dihapus.

## Google Play Console — deklarasi terpisah dari dokumen website
- [ ] Data Safety: deklarasikan seluruh data yang benar-benar dikumpulkan/dibagikan, tujuan, enkripsi saat transit, penghapusan, dan penyedia pihak ketiga. Cocokkan dengan SDK, API, Worker, dan alur KTP.
- [ ] Account deletion: isi URL penghapusan akun dan verifikasi permintaan dari aplikasi serta website; uji OTP, status antrean admin, penghapusan file Drive, anonimisasi, serta pengecualian retensi ledger.
- [ ] App access: sediakan kredensial akun demo permanen, instruksi akses reviewer, dan pastikan semua fitur yang dinyatakan tersedia dapat ditinjau. Akun demo harus read-only dan tidak boleh memalsukan transaksi.
- [ ] Financial features declaration: laporkan secara akurat saldo internal, deposit via transfer bank, pembayaran tagihan/produk, komisi/referral, serta fungsi penarikan/penukaran jika tersedia.
- [ ] Content rating, target audience, ads declaration, store listing, screenshot, dan deklarasi permissions.
- [ ] Target API dan persyaratan testing akun developer sesuai status akun Play Console.

## Keputusan kebijakan pembayaran — BLOKIR SEBELUM PENGAJUAN
- [ ] Tinjau setiap kategori produk dan alur pembayaran terhadap Google Play Payments policy. Pulsa/paket telekomunikasi dapat diperlakukan berbeda dari item digital seperti diamond/game currency, voucher digital, atau konten digital.
- [x] Pemilik memilih memakai fitur aktif/nonaktif kategori yang sudah tersedia di panel. Tidak ada perubahan fitur, slug, ikon, urutan, database, atau API kategori yang diperlukan untuk keputusan ini.
- [ ] Sebelum rilis ke jalur Google Play, Super Admin menonaktifkan kategori diamond/game/voucher yang belum memenuhi persyaratan pembayaran. Produk dan kategori tetap tersimpan di database/panel; tidak dihapus.
- [ ] Kategori yang dinonaktifkan harus tidak tampil dan transaksi harus ditolak oleh API. Verifikasi perilaku aktual sebelum rilis.
- [ ] Jangan mengaktifkan kembali kategori digital tersebut pada versi/jalur Google Play sampai metode pembayaran memenuhi kebijakan Google Play atau program alternatif yang memenuhi syarat telah diikuti.
- [ ] Transfer bank untuk mengisi saldo tidak otomatis mengecualikan pembelian barang digital dari kewajiban Play Billing. Tinjau model pembayaran dan persyaratan program alternatif sebelum memilih model.

## Uji sebelum rilis
- [ ] Buka seluruh URL publik melalui browser tanpa login dan pastikan HTTPS, respons sukses, tampilan mobile, serta tautan silang berfungsi.
- [ ] Jalankan penghapusan akun end-to-end dengan akun uji dan pastikan saldo/komisi/transaksi tertunda ditangani sesuai kebijakan.
- [ ] Cocokkan dokumen dengan perilaku aplikasi, backend, panel admin, pemasok, dan Data Safety.
- [ ] Pastikan semua pemeriksaan CI lulus dan lakukan pengujian manual pada perangkat.
- [ ] Jangan deploy produksi atau membuat AAB hanya karena dokumen sudah ditulis. AAB tetap hanya dibuat setelah pemilik menyatakan APK final.

## Catatan
Dokumen kebijakan yang ditulis tidak otomatis membuktikan kepatuhan hukum, izin usaha, kelayakan pembayaran, atau persetujuan Google Play. Isi harus diperiksa oleh pengelola dan, untuk model saldo/pembayaran, penasihat hukum/kepatuhan yang memahami aturan Indonesia serta kebijakan Google Play terbaru.
