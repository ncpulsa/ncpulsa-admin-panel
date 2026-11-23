# Instalasi
Panduan lengkap bahasa Indonesia ada di [`docs/INSTALL-ID.md`](docs/INSTALL-ID.md).

## Provider Otomax saja

Tidak ada lagi konfigurasi Digiflazz Buyer API langsung. NcPulsa menggunakan kredensial Otomax Buyer Production yang disimpan terenkripsi melalui menu **Pengaturan Provider**.

Worker harus memiliki:
- `NCPULSA_RELAY_URL` — URL HTTPS relay PHP di hosting Anda.
- `NCPULSA_RELAY_SECRET` — secret yang sama dengan konfigurasi relay.
- `OTOMAX_PRODUCTION_ENABLED` — tetap `false` sampai siap mengaktifkan transaksi.
- `OTOMAX_CALLBACK_TOKEN` dan `OTOMAX_CALLBACK_IPS` — pengamanan callback jika sudah dikonfirmasi.

Jangan mengaktifkan `OTOMAX_PRODUCTION_ENABLED=true` sebelum saldo provider tersedia dan pengunci relay `$NCPULSA_RELAY_ALLOW_PRODUCTION` juga sengaja dibuka.

## Katalog dan saldo

Otomax Buyer transaction endpoint tidak menyediakan API daftar produk/price list dan tidak menyediakan endpoint saldo mandiri. Katalog produk NcPulsa harus berasal dari file/data katalog yang tersedia di sistem Otomax dan dimasukkan ke database NcPulsa dengan SKU yang persis sama. Saldo yang tampil adalah saldo terakhir yang dilaporkan oleh respons transaksi/inquiry, bukan saldo live.
