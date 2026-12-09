# Verifikasi Identitas Member NcPulsa

## Status implementasi

Fondasi database, HMAC NIK, status member, review admin, dan entitlement produk sudah ada pada branch fitur. Pengajuan identitas belum boleh diaktifkan atau dipublikasikan sebagai fitur siap pakai.

## Aturan bisnis

- Status verifikasi identitas terpisah dari `users.level` (`user`, `reseller`, `agen`).
- Hanya status `approved` yang memperoleh entitlement Premium.
- Satu NIK hanya dapat terikat ke satu akun NcPulsa. Database menegakkan keunikan `nik_hash`.
- NIK mentah tidak boleh ditulis ke D1, log, audit log, analytics, maupun pesan error. Simpan HMAC dengan secret khusus dan hanya empat digit terakhir untuk tampilan admin.
- Produk hanya diwajibkan verifikasi jika `requires_identity_verification=1`; default tetap 0.
- Pemeriksaan entitlement wajib dilakukan server-side saat quote prabayar, inquiry pascabayar, dan pembayaran pascabayar.
- Penolakan admin wajib menyertakan alasan yang aman dan tidak boleh memuat NIK lengkap.

## Penyimpanan foto dan alur kamera yang wajib sebelum rilis

Firebase project aplikasi saat ini mengiklankan bucket `ncpulsa-a67f6.firebasestorage.app` di `google-services.json`. Namun SDK Storage, custom-token flow untuk sesi member NcPulsa, rules bucket, dan akses foto admin belum tersedia pada baseline repository ini.

Jangan mengunggah foto KTP menggunakan URL publik, Firebase download token permanen, atau aturan Storage yang membolehkan semua pengguna membaca semua file.

Implementasi berikut harus diselesaikan bersama:
1. Kamera depan aplikasi mengambil satu foto selfie sambil member memegang KTP; tidak menyediakan pemilih galeri/file.
2. Batasi tipe file ke JPEG/PNG, ukuran maksimum, dan validasi konten di server; jangan mempercayai nama file atau MIME dari klien.
3. Backend menerbitkan Firebase custom token berumur pendek setelah memvalidasi sesi member. UID Firebase harus dipetakan ke ID member yang tervalidasi.
4. Firebase Storage rules hanya mengizinkan UID tersebut menulis ke prefix miliknya sendiri dan melarang member membaca file milik akun lain.
5. Admin melihat foto melalui endpoint backend yang mengautentikasi izin `users.manage`; gunakan URL bertanda tangan singkat atau proxy privat, bukan URL publik.
6. Saat submit, backend memeriksa object key sesuai prefix akun, menghitung HMAC NIK, dan menyimpan metadata ke D1 dalam transaksi/operasi yang aman.
7. OCR hanya membantu ekstraksi dan review data. OCR bukan bukti keaslian KTP atau kecocokan Dukcapil.
8. Sediakan kebijakan retensi, penghapusan foto, audit akses, dan prosedur jika NIK terlanjur terkait akun yang salah.

## Fondasi autentikasi Firebase Storage

- Backend menyediakan `POST /api/member/identity-verification/storage-token`; endpoint hanya menerima sesi NcPulsa yang valid dan mengambil Firebase UID dari ID member hasil autentikasi server.
- Token Firebase custom berlaku 10 menit. Klien tidak boleh mengirim UID member sendiri atau menyimpan token ini secara permanen.
- `firebase.storage.rules` hanya mengizinkan pembuatan file JPEG maksimum 8 MiB di folder `identity-verifications/{memberId}/` milik UID yang sama. Akses baca, ubah, dan hapus dari klien ditolak.
- File aturan ini baru berada di source repository. Belum dipublikasikan ke Firebase Storage dan belum membuktikan bucket aktif atau izin service account. Jangan mengaktifkan upload sebelum aturan dipasang dan diuji.
- **Jangan langsung menimpa seluruh Firebase Storage Rules produksi dengan file ini.** File ini memiliki fallback `allow read, write: if false` untuk semua path lain. Sebelum publikasi, bandingkan dengan rules aktif dan gabungkan blok `identity-verifications/{memberId}/{fileName}` ke rules yang sudah ada agar fitur Storage lain tidak ikut terblokir. Uji akses member A vs member B, akses baca klien, dan upload hanya ke prefix milik sendiri.
- Endpoint token menggunakan konfigurasi service account Firebase yang saat ini dipakai untuk FCM (`FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`). Pastikan service account benar-benar milik project `ncpulsa-a67f6`; jangan menaruh private key di APK atau repository.
- Backend menyediakan proxy foto privat `GET /api/identity-verifications/:id/photo/ktp` dan `/selfie`; akses dilindungi sesi admin dan izin `users.manage`, lalu dicatat pada audit log. Foto tidak diberikan sebagai URL publik.
- Isi binding Worker `FIREBASE_STORAGE_BUCKET=ncpulsa-a67f6.firebasestorage.app`. Service account yang dipakai untuk custom token dan pembacaan foto harus berasal dari Firebase project yang benar; berikan izin Storage Object Viewer untuk pembacaan backend. Pastikan bucket benar-benar tersedia.

## Konfigurasi rahasia

