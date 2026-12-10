# NcPulsa Email Bridge (IndoWebsite)

Cloudflare Workers send HTTPS requests to this PHP bridge. The PHP bridge connects to IndoWebsite SMTP using implicit SSL on port 465.

## 1. Upload the bridge

Upload `ncpulsa-mailer.php` to `public_html`, so the URL is:

`https://ncpulsa.my.id/ncpulsa-mailer.php`

## 2. Keep the shared secret on hosting

Create `ncpulsa-mail-config.php` one directory above `public_html`, for example:

`/home/CPANEL_USERNAME/ncpulsa-mail-config.php`

Contents:

```php
<?php
declare(strict_types=1);

return [
    'NCPULSA_MAIL_SECRET' => 'SECRET_ACAK_MINIMAL_32_KARAKTER',
];
```

This secret is the bridge's authentication key. Keep it outside `public_html`; never commit the real file or send its value in chat.

## 3. Enter email settings in Admin Panel

Open Admin Panel > Sistem > Email SMTP and enter:

- PHP Mail Bridge URL: `https://ncpulsa.my.id/ncpulsa-mailer.php`
- SMTP email: `noreply@ncpulsa.my.id`
- SMTP password: password for that mailbox
- `NCPULSA_MAIL_SECRET`: exactly the same secret as in the private hosting config

Save the settings. The panel stores the SMTP password and bridge secret encrypted using the Worker session encryption key. The bridge secret remains duplicated in the private hosting config so PHP can authenticate requests. SMTP password is sent only from Worker to PHP over HTTPS and is not stored in the PHP config.

SMTP host: `mail.ncpulsa.my.id`; port: `465`; encryption: `SSL/TLS`.

## 4. Database migration

Apply `database/migrations/0021_email_bridge_settings.sql` to the production D1 database before deploying the Worker code that reads the settings table. Do not rerun existing migrations `0019` or `0020`.

## 5. Test

From Admin Panel > Sistem > Email SMTP, use **Uji Koneksi & Kirim Email** and check the destination inbox and spam folder. A saved configuration does not itself prove SMTP delivery.
