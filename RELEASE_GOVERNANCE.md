# Tata Kelola Rilis dan Perlindungan Fitur NcPulsa

Dokumen ini berlaku untuk repositori `ncpulsa/ncpulsa-admin-panel` dan mirror `Ro0TN3T/ncpulsa-admin-panel`.

## 1. Sumber kebenaran dan sinkronisasi
- `ncpulsa/main` adalah sumber utama (authoritative).
- `Ro0TN3T/main` adalah mirror yang harus mengikuti isi sumber utama.
- Sebelum sinkronisasi, bandingkan seluruh file dan perubahan; jangan hanya menyalin file yang baru disentuh.
- Jangan menghapus perubahan yang hanya ada di Ro0TN3T tanpa pemeriksaan dan persetujuan.
- Karena akun Ro0TN3T pernah terkena limit Actions, pekerjaan build/test berat diprioritaskan di ncpulsa. Sinkronisasi mirror harus hemat workflow.

## 2. Prinsip perubahan
- Perubahan bersifat additive dan terfokus pada permintaan pengguna.
- Dilarang menghapus, menyembunyikan, menurunkan, mengganti perilaku, atau mematikan fitur yang sudah ada tanpa persetujuan eksplisit.
- Jangan mengubah desain, popup, tombol, alur, endpoint, konfigurasi, atau fitur lain di luar lingkup permintaan.
- Perubahan database harus memiliki rencana migrasi, backup/rollback yang sesuai, dan pemeriksaan integritas.
- Dokumen verifikasi KTP/identitas tetap menggunakan Google Drive; jangan memindahkannya ke R2.
- Jika ditemukan konflik atau dampak yang belum dipahami, hentikan perubahan dan laporkan sebelum melanjutkan.

## 3. Sistem versi
- Setiap rilis Admin Panel yang mengubah kode/fitur wajib menaikkan nomor versi.
- Versi terakhir yang menjadi baseline saat aturan ini ditulis: **1.2.75**. Rilis Admin Panel berikutnya: **1.2.76**, kecuali audit kode sumber menemukan nomor produksi yang lebih baru.
- Setiap versi harus memiliki nomor dan nama rilis yang menjelaskan isi, contoh: `1.2.76 — Pemulihan Deposit Digiflazz Buyer`.
- Nomor versi tidak boleh dipakai ulang atau dibiarkan sama setelah perubahan Admin Panel.
- APK Member, backend/API, dan komponen lain yang mempunyai siklus rilis sendiri harus mencatat versi masing-masing; jangan mencampur nomor versi APK dengan Admin Panel.

## 4. Isi wajib catatan rilis
Setiap entri `CHANGELOG.md` dan `RELEASE_NOTES.md` harus mencatat:
1. Nomor versi, nama rilis, tanggal, dan zona waktu.
2. Fitur baru beserta lokasi menu/endpoint dan ringkasan perilaku.
3. Perbaikan: masalah awal, perubahan, dan hasil.
4. Perubahan UI/alur/konfigurasi/database dan alasan.
5. Fitur lama yang diperiksa serta hasilnya.
6. Tes yang dijalankan, hasil, dan tes yang belum dilakukan.
7. Commit/PR, status merge, sinkronisasi kedua akun, dan deployment.
8. Risiko, batasan, rollback, atau pekerjaan tersisa.

Jangan menulis "lulus", "sinkron", atau "deploy berhasil" tanpa hasil pemeriksaan yang mendukungnya. Tandai jelas status `LULUS`, `GAGAL`, atau `BELUM DIUJI`.

## 5. Inventaris fitur dan anti-regresi
- `FEATURE_INVENTORY.md` adalah daftar induk fitur, halaman, menu, tombol, popup, endpoint, pekerjaan terjadwal, integrasi, role/permission, dan proses database.
- Setiap fitur diberi ID stabil, nama, lokasi, dependensi penting, dan tes verifikasi.
- Saat fitur ditambah/diubah/dihapus dengan izin, inventaris harus diperbarui dalam perubahan yang sama.
- Sebelum merge, bandingkan inventaris dengan kode dan versi produksi.
- Jika ada fitur inventaris yang hilang atau perilakunya berubah tanpa persetujuan, merge/deploy wajib dihentikan.
- Status fitur yang belum pernah diuji harus tetap `BELUM DIUJI`, bukan dianggap berfungsi.

## 6. Gerbang wajib sebelum merge
- Audit lingkup diff: hanya file yang relevan dengan permintaan.
- Periksa file yang terhapus/berganti nama, route/menu, endpoint, permission, schema/migration, dan konfigurasi.
- Jalankan lint, typecheck, build, unit/integration tests, serta regression tests yang tersedia.
- Tes manual alur utama yang terdampak, termasuk role yang relevan.
- Pastikan tidak ada tes penting gagal atau belum selesai. Pengecualian harus dijelaskan dan mendapat persetujuan sebelum merge.
- Jika ada kegagalan atau fitur lama hilang, jangan merge.

## 7. Gerbang wajib sebelum produksi
- Verifikasi commit yang akan dideploy sama dengan commit yang disetujui.
- Pastikan konfigurasi, secrets, database migration, dan integrasi eksternal siap.
- Lakukan deployment sesuai prosedur dan cek health endpoint, halaman, serta alur yang terdampak.
- Jangan mengaktifkan transaksi/produksi atau melakukan transaksi uang nyata sebagai bagian tes tanpa izin eksplisit.
- Jika pemeriksaan produksi gagal, hentikan promosi lebih lanjut dan jalankan rollback sesuai rencana.

## 8. Sinkronisasi dan penutupan rilis
- Setelah perubahan disetujui di ncpulsa, sinkronkan ke Ro0TN3T dengan commit/PR yang dapat ditelusuri.
- Bandingkan seluruh tree/file (path dan blob) untuk memastikan parity; catat pengecualian yang disengaja.
- Catat hasil build/test/deploy masing-masing akun secara terpisah.
- Rilis baru dianggap selesai jika catatan rilis lengkap dan status kedua akun jelas.

## 9. Format laporan akhir
Gunakan urutan: versi + nama rilis; fitur baru; perbaikan; perubahan; fitur lama yang diverifikasi; hasil tes; PR/commit; parity ncpulsa/Ro0TN3T; status deploy; risiko/pekerjaan tersisa.

## 10. Aturan penghentian
Keselamatan fitur lebih penting daripada kecepatan. Jika bukti belum cukup, jangan menebak, jangan mengklaim selesai, dan jangan lanjut merge/deploy. Minta keputusan pengguna jika diperlukan.