Super Admin dapat mengatur `IDENTITY_NIK_HMAC_SECRET` dari menu **Sistem → Verifikasi Identitas** pada panel. Secret minimal 32 karakter dan disimpan terenkripsi di D1 menggunakan `SESSION_SECRET`; API hanya mengembalikan status konfigurasi, bukan nilainya. Secret juga dapat disediakan melalui Cloudflare Worker Secret (prioritas tertinggi). Jangan commit nilai secret. Jaga `SESSION_SECRET` tetap stabil karena diperlukan untuk membuka secret terenkripsi. Kunci HMAC bersifat permanen: jangan diganti setelah pengajuan identitas pertama karena seluruh hash NIK bergantung pada kunci yang sama. Jika secret belum tersedia, pengajuan gagal secara tertutup (fail closed).

## Checklist sebelum mengaktifkan produk

- [ ] Firebase Storage bucket aktif dan kebijakan biaya/kuota telah diperiksa.
- [ ] Firebase Storage security rules diuji untuk akses lintas akun (harus ditolak).
- [ ] Custom-token flow diuji untuk login password dan Google member.
- [ ] Admin dapat melihat foto melalui proxy privat tanpa URL publik permanen; uji izin `users.manage` dan audit log.
- [ ] Worker binding `FIREBASE_STORAGE_BUCKET` terpasang dan service account memiliki izin baca objek Storage.
- [ ] OCR dan kamera diuji di beberapa perangkat Android.
- [ ] Uji NIK duplikat lintas akun, resubmit setelah ditolak, dan persetujuan admin.
- [ ] Backend typecheck, test, Android build, dan review keamanan lulus.
- [ ] Cocokkan hasil sinkronisasi Digiflazz per SKU untuk DANA, OVO, GoPay, ShopeePay, dan LinkAja sebelum aktivasi produksi. Sinkronisasi kini otomatis memberi flag gate pada brand provider yang cocok persis dan kategori eksplisit E-Wallet/E-Money/Dompet Digital/Uang Elektronik; flag aktif tidak dihapus oleh sinkronisasi berikutnya.
- [ ] Migrasi dan deploy produksi hanya setelah persetujuan eksplisit.



## Fondasi kamera Android (tahap UI capture)

- Menu **Verifikasi Identitas** kini tersedia dari Profil/Akun dan membuka Activity kamera khusus.
- Foto KTP memakai bingkai horizontal mengikuti proporsi kartu, dengan petunjuk agar empat sudut dan teks masuk ke area panduan.
- Foto selfie memakai kamera depan, panduan kepala/bahu, serta kotak kecil untuk posisi KTP di samping wajah.
- Kedua tahap memakai CameraX, pratinjau foto, dan aksi ulangi/gunakan foto. Tidak ada pemilih galeri.
- ML Kit Text Recognition dijalankan pada foto KTP untuk membantu membaca teks dan mendeteksi pola NIK 16 digit. Hasil OCR bukan validasi Dukcapil atau bukti keaslian dokumen; admin tetap harus memeriksa foto.
- Foto KTP dan selfie kini diunggah ke prefix privat Firebase Storage memakai Firebase custom token 10 menit yang UID-nya berasal dari sesi member di backend. Aplikasi meminta member memeriksa/mengonfirmasi 16 digit NIK sebelum mengirim pengajuan; backend menyimpan HMAC NIK, empat digit terakhir, dan dua object key, bukan NIK mentah.
- Pengajuan pending/approved tidak dapat dikirim ulang. Pengajuan rejected dapat diajukan ulang; keunikan HMAC mencegah NIK yang sama digunakan akun lain.
- Panel admin kini memiliki review foto KTP + selfie melalui proxy backend berizin `users.manage`; tombol setujui/tolak aktif setelah kedua foto berhasil dimuat. Akses foto dicatat di audit log.
- Integrasi source ini belum berarti layanan aktif: D1 migration `0025`, Worker binding `FIREBASE_STORAGE_BUCKET`, migrasi D1 `0026_identity_security_settings`, secret `IDENTITY_NIK_HMAC_SECRET` melalui panel atau Worker, service account Firebase + Storage Object Viewer, dan `firebase.storage.rules` harus dikonfigurasi/dideploy serta diuji sebelum digunakan.
- Jangan mengaktifkan gate Premium atau menyatakan verifikasi aktif hanya berdasarkan layar kamera/OCR ini.


## Catatan perluasan deteksi E-Wallet

- Sinkronisasi katalog menandai lima merek utama dan merek dompet digital Indonesia lain yang dikenali (iSaku, Sakuku, DOKU, AstraPay, KasPro, Netzme, TrueMoney, PayTren, JakOne Pay, MotionPay, Virgo, OttoCash, PosPay, dan YUP).
- Nama produk juga diperiksa sebagai fallback bila brand provider terlalu umum; kategori E-Wallet/E-Money/Dompet Digital/Uang Elektronik tetap menjadi aturan umum.
- Migrasi `0028_expand_ewallet_brand_gate.sql` melakukan backfill untuk produk yang sudah ada. Flag hanya dinaikkan menjadi 1; migrasi dan sinkronisasi tidak menghapus gate manual yang sudah dipasang.
