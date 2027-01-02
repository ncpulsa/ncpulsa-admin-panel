# Setup relay Otomax NcPulsa

File yang perlu di-upload:
- `otomax-relay.php` — endpoint relay.
- `config-otomax.php` — konfigurasi secret relay.

## Upload
Upload kedua file sebagai file baru ke folder yang sama di hosting `ncpulsa.my.id` (biasanya `public_html`). Jangan menimpa, menghapus, atau mengubah `digiflazz-relay.php`.

**Penting:** file konfigurasi berisi secret. Cara paling aman adalah menyimpan `config-otomax.php` di luar folder publik dan mengubah path `$configFile` di relay agar menunjuk ke lokasi tersebut. Jika hosting hanya memungkinkan penyimpanan di `public_html`, file memiliki pemeriksaan agar tidak dapat dibuka langsung melalui URL, tetapi perlindungan ini bergantung pada PHP berjalan normal. Jangan gunakan hosting yang menayangkan source PHP sebagai teks.

## Isi secret
Buka `config-otomax.php` dan ganti nilai placeholder:

`GANTI_DENGAN_SECRET_ACAK_MINIMAL_32_KARAKTER`

dengan secret acak minimal 32 karakter. Jangan kirim secret ke chat, jangan masukkan ke Git, URL, frontend, atau log. Gunakan nilai secret yang sama sebagai Worker secret `OTOMAX_RELAY_SECRET`.

Header request yang diperiksa relay adalah `X-NcPulsa-Otomax-Key`, yang dibaca PHP melalui `HTTP_X_NCPULSA_OTOMAX_KEY`. Nama variabel header itu bukan nama secret.

## IP Center
Alamat IP Center saat ini: `http://apirakan.com:9000/`. Hostname tersebut menjadi default di panel. Relay hanya menerima hostname `apirakan.com` atau IPv4 publik pada port `9000`, dengan protokol HTTP. Jangan gunakan IP sender yang tidak berkaitan.

## Persyaratan hosting
1. PHP 7.4 atau lebih baru.
2. Ekstensi PHP cURL aktif.
3. HTTPS aktif untuk URL relay dari Worker ke hosting.
4. Hosting mengizinkan koneksi outbound TCP ke `apirakan.com:9000`.
5. Provider hosting mengonfirmasi IPv4 outbound publik yang statis dan koneksi TCP 9000.

Otomax hanya menerima HTTP. Kredensial dan data transaksi pada jalur hosting → Otomax tidak terenkripsi; pahami risiko ini sebelum mengaktifkan transaksi sungguhan.

## Endpoint
Relay hanya menerima POST JSON dan header `X-NcPulsa-Otomax-Key`. Action:
- `transaction`: meneruskan request `trx` dengan mode SIGN atau PIN/password.
- `balance`: meneruskan request `balance`.
- `status`: meneruskan pemeriksaan status transaksi melalui `trx?check=1&refID=...` dengan autentikasi yang sama.

Pemeriksaan status hanya membaca status REFID yang sudah ada; tidak mengirim transaksi baru. Respons yang tidak cocok dengan pola tetap berstatus belum diketahui, bukan otomatis gagal.

Endpoint status menggunakan pola standar OtomaX `trx` dengan parameter `check=1` dan REFID. Fitur ini harus diuji terlebih dahulu terhadap versi/server provider yang digunakan. Belum ada polling otomatis; pemeriksaan dilakukan manual dari panel. Jika hasil transaksi tidak pasti karena timeout, periksa status dengan REFID yang sama dan jangan mengirim ulang dengan REFID baru secara membabi buta.


## Impor pricelist
Panel menyediakan impor manual dari teks CSV/TSV dengan kolom `SKU,HargaModal`. Sistem melakukan preview dan mencocokkan SKU hanya ke `otomax_product_mappings`. Saat diterapkan, hanya `cost_price` yang diperbarui. Harga jual, status produk, SKU Digiflazz, dan katalog provider lain tidak disentuh. SKU yang tidak ditemukan dilaporkan; baris dengan modal di atas harga jual ditandai sebagai peringatan margin. Tidak ada endpoint pricelist otomatis yang diasumsikan karena format endpoint harga khusus provider belum diverifikasi.
