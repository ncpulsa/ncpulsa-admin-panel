# Matriks status fitur — Otomax-only provider

## Arsitektur provider
- Otomax Buyer Production adalah satu-satunya jalur provider untuk transaksi prabayar, inquiry pascabayar, pembayaran tagihan, cek status, dan callback.
- API Buyer langsung dibatasi hanya untuk membaca Price List Production (prabayar dan pascabayar). Tidak ada endpoint saldo, transaksi prabayar/pascabayar, atau webhook Digiflazz langsung.
- Request Otomax berjalan melalui relay HTTPS dengan `testing=false`; PIN/password disimpan terenkripsi di D1.
- Callback Otomax GET memakai token dan allowlist IP yang dikonfigurasi, deduplikasi callback, pencocokan SKU/tujuan, status history, refund satu kali, dan komisi satu kali.
- Production gate `OTOMAX_PRODUCTION_ENABLED` tertutup secara default; relay juga memiliki pengunci Production terpisah.

## Batasan yang wajib diketahui
- Sinkronisasi katalog otomatis tersedia melalui endpoint Price List Production; hanya membaca katalog, bukan memproses transaksi. Kredensial API Key disimpan terenkripsi dan batas pemanggilan katalog maksimal sekali setiap 5 menit. Seluruh pembelian tetap melalui Otomax.
- Otomax Buyer tidak menyediakan endpoint cek saldo mandiri yang terdokumentasi. UI menampilkan saldo terakhir yang disertakan dalam respons transaksi/inquiry, beserta waktu pengamatan; itu bukan saldo live.
- Portal member, wallet, transaksi prabayar/pascabayar, dan status order memakai endpoint backend yang ada; build/integration test lengkap tetap harus dijalankan sebelum menerima transaksi pelanggan.
- Payment gateway QRIS/VA belum diintegrasikan.
- Sinkronisasi status pending terjadwal belum diaktifkan. Jangan polling kurang dari 1 menit atau transaksi lebih dari 90 hari.
- RBAC belum diaudit menyeluruh; gunakan Super Admin sampai audit permission selesai.
- Callback Otomax tidak mencantumkan HMAC/signature pada dokumentasi yang diperiksa; pengamanan bergantung pada token rahasia dan allowlist IP yang dikonfirmasi.

## Pengujian
- Parser Otomax prepaid dan pascabayar memiliki unit test.
- Parser saldo hanya membaca nilai yang benar-benar dilaporkan dalam respons Otomax; jika tidak ada, mengembalikan null.
- Build/typecheck/Vitest dan uji integrasi relay nyata harus lulus sebelum membuka Production.
- Tidak ada transaksi live yang dijalankan selama perubahan ini.

## Catatan keselamatan
Jangan membuka gate transaksi sampai saldo provider tersedia, relay production lock siap, whitelist IP/callback diverifikasi, dan seluruh pengujian staging lulus. Timeout atau respons ambigu harus tetap pending sampai rekonsiliasi; jangan melakukan refund otomatis berdasarkan dugaan.
