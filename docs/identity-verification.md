# Verifikasi Identitas Member NcPulsa

## Ketentuan penyimpanan

- Foto KTP dan selfie diambil langsung melalui kamera aplikasi NcPulsa.
- Seluruh foto identitas disimpan sebagai file privat di Google Drive milik NcPulsa.
- Backend mengunggah dan mengambil file menggunakan Google Drive API; aplikasi Android tidak mengakses Drive secara langsung.
- D1 hanya menyimpan metadata pengajuan, HMAC NIK, empat digit terakhir NIK, status review, dan ID file Google Drive. D1 tidak menyimpan isi foto.
- Firebase Storage bukan bagian dari fitur verifikasi identitas dan tidak boleh dipakai sebagai tujuan upload, sumber download, fallback, atau URL foto.
- Firebase Authentication untuk login dan Firebase Cloud Messaging untuk notifikasi adalah layanan terpisah dan tidak menjadi tempat penyimpanan foto.

## Alur pengajuan

1. Member mengambil foto KTP dan selfie + KTP melalui kamera aplikasi. Tidak ada pemilih galeri.
2. Aplikasi mengompres foto JPEG dan mengirimkannya melalui sesi member NcPulsa yang terautentikasi.
3. Backend memvalidasi JPEG dan NIK, lalu mengunggah kedua foto ke folder privat Google Drive `NcPulsa - Verifikasi Identitas`.
4. Backend menyimpan ID file Drive dan metadata pengajuan ke D1. Status awal adalah `pending`.
5. Jika upload atau penyimpanan metadata gagal, pengajuan tidak dinyatakan berhasil; file Drive sementara yang berhasil dibuat dibersihkan oleh backend.
6. Pengajuan yang ditolak dapat diajukan ulang menggunakan NIK yang sama. Foto pengajuan sebelumnya yang berada di Google Drive dibersihkan setelah pengajuan baru berhasil disimpan.

## Review admin

- Halaman **Verifikasi Identitas** mengambil daftar pengajuan dari endpoint admin.
- Foto KTP dan selfie ditampilkan melalui endpoint proxy privat backend. Endpoint memeriksa sesi admin dan izin `users.manage`, lalu mengambil file dari Google Drive.
- Tidak ada akses publik atau URL download permanen yang diberikan ke browser.
- Admin memeriksa foto secara manual sebelum memilih **Setujui Premium** atau **Tolak**.
- Penolakan wajib disertai alasan. Status Premium tidak diberikan otomatis oleh OCR.
- Akses foto dan keputusan review dicatat pada audit log.

## Pengaturan Google Drive

- Hanya Super Admin yang dapat mengatur dan menghubungkan Google Drive.
- OAuth Client Secret dan refresh token disimpan terenkripsi di D1 dan tidak dikembalikan ke frontend.
- Worker menggunakan refresh token untuk memperoleh access token dan mengakses file privat.
- Jangan meminta member menghubungkan Google Drive atau memasukkan kredensial Google.

## Keamanan NIK

- NIK mentah tidak disimpan ke D1, log, audit log, analytics, atau pesan error.
- Backend menyimpan HMAC NIK dan hanya empat digit terakhir untuk tampilan admin.
- Secret HMAC minimal 32 karakter dan tidak boleh diganti setelah ada pengajuan identitas.
- Persetujuan identitas tetap merupakan keputusan manual admin.

## Batasan perubahan produksi

- Perubahan kode fitur ini tidak boleh menjalankan migrasi atau mengubah isi D1 tanpa persetujuan eksplisit.
- Jangan menghapus data pengajuan atau file Drive sebagai bagian dari pemulihan panel.
- File pengajuan yang sudah ada tetap diperlakukan sebagai file Google Drive; jangan mencoba mengakses layanan penyimpanan lain.
