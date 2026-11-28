# Kebijakan Retensi Data NcPulsa

## Pembersihan otomatis

Worker menjalankan pembersihan terjadwal setiap 5 menit. Setiap tabel dibatasi maksimal 500 baris per eksekusi agar penghapusan tidak membebani D1.

| Data | Masa simpan | Perlakuan |
|---|---:|---|
| Percobaan login | 2 hari | Hapus otomatis |
| Pesan dan tiket bantuan | 30 hari | Isi pesan lama dihapus; tiket lama ikut dibersihkan |
| Log permintaan provider | 30 hari | Hapus otomatis |
| Log event transaksi teknis | 30 hari | Hapus otomatis |
| Log sinkronisasi provider | 30 hari | Hapus otomatis |
| Notifikasi dalam aplikasi | 90 hari | Hapus otomatis |
| Payload callback provider | 90 hari | Hapus otomatis |
| Log aktivitas admin | 180 hari | Hapus otomatis |

## Data keuangan yang tidak dihapus otomatis

Tabel `transactions`, `deposits`, `wallet_ledger`, `commissions`, `commission_withdrawals`, `payment_transactions`, dan `transaction_status_history` dipertahankan. Data tersebut berhubungan dengan saldo, bukti pembayaran, refund, komisi, rekonsiliasi, dan pemeriksaan keuangan.

Sebelum menerapkan penghapusan transaksi keuangan setelah 12 bulan, harus tersedia arsip eksternal yang teruji (ekspor lengkap, terenkripsi, dapat dipulihkan, dan diverifikasi). Arsip harus mempertahankan relasi dan referensi antarcatatan. Sampai mekanisme arsip tersebut tersedia, data keuangan tidak boleh dipangkas otomatis. Database aktif juga tidak boleh dianggap sebagai arsip 10 tahun yang memadai tanpa kebijakan backup dan pemulihan yang teruji.

## Batasan

Pembersihan ini tidak menghapus akun member, saldo wallet, produk, konfigurasi provider, atau transaksi yang masih pending. Penghapusan berjalan bertahap dan hanya menyentuh tabel log/non-keuangan yang disebutkan di atas.
