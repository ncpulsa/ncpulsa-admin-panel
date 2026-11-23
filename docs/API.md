# API Ringkas
Semua route menggunakan base `/api`. Kecuali login/bootstrap dan callback Otomax, route memerlukan cookie session HttpOnly.

| Method | Path | Fungsi |
|---|---|---|
| POST | `/auth/bootstrap` | Bootstrap satu kali Super Admin |
| POST | `/auth/login`, POST `/auth/logout`, GET `/auth/me` | Sesi admin |
| GET | `/dashboard` | Ringkasan D1 |
| GET/POST | `/products` | Daftar dan tambah produk lokal |
| PATCH/DELETE | `/products/:id` | Ubah/arsip produk lokal |
| GET/POST | `/categories` | Daftar/tambah kategori |
| PATCH | `/categories/:id` | Ubah kategori |
| GET/POST | `/provider/catalog/credentials` | Status dan simpan username/API Key katalog Production terenkripsi (hanya price-list) |\n| POST | `/provider/catalog/sync` | Impor katalog prabayar dan pascabayar dari API price-list Production ke D1 |\n| GET | `/provider/catalog/logs` | Riwayat sinkronisasi katalog |\n| GET | `/provider/otomax/credentials` | Status kredensial Otomax Production (tanpa nilai rahasia) |
| POST | `/provider/otomax/credentials` | Simpan ID, User, PIN dan Password Otomax Production |
| GET | `/provider/otomax/balance` | Saldo terakhir yang dilaporkan dalam respons Otomax; bukan live balance |
| GET | `/provider/otomax/logs` | Log request Otomax |
| GET | `/provider/otomax/callback` | Callback status transaksi Otomax |
| GET | `/member/products` | Katalog lokal untuk aplikasi pelanggan |
| POST | `/member/transactions` | Pembelian prabayar melalui Otomax |
| POST | `/member/postpaid/inquiry` | Inquiry tagihan melalui Otomax |
| POST | `/member/postpaid/inquiries/:id/pay` | Pembayaran pascabayar melalui Otomax |
| POST | `/member/transactions/:id/check` | Rekonsiliasi status Otomax dengan ref yang sama |

## Provider tunggal

NcPulsa memakai Otomax Buyer Production untuk seluruh transaksi. Digiflazz Buyer API langsung hanya digunakan untuk membaca katalog melalui endpoint Price List Production. Tidak ada endpoint saldo atau transaksi Digiflazz langsung; seluruh transaksi pelanggan tetap Otomax.

Katalog disajikan dari database lokal NcPulsa. Dokumentasi Otomax Buyer tidak menyediakan endpoint daftar harga/katalog. Admin dapat menjalankan sinkronisasi katalog prabayar dan pascabayar melalui `/provider/catalog/sync`. Sinkronisasi memakai username/API Key Buyer Production, mengenkripsi API Key, dan memetakan `buyer_sku_code` ke `provider_sku`. Pastikan SKU katalog sama dengan kode produk Otomax agar transaksi tetap diproses melalui Otomax. Sinkronisasi dibatasi maksimal sekali setiap 5 menit.

Saldo provider ditampilkan dari field saldo yang disertakan pada respons transaksi atau inquiry terakhir. Otomax Buyer tidak mendokumentasikan endpoint cek saldo mandiri, sehingga UI tidak boleh menyebut saldo tersebut sebagai pemeriksaan live.

## Keamanan transaksi

- Kredensial Otomax dienkripsi di D1; browser tidak pernah menerima PIN/password.
- Request transaksi dikirim melalui relay HTTPS dengan `testing=false`.
- Pembelian, inquiry dan pembayaran ditolak sebelum debit wallet jika `OTOMAX_PRODUCTION_ENABLED` bukan `true`.
- Relay tetap memiliki pengunci kedua `$NCPULSA_RELAY_ALLOW_PRODUCTION`; jangan dibuka sebelum saldo, whitelist IP, callback, dan kredensial diverifikasi.
- Status transaksi hanya berubah menjadi sukses/gagal dari respons tegas atau callback Otomax yang lolos validasi. Timeout/format tak dikenal tetap pending.
- Cek status menggunakan `idtrx` sama; beri jeda minimal satu menit dan jangan cek transaksi lebih dari 90 hari.

Response error memakai `{ "error": "message" }`. List memakai `{ "items": [], "limit": n, "offset": n }`.
