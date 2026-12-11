# API compatibility baseline — Android 0.6.69 (192)

Reference source:
- Android package: `id.ncpulsa.member`
- Version: `0.6.69` / versionCode `192`
- Android source PR: `Ro0TN3T/ncpulsa-admin-panel#200`
- API client source commit: `cdf062d07461d66e08ca4ead74d89ec3d8f4681f`

This contract map is for the NcPulsa Admin Panel Worker. It does not authorize production deployment or D1 migration.

## Member API paths consumed by the APK

| Feature | APK method/path | Compatibility requirement |
|---|---|---|
| Register/login/Google login | `POST /api/member/auth/register`, `/login`, `/google` | Preserve request fields and `token/member` response |
| Session | `POST /api/member/auth/refresh`, `GET /api/member/auth/me` | Bearer member session; return refreshed token/member |
| Password recovery | `POST /api/member/auth/forgot-password`, `/reset-password` | Mounted from member email routes |
| Dashboard | `GET /api/member/dashboard` | Keep dashboard response keys used by home |
| WhatsApp CS | `GET /api/public/whatsapp-cs` | Public, no-store; `{configured, phone_number}`; number must match `62[0-9]{8,13}`; no fallback number |
| Identity status | `GET /api/member/verification/status` | Bearer auth; response `{verification: {...}}` with status, NIK/name, OCR status, admin note and timestamps |
| Identity submission | `POST /api/member/verification/submit` | Requires JPEG KTP/selfie, 16-digit NIK, KTP name and `privacy_consent=true`; NIK/name encrypted at rest |
| Pricing settings | `GET/PUT /api/member/pricing-settings` | Preserve `prepaid_profit` and `postpaid_profit` |
| Product catalog | `GET /api/member/products`, `/products/version` | Keep item/catalog version response contract |
| Transaction history | `GET /api/member/transactions` | Keep transaction fields/status values consumed by APK |
| Prepaid purchase/status | `POST /api/member/transactions`, `POST /api/member/transactions/:id/check` | Preserve idempotency key, destination and transaction result fields |
| PLN inquiry | `POST /api/member/pln/inquiry` | Preserve `customer_no` and inquiry response |
| Postpaid | `POST /api/member/postpaid/inquiry`, `POST /api/member/postpaid/inquiries/:id/check`, `/pay`, `POST /api/member/postpaid/transactions/:id/check` | Preserve inquiry/pay/check state machine |
| Wallet/deposit | `GET /api/member/wallet/ledger`, `GET/POST /api/member/deposits`, `POST /api/member/deposits/:id/cancel`, `GET /api/member/bank-accounts` | Preserve ledger, deposit and bank-account response contracts |
| Referral | `GET /api/member/referral`, `POST /api/member/referral/withdrawals` | Preserve referral code, downline, commission and withdrawal contract |
| Notifications | `GET /api/member/notifications`, `/announcements`, `POST /api/member/notifications/:id/read`, `POST /api/member/push-token` | Preserve notification and FCM payloads |
| Omni code status | `POST /api/member/omni/code-status` | Preserve status event |
| Live Chat | `GET/POST /api/member/support/tickets`, `GET/POST /api/member/support/tickets/:id/messages` | Preserve ticket/message contract |

## Compatibility rules

- Existing member endpoints remain available where older APKs may still call them.
- Add APK 0.6.69 aliases instead of breaking the legacy identity endpoint.
- Do not expose full NIK in logs or plaintext database columns. Encrypt NIK and KTP name using the existing Worker secret.
- Google Drive remains the private document store. Never return public Drive links.
- Gemini OCR is optional and may only process KTP after explicit consent; manual NIK/name remain required and authoritative.
- The public WhatsApp endpoint must read the same D1 setting written by the dedicated Super Admin WhatsApp CS panel.
- Do not perform a production D1 migration, Worker deployment, real transaction or production setting change as part of this PR.

## Validation

The frontend/backend CI must pass. Endpoint behavior still requires authenticated integration tests against a test D1/Worker environment before production release.
