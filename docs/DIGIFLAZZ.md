# Integrasi Digiflazz: katalog API Buyer dan transaksi Otomax Buyer

Dokumentasi primer:
- Otomax Buyer request: https://developer.digiflazz.com/otomax/buyer/request/
- Otomax Buyer response: https://developer.digiflazz.com/otomax/buyer/response/
- Otomax callback/report: https://developer.digiflazz.com/otomax/buyer/callback/
- API Buyer daftar harga: https://developer.digiflazz.com/api/buyer/daftar-harga/
- Persiapan Otomax: https://developer.digiflazz.com/otomax/buyer/persiapan/

## A. Katalog produk (API Buyer Price List)

Endpoint resmi `POST https://api.digiflazz.com/v1/price-list`.
Request JSON:
- `cmd`: `prepaid` atau `pasca`
- `username`: username API Buyer
- `sign`: MD5 dari gabungan `username + apiKey + "pricelist"`
- Filter opsional: `code`, `category`, `brand`

Response produk berada pada `data[]`, dengan field seperti `product_name`, `category`, `brand`, `price`, `buyer_sku_code`, `buyer_product_status`, `seller_product_status`, `unlimited_stock`, `stock`, dan `desc`.

Worker Secrets katalog (berbeda dari Otomax):
- `DIGIFLAZZ_API_DEV_USERNAME`, `DIGIFLAZZ_API_DEV_KEY`
- `DIGIFLAZZ_API_PROD_USERNAME`, `DIGIFLAZZ_API_PROD_KEY`

Endpoint admin `POST /api/provider/digiflazz/sync` menerima `{ "mode": "development" }` atau production, optional `product_type: "prepaid"|"postpaid"`, `category`, `brand`, `code`. Sinkronisasi membuat kategori/produk yang belum ada dan memperbarui nama, brand, modal, status provider, stok, deskripsi, serta waktu sinkronisasi. Harga jual manual tidak ditimpa. Harga otomatis menggunakan aturan default jika tersedia; tanpa aturan default, harga otomatis sementara sama dengan harga modal (atur markup sebelum produk dijual).

## B. Transaksi (Otomax Buyer)

Endpoint `GET https://api.digiflazz.com/v1/buyer/otomax/transaction`.
Parameter wajib: `id`, `pin`, `user`, `pass`, `kodeproduk`, `tujuan`, `idtrx`. Opsional: `testing=true`, `hargamax`.

Worker Secrets transaksi:
- `DIGIFLAZZ_DEV_ID`, `DIGIFLAZZ_DEV_PIN`, `DIGIFLAZZ_DEV_USER`, `DIGIFLAZZ_DEV_PASS`
- `DIGIFLAZZ_PROD_ID`, `DIGIFLAZZ_PROD_PIN`, `DIGIFLAZZ_PROD_USER`, `DIGIFLAZZ_PROD_PASS`

Endpoint admin `POST /api/transactions/create` memerlukan `user_id`, `product_id`, `destination`, `idempotency_key` (12-100 karakter aman), dan `mode`. Worker menghitung harga akhir, memotong wallet, mencatat ledger, lalu mengirim request. Bila response eksplisit menyatakan `BERHASIL`/`GAGAL`, status diproses; response yang tidak jelas tetap pending agar tidak terjadi refund keliru.

Otomax memproses request sinkron. Status pending dicek dengan mengirim ulang transaksi memakai `idtrx` yang sama. Dokumentasi meminta jarak pemeriksaan minimal 1 menit dan melarang pengecekan transaksi lebih dari 90 hari karena dapat membuat transaksi baru. Jangan menambahkan polling agresif.

## C. Callback/report

Digiflazz mengirim callback HTTP GET dengan `serverid`, `clientid`, `statuscode` (1 sukses, 2 gagal), `kp`, `msisdn`, `sn`, `msg`. Route GET `/api/provider/digiflazz/callback` mencocokkan `clientid` ke `provider_ref`, menyimpan dedupe record, mengubah transaksi pending satu kali, menulis status history, refund satu kali jika gagal, dan membuat komisi upline satu kali jika sukses.

Set `DIGIFLAZZ_CALLBACK_IPS` hanya dengan IP sumber yang sudah dikonfirmasi dari Digiflazz. Dokumentasi persiapan Otomax menyebut IP Digiflazz `52.74.250.133`; pastikan ini memang alamat sumber callback untuk akun dan jalur Anda sebelum whitelist. Dokumentasi callback yang diperiksa tidak mencantumkan signature/HMAC. Jangan menganggap parameter query sebagai autentikasi kriptografis. `CALLBACK_SHARED_SECRET` hanya dipakai oleh endpoint POST callback-v2 dan jangan aktifkan untuk GET jika provider tidak dapat mengirim header tersebut.

## D. Batasan

Pengujian provider nyata membutuhkan kredensial Development dan IP egress Worker yang diizinkan provider. Jangan gunakan production sebelum callback dan proses rekonsiliasi diuji. Harga modal dapat berubah; pastikan margin default telah diatur sebelum produk dijual.
