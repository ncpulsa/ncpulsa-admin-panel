# Audit Performa Katalog Android NcPulsa

## Tujuan
Membuat pengalaman katalog prabayar dan pascabayar terasa cepat, ringan, dan konsisten pada berbagai perangkat, dengan SERPAY sebagai acuan pengalaman pengguna. Implementasi harus tetap memakai backend NcPulsa dan tidak mengubah keamanan atau jalur transaksi Digiflazz.

## Temuan dari kode saat audit

### 1. Katalog Android
- Aplikasi memanaskan (warm-load) katalog saat HomeScreen dibuka, sehingga pengguna tidak perlu menunggu request baru setiap kali membuka kategori.
- Katalog utama diambil melalui endpoint member `GET /api/member/products`.
- Cache lokal disimpan terenkripsi menggunakan AES-GCM dengan kunci Android Keystore. Cache diikat ke fingerprint token sesi, bukan menyimpan token mentah.
- Cache dianggap segar selama kurang dari lima menit. Saat cache segar, aplikasi dapat menampilkan produk tanpa request katalog baru.
- Refresh berkala berjalan setiap lima menit.
- Cache katalog utama mengecualikan kategori Omni Pascabayar. Omni memiliki jalur pengambilan katalog terpisah dan belum memakai cache lokal.
- Filter kategori, pengurutan nominal, pengelompokan provider, dan pembuatan presentasi kartu produk dikerjakan melalui coroutine pada Dispatchers.Default.

### 2. Jaringan Android
- `ApiClient.kt` saat ini memakai `HttpURLConnection`, timeout koneksi 15 detik dan timeout baca 20 detik.
- Belum ada Retrofit/OkHttp client yang dideklarasikan sebagai dependency Android.
- Perlu evaluasi penggunaan satu HTTP client yang dapat dipakai ulang, connection pooling, gzip, dan timeout yang sesuai. Perubahan ini harus diuji agar autentikasi, error handling, dan semua endpoint tetap kompatibel.

### 3. Backend katalog
- Endpoint member mengirim seluruh produk aktif yang memenuhi syarat dalam satu respons, mencakup prabayar dan pascabayar.
- Harga jual dihitung per member berdasarkan override harga, aturan markup, dan harga produk.
- Query harga saat ini memakai sejumlah correlated subquery untuk memilih aturan markup. Pola ini berpotensi menambah pekerjaan database saat jumlah produk dan aturan harga bertambah.
- Endpoint mengembalikan `Cache-Control: private, no-store`; validasi harga transaksi tetap dilakukan ulang di backend.
- Endpoint versi katalog tersedia, tetapi alur Android saat ini sengaja tidak memanggilnya saat cache segar dan memakai TTL lokal lima menit.

### 4. Jalur transaksi
- Prabayar tetap dikirim ke endpoint transaksi member, lalu backend memvalidasi harga, saldo, idempotency key, dan memanggil Digiflazz.
- Pascabayar memakai inquiry, menyimpan hasil inquiry, lalu pembayaran eksplisit setelah pengguna meninjau tagihan.
- Katalog hanya untuk tampilan. Harga dan kelayakan transaksi tetap harus diverifikasi backend; cache tidak boleh dipakai untuk memutuskan transaksi.
- Optimasi katalog tidak boleh memanggil provider untuk setiap pembukaan kategori dan tidak boleh mengubah jalur pembelian atau settlement.

## Prioritas optimasi yang disarankan

1. **Samakan cache semua katalog**, termasuk Omni Pascabayar, dengan invalidasi yang jelas saat katalog berubah. Untuk layanan yang memang membutuhkan data live, pertahankan endpoint live sebagai fallback.
2. **Optimalkan query harga member** dengan menghitung aturan harga efektif satu kali per produk/member, sambil mempertahankan prioritas aturan dan hasil harga yang sama persis.
3. **Kurangi payload katalog** dengan hanya mengirim field yang dipakai aplikasi dan mempertimbangkan pemisahan katalog per kategori atau pagination bila hasil uji menunjukkan payload besar. Jangan menambah banyak request kecil yang justru membuat kategori lambat.
4. **Gunakan HTTP client bersama** dengan connection pooling dan kompresi respons, lalu ukur waktu request dan ukuran payload.
5. **Tampilkan cache lebih dahulu** dan perbarui di belakang layar; jangan mengosongkan daftar saat refresh berlangsung.
6. **Rapikan UI katalog** agar kategori, input tujuan, pilihan provider, dan daftar produk mengikuti alur yang konsisten dan cepat. UI dapat mengadopsi pola navigasi/panel SERPAY, tetapi tidak menyalin kode proprietary, logo, atau aset milik SERPAY.
7. **Uji kinerja** pada perangkat kelas rendah dan layar kecil, termasuk kondisi cache dingin, cache hangat, jaringan lambat, dan katalog besar.

## Batas bukti audit SERPAY
Pemeriksaan APK SERPAY hanya dapat menunjukkan komponen, endpoint, resource, dan pola implementasi yang tertanam dalam APK. Proses server-side, cache server, query database, dan jalur provider SERPAY tidak dapat dipastikan dari APK saja. Karena itu, SERPAY dipakai sebagai acuan pengalaman dan pola aplikasi yang terlihat, bukan klaim bahwa backend internalnya telah diketahui.

## Pengamanan dan syarat penerapan
- Jangan mengubah database D1 yang sudah ada atau menghapus riwayat transaksi.
- Jangan menyimpan API key/provider credential di APK.
- Jangan melewati backend NcPulsa atau menghubungi Digiflazz langsung dari aplikasi.
- Jangan mengubah idempotency, inquiry, pembayaran, settlement, refund, dan webhook.
- Setiap perubahan harus lolos typecheck/backend test dan build Android sebelum APK dibagikan.
- Catat hasil benchmark sebelum/sesudah: waktu sampai katalog terlihat, waktu sampai daftar produk siap, ukuran JSON, jumlah request, dan perilaku pada cache dingin/hangat.

## Status
Audit kode dan rancangan optimasi telah dicatat. Belum ada klaim bahwa optimasi performa tersebut sudah diterapkan atau bahwa hasilnya sudah terukur. Implementasi dilakukan bertahap agar tidak merusak jalur transaksi yang sudah ada.
