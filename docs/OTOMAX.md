# Integrasi Otomax Buyer NcPulsa

## Satu jalur provider

NcPulsa memakai Otomax Buyer Production untuk transaksi prabayar, inquiry pascabayar, pembayaran pascabayar, pemeriksaan status, dan callback. Digiflazz Buyer API tidak digunakan untuk transaksi pelanggan. Satu pengecualian yang dibatasi adalah endpoint Price List Production untuk impor katalog; endpoint transaksi, saldo, dan inquiry Digiflazz langsung tidak digunakan.

Endpoint transaksi Otomax Buyer yang didokumentasikan provider:

`https://api.digiflazz.com/v1/buyer/otomax/transaction`

Ini adalah protokol Otomax Buyer (ID, PIN, User, Password, kodeproduk, tujuan, idtrx), bukan endpoint JSON Buyer API langsung dengan username/API Key dan signature MD5.

## Kredensial

- ID Mitra Otomax
- User Otomax
- Production PIN
- Production Password

Kredensial disimpan terenkripsi pada tabel `provider_settings`. Browser tidak menerima nilai PIN/password setelah penyimpanan.

## Relay dan pengaman

- Worker `NCPULSA_RELAY_URL` harus menunjuk ke relay PHP HTTPS.
- Worker `NCPULSA_RELAY_SECRET` harus cocok dengan secret relay.
- Request relay mengirim `testing=false`.
- Worker gate `OTOMAX_PRODUCTION_ENABLED` harus bernilai `true` agar member dapat membeli atau melakukan inquiry/pembayaran.
- Relay gate `$NCPULSA_RELAY_ALLOW_PRODUCTION` tetap menjadi pengunci kedua.
- Jangan membuka kedua gate sebelum saldo provider, kredensial, IP Production, callback, dan rekonsiliasi diuji.

## Katalog produk

Dokumentasi resmi Otomax Buyer menjelaskan request transaksi melalui satu endpoint; tidak ada endpoint daftar harga/produk atau katalog otomatis pada protokol Otomax Buyer.

Karena itu:
1. Katalog yang ditampilkan NcPulsa berasal dari tabel `products` dan `categories` di D1.
2. Produk harus dimasukkan atau diimpor dari data/ekspor katalog yang disediakan sistem Otomax milik akun Anda.
3. `provider_sku` harus sama persis dengan kode produk Otomax.
4. Jangan menghidupkan kembali Buyer Price List API langsung hanya untuk mengambil katalog.

## Saldo provider

Dokumentasi Otomax Buyer tidak mendokumentasikan endpoint cek saldo mandiri. Respons transaksi dan inquiry dapat menyertakan `SISA SALDO` atau `Saldo=`. NcPulsa mengekstrak nilai tersebut dan menampilkan saldo terakhir beserta waktu respons.

Nilai ini **bukan live balance**. Jika belum ada respons yang membawa saldo, UI menampilkan belum tersedia; tidak ada transaksi dummy yang dibuat hanya untuk memperbarui angka.

## Transaksi dan status

- Prabayar: kode SKU, nomor tujuan, ID transaksi unik.
- Pascabayar inquiry: `jenis=5`, `version=2`.
- Pascabayar payment: `jenis=6`, hanya setelah inquiry sukses dan masih pada hari yang sama.
- Status pending dicek dengan mengirim ulang ID transaksi yang sama. Beri jeda minimal satu menit dan jangan cek transaksi lebih dari 90 hari.
- Respons timeout/ambigu tetap pending. Jangan refund sebelum status provider terverifikasi.
- Callback Otomax menggunakan HTTP GET dengan `serverid`, `clientid`, `statuscode`, `kp`, `msisdn`, `sn`, dan `msg`; NcPulsa mencocokkan `clientid` ke `provider_ref`, lalu memvalidasi SKU dan nomor tujuan.
- Endpoint callback mendukung URL dasar tanpa parameter tambahan, mengikuti pola URL langsung seperti `https://domain/callback/transaction/prabayar`, dengan syarat autentikasi sumber dikonfigurasi.
- Mode URL dasar: jika `OTOMAX_CALLBACK_TOKEN` tidak diatur/kurang dari 32 karakter, `OTOMAX_CALLBACK_IPS` wajib berisi IP sumber callback yang telah diverifikasi. Jika token minimal 32 karakter diatur, parameter URL `token` wajib dikirim; jika whitelist IP juga diatur, kedua pemeriksaan berlaku.
- Jangan mengisi `OTOMAX_CALLBACK_IPS` dengan tebakan. Dokumentasi resmi Otomax Buyer menyebut IP Digiflazz `52.74.250.133` untuk di-whitelist di sistem mitra. Gunakan nilai tersebut pada `OTOMAX_CALLBACK_IPS`, lalu verifikasi melalui uji Development bahwa Cloudflare Worker menerima callback dari IP itu sebelum Production.
- Endpoint menolak callback dengan HTTP 503 jika token dan whitelist IP sama-sama belum dikonfigurasi.
- Settlement dilakukan secara kondisional hanya saat transaksi masih `pending`; refund gagal dan notifikasi mengikuti settlement satu kali. Callback dicatat setelah settlement agar retry provider tidak dibuang sebagai duplikat bila proses settlement sebelumnya gagal.

## Dokumentasi resmi

- [Persiapan Otomax Buyer](https://developer.digiflazz.com/otomax/buyer/persiapan/)
- [Request transaksi Otomax Buyer](https://developer.digiflazz.com/otomax/buyer/request/)
- [Inquiry pascabayar v2](https://developer.digiflazz.com/otomax/buyer/cek-tagihan-2/)
- [Pembayaran pascabayar v2](https://developer.digiflazz.com/otomax/buyer/bayar-tagihan-2/)
- [Callback/report Otomax](https://developer.digiflazz.com/otomax/buyer/callback/)
