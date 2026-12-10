# Hasil pemeriksaan Upgrade 2

Tanggal pemeriksaan: 23 November 2026.

Perubahan provider Otomax-only menghapus integrasi Buyer API langsung. Migration 0007 menghapus kredensial/whitelist/mode direct API lama dari tabel `provider_settings`.

| Pemeriksaan | Hasil | Catatan |
|---|---|---|
| Migration 0001 + 0002 | Lulus | Dijalankan di SQLite in-memory; 35 tabel |
| Workflow SQL | Lulus | 6 tes Python: idempotency index, debit ledger, refund reference unik, deposit approval satu kali, manual price preservation, price history |
| Sintaks TypeScript backend | Lulus sintaks | `typescript.transpileModule`; bukan full typecheck |
| Sintaks TSX frontend | Lulus sintaks | `typescript.transpileModule`; bukan Vite build |
| MD5 signature | Lulus test vector | `abc` menghasilkan digest MD5 yang benar |
| npm install | Belum selesai | Percobaan berulang timeout di lingkungan kerja |
| Vite production build | Belum dijalankan | Dependency frontend tidak terpasang |
| Backend `tsc --noEmit` | Belum lulus / belum dapat dijalankan | `@cloudflare/workers-types` tidak tersedia karena npm install timeout |
| Vitest | Belum dijalankan | Dependency backend tidak terpasang |
| Cloudflare D1 remote | Belum diuji | Memerlukan akun dan database NcPulsa |
| R2 upload | Belum diuji di Cloudflare | Memerlukan bucket binding pada akun target |
| Otomax Buyer | Belum diuji nyata | Memerlukan kredensial Production, relay aktif, saldo provider, dan IP whitelist; katalog tetap lokal dan saldo hanya dilaporkan pada respons transaksi/inquiry |
| Payment gateway | Belum terintegrasi | Provider belum ditentukan dan kredensial tidak tersedia |

Jalankan pengujian SQL lokal dengan `npm run test:sql` (tidak membutuhkan npm dependency) atau `python3 tests/sqlite_workflows_test.py`. Untuk validasi penuh, instal dependency lalu jalankan `npm run build` dan `npm test`.
