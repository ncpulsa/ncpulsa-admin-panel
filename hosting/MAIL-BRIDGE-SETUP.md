# NcPulsa Email Bridge (IndoWebsite)

This is an HTTPS bridge because Cloudflare Workers cannot open raw SMTP connections to port 465.

## 1. Upload
Upload `ncpulsa-mailer.php` to the HTTPS hosting document root, preferably at:
`https://ncpulsa.my.id/ncpulsa-mailer.php`

## 2. Set hosting environment variables (never commit these)
- `NCPULSA_MAIL_SECRET`: a long random secret (at least 32 random bytes).
- `NCPULSA_SMTP_USER`: `noreply@ncpulsa.my.id`
- `NCPULSA_SMTP_PASS`: password for that mailbox.

If the hosting control panel does not support environment variables for PHP, create a PHP file outside the public document root returning an array with keys `secret`, `smtp_user`, and `smtp_pass`, then set `NCPULSA_MAIL_CONFIG` to its absolute path. Example content: `<?php return ['secret' => 'LONG_RANDOM_SECRET', 'smtp_user' => 'noreply@ncpulsa.my.id', 'smtp_pass' => 'MAILBOX_PASSWORD'];`. Do not put credentials in this repository or in a public web directory.

## 3. Set Cloudflare Worker secrets
Set Worker secrets:
- `MAIL_BRIDGE_URL` = `https://ncpulsa.my.id/ncpulsa-mailer.php`
- `MAIL_BRIDGE_SECRET` = the same random secret as `NCPULSA_MAIL_SECRET`.

Use the Cloudflare Worker secrets interface or Wrangler secret put. Never put the secret in `wrangler.toml`, frontend code, Android code, or GitHub.

## 4. Deploy and migrate
Deploy the Worker after setting secrets and apply D1 migration `0019_member_password_reset.sql`. Do not run the migration before reviewing the target D1 database.

## 5. Test
From Admin Panel > Sistem > Email SMTP, send a test to an inbox you control. Confirm delivery and spam folder. The panel status only confirms that bridge secrets exist, not that SMTP is reachable.
