# Aturan Resmi Build APK NcPulsa

Dokumen ini adalah aturan kerja wajib untuk semua perubahan aplikasi Android NcPulsa.

## 1. APK dasar yang disetujui

Gunakan APK/source baseline yang tercatat di `android-member/BASELINE.json`. Baseline awal yang disetujui:

- Nama APK: `NcPulsa-v0.5.33` (hasil build dari workflow yang tercatat)
- Version Name: `0.5.33`
- Version Code: `56`
- Package: `id.ncpulsa.member`
- Workflow run: [46315571793](https://github.com/Ro0TN3T/ncpulsa-admin-panel/actions/runs/46315571793)
- Source commit: `08c30178f6bb1e5f90bb7e3154f402b6b0961f07`
- Artifact ID: `15331713331`

Jangan mengganti baseline diam-diam. Baseline hanya boleh diperbarui setelah APK baru selesai dibangun, diverifikasi, dan disetujui pengguna.

## 2. Aturan setiap permintaan perubahan

1. Mulai dari baseline resmi yang tercatat, bukan dari APK/cabang eksperimen lama.
2. Terapkan hanya fitur atau perbaikan yang diminta pengguna.
3. Jangan menghapus, menyederhanakan, mengganti desain, atau mengubah fitur lain tanpa izin.
4. Pertahankan package name agar APK dapat dipasang sebagai pembaruan.
5. Naikkan `versionCode` pada setiap rilis APK; jangan pernah menurunkannya atau memakai ulang kode versi.
6. Perbarui `versionName` secara konsisten.
7. Jangan mengubah backend, database, konfigurasi provider, atau deployment produksi sebagai efek samping pekerjaan APK tanpa izin terpisah.

## 3. Pemeriksaan wajib sebelum menyerahkan APK

- Tinjau daftar file yang berubah dan pastikan sesuai ruang lingkup permintaan.
- Pastikan package tetap `id.ncpulsa.member`.
- Pastikan `versionCode` lebih tinggi dari baseline sebelumnya untuk setiap perubahan versi Android.
- Jalankan build APK.
- Pastikan langkah verifikasi package/version dan upload artifact berhasil.
- Periksa workflow run dan artifact yang benar-benar dihasilkan.
- Sampaikan nomor versi, Version Code, run URL, dan status build secara jujur.
- Jangan menyebut APK berhasil atau memberikan tautan unduhan sebelum artifact tersedia dan terverifikasi.

## 4. Pengelolaan baseline

Setelah rilis baru disetujui:
1. Catat workflow run, source commit, nama artifact, package, versionName, dan versionCode.
2. Perbarui `android-member/BASELINE.json` melalui perubahan yang dapat ditinjau.
3. Pastikan pemeriksaan CI lolos.
4. Jangan menimpa catatan baseline sebelumnya tanpa jejak Git.

## 5. Prinsip aman

- Jangan merge PR, deploy Worker/Pages, menjalankan migrasi D1, atau mengubah data produksi hanya karena build APK diminta.
- Jika ada perubahan di luar ruang lingkup, hentikan dan minta persetujuan.
- Bila build gagal, perbaiki penyebabnya dan ulangi pemeriksaan; jangan mengirim APK dari build gagal.


## 6. Alur kerja wajib agar pembaruan berikutnya tidak salah sumber

1. Sebelum mengubah aplikasi, baca dokumen aturan ini, `docs/ANDROID_APK_BUILD_RULES.md`, dan `android-member/BASELINE.json`.
2. Selalu mulai pekerjaan baru dari branch `main` terbaru. Jangan melanjutkan branch/PR lama untuk permintaan baru kecuali pengguna secara jelas meminta melanjutkannya.
3. Periksa commit terbaru `main`, baseline, versi Gradle, dan status workflow sebelum mengubah kode. Jangan mengasumsikan versi atau source lama masih terbaru.
4. Buat branch khusus untuk satu kelompok perubahan yang diminta. Jangan mencampur perubahan aplikasi, backend, database, dan konfigurasi provider tanpa permintaan terpisah.
5. Sebelum merge, tinjau diff seluruh file dan pastikan hanya berisi ruang lingkup yang disetujui. Build Android, verifikasi package/versi, backend test/typecheck yang relevan, dependency audit, dan baseline guard wajib lulus.
6. Merge ke `main` hanya setelah pengguna memerintahkan merge atau memberi persetujuan yang jelas. Permintaan build saja bukan izin merge.
7. Setelah merge, verifikasi commit `main` dan jalankan/cek workflow pasca-merge. Jangan menyatakan perubahan sudah menjadi versi utama sebelum commit `main` terkonfirmasi.
8. Jangan memperbarui `BASELINE.json` hanya karena PR sudah di-merge atau build berhasil. Perbarui setelah APK rilis disetujui pengguna, dengan jejak versi, commit, run, dan artifact yang tepat.
9. Untuk setiap pekerjaan berikutnya, gunakan source `main` terbaru setelah merge ini, bukan salinan lokal, artifact APK lama, atau commit cabang terdahulu.


## 10. Ukuran tombol konfirmasi prabayar

- Tombol BATAL dan BELI harus selalu sejajar dalam satu baris, masing-masing memiliki lebar yang sama.
- Tinggi kedua tombol wajib 60dp. Jarak bawah tombol ke area navigasi sistem Android wajib 18dp; terapkan navigation-bar inset satu kali dan sisakan padding konten 18dp di atas inset. Jangan menyusun tombol secara vertikal.
- Ukuran teks dan padding horizontal boleh menyesuaikan lebar layar, tetapi label harus tetap terlihat dan fungsi tombol tidak berubah.
