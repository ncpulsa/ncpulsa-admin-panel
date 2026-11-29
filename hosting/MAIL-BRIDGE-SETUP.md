# NcPulsa Email Bridge (IndoWebsite)

Cloudflare Workers cannot open a raw SMTP connection to port 465, so the Worker sends HTTPS requests to this PHP bridge. The bridge then connects to IndoWebsite SMTP over implicit SSL.

## 1. Upload the bridge

Upload `ncpulsa-mailer.php` into the website document root, normally `public_html`, so its URL is:

`https://ncpulsa.my.id/ncpulsa-mailer.php`

## 2. Create the private configuration file

The bridge automatically looks for this file one directory above the PHP document root:

`/home/CPANEL_USERNAME/ncpulsa-mail-config.php`

In cPanel File Manager, open the directory above `public_html` (usually the home directory), create `ncpulsa-mail-config.php`, and put the following in it:

```php
<?php
declare(strict_types=1);

return [
    'NCPULSA_MAIL_SECRET' => 'GANTI_DENGAN_SECRET_ACAK_PANJANG_MINIMAL_32_KARAKTER',
    'NCPULSA_SMTP_USER' => 'noreply@ncpulsa.my.id',
    'NCPULSA_SMTP_PASS' => 'GANTI_DENGAN_PASSWORD_EMAIL',
];
```

You can download `ncpulsa-mail-config.example.php` as a template. Rename your private copy to `ncpulsa-mail-config.php`, then replace both example values. Generate a long random secret and keep it private. Do not upload the real config file into `public_html`, do not commit it to GitHub, and do not send the password or secret in chat.

The bridge also supports environment variables as a fallback, but the private config file is intended for hosting plans where PHP environment variables are unavailable.

## 3. Configure Cloudflare Worker secrets

Set these Worker secrets/variables:

- `MAIL_BRIDGE_URL` = `https://ncpulsa.my.id/ncpulsa-mailer.php`
- `MAIL_BRIDGE_SECRET` = exactly the same value as `NCPULSA_MAIL_SECRET` in the private PHP config.

Never put the secret in `wrangler.toml`, frontend code, Android code, or a public GitHub file.

## 4. Deploy and migrate

Deploy the Worker after configuring its bridge values. Apply D1 migrations `0019_member_password_reset.sql` and `0020_member_session_revocation.sql` only after reviewing and confirming the intended production database. Migration `0020` adds a default-zero session version used to revoke existing member sessions after a successful password reset. Apply migrations before deploying the Worker code that reads this column. Preserve existing D1 data.

## 5. Test

From Admin Panel > Sistem > Email SMTP, send a test email to an inbox you control. Check the inbox and spam folder. A successful panel status check alone does not prove that SMTP delivery works.
