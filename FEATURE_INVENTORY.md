# Feature Inventory NcPulsa

> **Status awal: INVENTARIS BELUM LENGKAP.** Dokumen ini adalah kerangka dan snapshot awal berdasarkan fitur yang telah diketahui. Jangan menganggap daftar ini sebagai audit menyeluruh. Sebelum rilis kode berikutnya, lakukan audit repository, route, database, konfigurasi, dan produksi untuk melengkapi ID serta status setiap fitur.

## Aturan pemeliharaan
- Setiap fitur harus memiliki ID stabil (contoh `ADM-NAV-001`, `API-DIGI-001`).
- Catat nama, lokasi (menu/route/endpoint), role/permission, dependensi, dan langkah tes.
- Status hanya: `ADA - BELUM DIUJI`, `LULUS`, `GAGAL`, atau `DINONAKTIFKAN DENGAN IZIN`.
- Jangan mengubah status menjadi LULUS tanpa bukti tes.
- Hapus entri hanya jika pengguna menyetujui penghapusan dan dampak/dependensinya sudah diperiksa.
- Inventaris mencakup fitur tersembunyi, API, cron/scheduled jobs, integrasi, migrasi, dan pengaturan—bukan hanya menu yang terlihat.

## Snapshot fitur yang sudah diketahui (perlu verifikasi kode dan produksi)

| ID | Area | Fitur/komponen yang diketahui | Status awal |
|---|---|---|---|
| ADM-CORE-001 | Admin Panel | Login, session, dan role/permission admin | ADA - BELUM DIUJI |
| ADM-DASH-001 | Dashboard | Ringkasan dashboard dan metrik | ADA - BELUM DIUJI |
| ADM-DEP-001 | Deposit | Pengelolaan deposit member dan status deposit | ADA - BELUM DIUJI |
| ADM-DIGI-001 | Digiflazz | Halaman Deposit Digiflazz Buyer dan alur tiket | ADA - BELUM DIUJI |
| ADM-PAY-001 | Pembayaran | Pengaturan QRIS, rekening, dan e-wallet | ADA - BELUM DIUJI |
| ADM-MEMBER-001 | Member | Pengelolaan akun/member dan tindakan akun | ADA - BELUM DIUJI |
| ADM-CHAT-001 | Live Chat | Pengelolaan percakapan dan status chat | ADA - BELUM DIUJI |
| ADM-OTP-001 | OTP | Pengaturan/pengiriman WhatsApp OTP dan provider | ADA - BELUM DIUJI |
| API-MEMBER-001 | API | Endpoint autentikasi dan layanan member | ADA - BELUM DIUJI |
| API-DIGI-001 | API | Integrasi Digiflazz, relay, dan webhook | ADA - BELUM DIUJI |
| API-PRICE-001 | API | Snapshot harga provider dan pemeriksaan margin | ADA - BELUM DIUJI |\n| API-CATALOG-001 | API | Snapshot katalog Digiflazz terjadwal dan impor manual dari cache segar | ADA - BELUM DIUJI |
| DATA-D1-001 | Database | Cloudflare D1, schema, dan migration | ADA - BELUM DIUJI |
| INT-DRIVE-001 | Integrasi | Penyimpanan dokumen KTP/verifikasi melalui Google Drive | ADA - BELUM DIUJI |
| DEPLOY-PAGES-001 | Deployment | Cloudflare Pages Admin Panel | ADA - BELUM DIUJI |
| DEPLOY-WORKER-001 | Deployment | Cloudflare Worker API | ADA - BELUM DIUJI |

## Area audit yang wajib dilengkapi
- Semua menu, sub-menu, halaman, route, modal, popup, tombol, form, filter, pencarian, pagination, dan ekspor.
- Semua endpoint API (method, path, auth, permission, request/response, konsumen).
- Semua tabel D1, migration, index, trigger, scheduled job, dan aturan retensi.
- Semua provider, webhook, relay, secrets/binding (nama saja; jangan pernah mencatat nilai rahasia).
- Semua role, permission, fallback, dan pembatasan akses.
- Semua alur member/Admin, transaksi, deposit, pembayaran, refund, dan notifikasi.
- Seluruh aplikasi Android/APK dan workflow build/release yang terpisah dari versi Admin Panel.

## Template entri fitur lengkap
| Field | Isi |
|---|---|
| ID stabil | ... |
| Nama fitur | ... |
| Lokasi | menu / route / endpoint |
| Role/permission | ... |
| Dependensi | ... |
| Tes otomatis/manual | ... |
| Status dan bukti | ADA - BELUM DIUJI / LULUS / GAGAL / DINONAKTIFKAN DENGAN IZIN |
| Versi terakhir diverifikasi | ... |
