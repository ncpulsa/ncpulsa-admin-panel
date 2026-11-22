# API Ringkas
Semua route di bawah memakai base `/api`. Kecuali login/bootstrap/callback, route memerlukan cookie session HttpOnly.

| Method | Path | Status |
|---|---|---|
| POST | `/auth/bootstrap` | Implemented; one-time, X-Bootstrap-Secret |
| POST | `/auth/login` | Implemented; PBKDF2, rate-limit by IP |
| POST | `/auth/logout` | Implemented |
| GET | `/auth/me` | Implemented |
| GET | `/dashboard` | Implemented; D1 aggregates |
| GET | `/products`, POST `/products`, PATCH `/products/:id` | Implemented (basic) |
| GET | `/users`, `/categories`, `/deposits`, `/transactions` | Read-only list |
| POST | `/wallet/adjust` | Basic ledger adjustment; needs concurrency/integration tests |
| POST | `/deposits/:id/decision` | Basic review; requires production transaction audit |
| POST | `/provider/digiflazz/test` | Secret presence check only, not a provider ping |
| POST | `/provider/digiflazz/transaction` | Secret-based request relay; not complete customer purchase workflow |
| GET | `/provider/digiflazz/callback` | Documented fields, blocked until `DIGIFLAZZ_CALLBACK_IPS` allowlist is configured |
| POST | `/provider/digiflazz/sync` | Intentionally 501 until official catalog endpoint is configured |

Response errors use `{ "error": "message" }`. Lists use `{ "items": [], "limit": n, "offset": n }`.

## Not implemented yet
User CRUD, category CRUD, import/export, full price resolution, end-user transaction orchestration and atomic wallet debit, commissions, payment gateway adapter, R2 upload, promotion redemption, notifications dispatch, support workflows, CSV reports, advanced RBAC enforcement on every route, and complete audit coverage.

## Workflow endpoints (Upgrade 2)

All admin endpoints below require the admin session cookie unless explicitly configured otherwise.

| Method | Path | Fungsi |
|---|---|---|
| GET | `/api/pricing/quote?user_id=&product_id=` | Hitung harga final dan margin |
| PUT | `/api/pricing/user/:userId/:productId` | Simpan harga khusus pengguna |
| POST | `/api/pricing/rules` | Buat aturan margin |
| GET | `/api/pricing/rules` | Daftar aturan harga |
| DELETE | `/api/pricing/rules/:id` | Hapus aturan harga |
| POST | `/api/transactions/create` | Debit wallet + ledger + transaksi + request provider; wajib idempotency key |
| POST | `/api/deposits` | Buat pengajuan deposit manual |
| POST | `/api/deposits/:id/proof` | Upload bukti ke R2 (JPG/PNG/PDF, maks 5 MB) |
| POST | `/api/deposits/:id/decision` | Setujui/tolak deposit |
| GET | `/api/wallet/:userId/ledger` | Riwayat mutasi wallet |
| POST | `/api/commissions/withdrawals` | Ajukan penarikan komisi |
| POST | `/api/commissions/withdrawals/:id/decision` | Approve/reject/mark paid (paid hanya dari approved) |
| POST | `/api/provider/digiflazz/sync` | Sinkron katalog resmi API Buyer |
| GET | `/api/provider/digiflazz/sync-logs` | Riwayat sinkronisasi |
| POST | `/api/promotions` | Buat promo |
| POST | `/api/promotions/validate` | Validasi kode promo |
| GET | `/api/reports/summary?from=YYYY-MM-DD&to=YYYY-MM-DD` | Ringkasan laporan |
| GET | `/api/reports/transactions.csv?from=&to=` | Ekspor transaksi CSV |
| POST | `/api/support/tickets/:id/reply` | Balas tiket |
| PATCH | `/api/support/tickets/:id/status` | Ubah status tiket |
| GET | `/api/audit` | Audit log admin |

Create transaction JSON: `{ "user_id":"...", "product_id":"...", "destination":"0812...", "idempotency_key":"client-generated-unique-key", "mode":"development", "testing":true }`. Do not reuse an idempotency key for a different purchase.
