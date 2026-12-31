# Setup relay Otomax NcPulsa

File relay: `hosting/otomax-relay.php`

## Penting sebelum upload
- Upload sebagai file baru bernama `otomax-relay.php` pada hosting `ncpulsa.my.id`.
- Jangan menimpa, menghapus, atau mengubah `digiflazz-relay.php`.
- Jangan upload sebelum provider hosting mengonfirmasi IPv4 outbound publik yang tetap (static), serta koneksi keluar ke `apirakan.com:9000` diizinkan.
- Otomax hanya menerima HTTP. Kredensial dan data transaksi pada jalur hosting → Otomax tidak terenkripsi; pahami risiko ini sebelum mengaktifkan transaksi sungguhan.

## IP Center

Alamat IP Center yang digunakan saat ini:

`http://apirakan.com:9000/`

Hostname ini menjadi alamat tujuan default di panel. Jika suatu saat provider mengganti alamat IP di belakang hostname tersebut, NcPulsa tidak perlu diubah selama hostname dan port tetap sama. Jika provider secara resmi memberikan hostname atau alamat tujuan pengganti, Super Admin/Developer dapat memperbarui kolom IP Center di panel sesuai informasi terbaru dari provider.

Untuk keamanan, relay hanya menerima hostname `apirakan.com` atau IPv4 publik pada port `9000`, dengan protokol HTTP. URL bebas, domain lain, path tambahan, dan redirect tidak diizinkan.

## Persyaratan hosting
1. PHP 7.4 atau lebih baru.
2. Ekstensi PHP cURL aktif.
3. HTTPS aktif untuk URL relay dari Worker ke hosting.
4. Hosting mengizinkan koneksi outbound TCP ke `apirakan.com:9000`.
5. Cara menyetel environment variable PHP tersedia.

## Secret relay
Buat secret acak minimal 32 karakter. Simpan sebagai environment variable PHP:

`OTOMAX_RELAY_SECRET`

Secret yang sama nantinya disimpan sebagai Worker secret bernama `OTOMAX_RELAY_SECRET`. Jangan taruh secret di Git, source frontend, URL, atau log. Jika panel hosting tidak mendukung environment variable PHP, minta provider hosting memberi cara konfigurasi secret di luar direktori publik sebelum upload; jangan menaruh file secret di web root.

## Verifikasi sebelum whitelist
Minta provider hosting memberikan:
- IPv4 outbound publik (bukan IP domain, nameserver, IP Cloudflare, atau IP HP).
- Konfirmasi IP tersebut statis/tidak berubah.
- Konfirmasi outbound TCP ke `apirakan.com:9000` diperbolehkan.

Berikan hanya IPv4 outbound statis tersebut kepada Otomax untuk whitelist. Jangan gunakan daftar IP Cloudflare bersama.

## Endpoint yang tersedia
Relay hanya menerima POST JSON dan header `X-NcPulsa-Otomax-Key`. Alamat IP Center diteruskan dari pengaturan panel, lalu divalidasi ulang di relay. Action yang diizinkan saat ini:
- `transaction`: meneruskan request `trx` dengan mode SIGN atau PIN/password.
- `balance`: meneruskan request `balance`.

Relay tidak menyediakan status-check/polling karena format endpoint cek status Otomax belum dikonfirmasi. Jangan mengulang request transaksi dengan refID yang sama untuk menebak status: itu berisiko mengirim transaksi ulang. Tambahkan polling hanya setelah Otomax memberikan endpoint dan parameter status-check yang resmi.

Relay tidak menyediakan proxy URL bebas, tidak mengikuti redirect, tidak menulis kredensial ke log, dan hanya meneruskan ke host API Otomax yang ditetapkan di kode.
