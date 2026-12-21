# Admin Firebase Cloud Messaging

## Scope

This is a separate notification channel for authenticated Admin Android devices. It does not reuse or modify `member_push_tokens`, member sessions, or the Member APK notification flow.

## Database

Admin FCM device registrations use the existing `scheduled_jobs` D1 table with `job_type='admin_fcm_token'`. Each row stores the token and owning admin ID in `config_json`; its row ID is a SHA-256 digest of the token. No new table or database migration is required.

## API contract

Both endpoints require the existing Admin session cookie (`np_session`) and the normal allowed app origin.

- `POST /api/admin/push-token`
  - JSON: `{ "token": "<FCM registration token>", "platform": "android" }`
  - Registers or refreshes the current admin device token.
  - A token already registered to another admin is reassigned to the currently authenticated admin.
- `DELETE /api/admin/push-token`
  - JSON: `{ "token": "<FCM registration token>" }`
  - Removes only the matching token owned by the current admin. The Admin APK calls this on explicit sign-out.

Tokens are never returned by the API and are not written to application logs. Invalid/unregistered tokens are removed from their own `scheduled_jobs` rows.

## Event notifications

The Worker sends best-effort FCM notifications to active admin accounts that have the `dashboard.read` permission or the Super Admin role:

- `deposit_pending`: a member successfully creates a pending deposit.
- `support_new_ticket`: a member opens a new support conversation.
- `support_new_message`: a member sends a new message in an existing conversation.
- `identity_verification_pending`: an identity verification submission is saved successfully.
- `admin_login_rate_limited`: an admin login source exceeds the existing failed-login rate limit. This security alert is deduplicated per source IP and 15-minute window in the audit log.

Push text is intentionally generic. It must not contain NIK, KTP/selfie links, full phone numbers, balances, passwords, OTPs, or provider credentials. FCM Android channel IDs are assigned by event family so notifications arriving while the app is in the background use the correct channel. Detailed records must be opened only after the admin signs in to the app.

## Firebase credentials

The sender reuses the existing Worker-only `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, and `FCM_PRIVATE_KEY` bindings. No service-account private key belongs in the Android APK, repository, or `google-services.json`.

## Rollout checklist

1. Review this branch and run the backend typecheck/tests.
2. Verify authenticated token registration, token reassignment, owner-scoped deletion, and permission-scoped delivery using a non-production environment.
3. Confirm the Worker FCM credentials and Firebase project match the Android app's Firebase project.
4. Only after explicit production rollout approval, deploy the Worker through the approved production workflow.

FCM delivery is best-effort: a notification provider outage must not fail deposits, support messages, identity submissions, or login throttling.
