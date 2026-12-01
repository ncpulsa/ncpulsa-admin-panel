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

## 2A. Aturan nomor versi wajib setiap build

- Versi acuan PR perbaikan navigasi saat ini: **0.5.48 (Code 71)**.
- Setiap perubahan Android yang menghasilkan kandidat APK baru wajib menaikkan `versionCode` minimal satu angka dari branch tujuan (`main`). Perbaikan kecil pun tetap mendapat kode baru.
- Sebelum mengedit, periksa `versionCode` di `android-member/app/build.gradle.kts` branch tujuan. Pilih angka berikutnya yang belum dipakai; jangan mengulang kode dari build gagal/eksperimen.
- Selaraskan `versionName` dengan nomor rilis yang diminta. Sumber versi tunggal tetap file Gradle.
- CI harus menolak PR bila `versionCode` tidak lebih tinggi dari branch tujuan.
- `android-member/BASELINE.json` tetap merupakan baseline yang disetujui; jangan mengubahnya hanya karena nomor versi kandidat sudah dinaikkan. Perbarui setelah APK berhasil diverifikasi dan pengguna menyetujui rilis.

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
