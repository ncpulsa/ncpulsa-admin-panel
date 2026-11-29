import { Hono } from 'hono';
import type { Env } from './types';
import { auth, hashPassword, encryptSecret, decryptSecret } from './security';

const adminRoutes = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
const memberRoutes = new Hono<{ Bindings: Env }>();
adminRoutes.use('*', auth);

type MailSettings = { bridge_url: string; smtp_user: string; smtp_password_encrypted: string; bridge_secret_encrypted: string };

async function getMailSettings(env: Env): Promise<MailSettings | null> {
  return env.DB.prepare('SELECT bridge_url,smtp_user,smtp_password_encrypted,bridge_secret_encrypted FROM email_bridge_settings WHERE id=1').first<MailSettings>();
}

async function sendMail(env: Env, to: string, subject: string, text: string): Promise<void> {
  const settings = await getMailSettings(env);
  if (!settings) throw new Error('MAIL_BRIDGE_NOT_CONFIGURED');
  const [password, secret] = await Promise.all([
    decryptSecret(settings.smtp_password_encrypted, env.SESSION_SECRET),
    decryptSecret(settings.bridge_secret_encrypted, env.SESSION_SECRET)
  ]);
  const response = await fetch(settings.bridge_url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-NcPulsa-Mail-Secret': secret },
    body: JSON.stringify({ to, subject, text, smtp_user: settings.smtp_user, smtp_pass: password })
  });
  if (!response.ok) throw new Error('MAIL_BRIDGE_HTTP_' + response.status);
}

adminRoutes.get('/status', async c => {
  if (c.get('admin')?.role !== 'Super Admin') return c.json({ error: 'Hanya Super Admin yang dapat melihat pengaturan email.' }, 403);
  const settings = await getMailSettings(c.env);
  return c.json({ configured: Boolean(settings), bridge_url: settings?.bridge_url || '', smtp_user: settings?.smtp_user || 'noreply@ncpulsa.my.id', password_saved: Boolean(settings?.smtp_password_encrypted), secret_saved: Boolean(settings?.bridge_secret_encrypted), smtp_host: 'mail.ncpulsa.my.id', smtp_port: 465, encryption: 'SSL' });
});

adminRoutes.put('/config', async c => {
  if (c.get('admin')?.role !== 'Super Admin') return c.json({ error: 'Hanya Super Admin yang dapat mengubah pengaturan email.' }, 403);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const bridgeUrl = String(body.bridge_url || '').trim();
  const smtpUser = String(body.smtp_user || 'noreply@ncpulsa.my.id').trim().toLowerCase();
  const smtpPassword = String(body.smtp_password || '');
  const bridgeSecret = String(body.bridge_secret || '');
  let parsed: URL;
  try { parsed = new URL(bridgeUrl); } catch { return c.json({ error: 'URL penghubung email tidak valid.' }, 400); }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'ncpulsa.my.id' || parsed.pathname !== '/ncpulsa-mailer.php' || parsed.search || parsed.hash)
    return c.json({ error: 'Gunakan URL HTTPS resmi https://ncpulsa.my.id/ncpulsa-mailer.php.' }, 400);
  if (smtpUser !== 'noreply@ncpulsa.my.id') return c.json({ error: 'Username SMTP harus noreply@ncpulsa.my.id.' }, 400);
  const existing = await getMailSettings(c.env);
  if ((!smtpPassword && !existing) || (smtpPassword && (smtpPassword.length < 8 || smtpPassword.length > 512))) return c.json({ error: 'Password SMTP wajib diisi dan harus valid.' }, 400);
  if ((!bridgeSecret && !existing) || (bridgeSecret && (bridgeSecret.length < 32 || bridgeSecret.length > 512))) return c.json({ error: 'NCPULSA_MAIL_SECRET minimal 32 karakter.' }, 400);
  const encryptedPassword = smtpPassword ? await encryptSecret(smtpPassword, c.env.SESSION_SECRET) : existing!.smtp_password_encrypted;
  const encryptedSecret = bridgeSecret ? await encryptSecret(bridgeSecret, c.env.SESSION_SECRET) : existing!.bridge_secret_encrypted;
  const now = new Date().toISOString();
  await c.env.DB.prepare(`INSERT INTO email_bridge_settings(id,bridge_url,smtp_user,smtp_password_encrypted,bridge_secret_encrypted,updated_at)
    VALUES(1,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET bridge_url=excluded.bridge_url,smtp_user=excluded.smtp_user,
    smtp_password_encrypted=excluded.smtp_password_encrypted,bridge_secret_encrypted=excluded.bridge_secret_encrypted,updated_at=excluded.updated_at`)
    .bind(bridgeUrl, smtpUser, encryptedPassword, encryptedSecret, now).run();
  return c.json({ ok: true, message: 'Konfigurasi penghubung email tersimpan dengan enkripsi.' });
});

adminRoutes.post('/test', async c => {
  if (c.get('admin')?.role !== 'Super Admin') return c.json({ error: 'Hanya Super Admin yang dapat mengirim tes email.' }, 403);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const to = String(body.to || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return c.json({ error: 'Alamat email tujuan tidak valid.' }, 400);
  try {
    await sendMail(c.env, to, 'Tes Email NcPulsa', 'Email percobaan berhasil dikirim melalui noreply@ncpulsa.my.id.\n\nJika Anda menerima pesan ini, pengaturan email NcPulsa berfungsi.');
    return c.json({ ok: true, message: 'Email percobaan berhasil dikirim.' });
  } catch (error) {
    console.error('MAIL_TEST_FAILED', error instanceof Error ? error.message : String(error));
    return c.json({ error: 'Pengiriman gagal. Periksa URL bridge, secret hosting, dan kredensial SMTP.' }, 502);
  }
});

memberRoutes.post('/forgot-password', async c => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190)
    return c.json({ error: 'Masukkan alamat email yang valid.' }, 400);
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const attempts = await c.env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND created_at>?').bind('password-reset:' + ip, since).first<any>();
  if (Number(attempts?.n || 0) >= 5) return c.json({ error: 'Terlalu banyak permintaan. Coba lagi satu jam.' }, 429);
  await c.env.DB.prepare('INSERT INTO login_attempts(ip,success,created_at) VALUES(?,0,?)').bind('password-reset:' + ip, new Date().toISOString()).run();
  const user = await c.env.DB.prepare("SELECT id,email,name FROM users WHERE email=? AND status='active'").bind(email).first<any>();
  if (!user) return c.json({ ok: true, message: 'Jika email terdaftar, kode pemulihan akan dikirim.' });
  const otp = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
  const id = crypto.randomUUID(), now = new Date().toISOString();
  const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id + ':' + otp + ':' + c.env.SESSION_SECRET));
  const codeHash = Array.from(new Uint8Array(digest)).map(v => v.toString(16).padStart(2, '0')).join('');
  await c.env.DB.prepare("UPDATE password_reset_codes SET used_at=? WHERE user_id=? AND used_at IS NULL").bind(now, user.id).run();
  await c.env.DB.prepare('INSERT INTO password_reset_codes(id,user_id,code_hash,expires_at,created_at) VALUES(?,?,?,?,?)').bind(id, user.id, codeHash, expires, now).run();
  try {
    await sendMail(c.env, email, 'Kode Pemulihan Password NcPulsa',
      'Halo ' + String(user.name || 'Member NcPulsa') + ',\n\nKode OTP pemulihan password Anda: ' + otp +
      '\nKode berlaku selama 10 menit dan hanya dapat digunakan satu kali.\n\nJika Anda tidak meminta pemulihan password, abaikan email ini.');
  } catch (error) {
    console.error('PASSWORD_RESET_MAIL_FAILED', error instanceof Error ? error.message : String(error));
    await c.env.DB.prepare('UPDATE password_reset_codes SET used_at=? WHERE id=?').bind(new Date().toISOString(), id).run();
    return c.json({ error: 'Email pemulihan belum dapat dikirim. Silakan hubungi Customer Service.' }, 503);
  }
  return c.json({ ok: true, message: 'Jika email terdaftar, kode pemulihan akan dikirim.' });
});

memberRoutes.post('/reset-password', async c => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const email = String(body.email || '').trim().toLowerCase();
  const otp = String(body.otp || '').trim();
  const password = String(body.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(otp)) return c.json({ error: 'Email atau kode OTP tidak valid.' }, 400);
  if (password.length < 8 || password.length > 128) return c.json({ error: 'Password baru minimal 8 karakter.' }, 400);
  const user = await c.env.DB.prepare("SELECT id FROM users WHERE email=? AND status='active'").bind(email).first<any>();
  if (!user) return c.json({ error: 'Kode OTP salah atau kedaluwarsa.' }, 400);
  const row = await c.env.DB.prepare('SELECT id,code_hash,expires_at,attempts FROM password_reset_codes WHERE user_id=? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1').bind(user.id).first<any>();
  if (!row || row.expires_at <= new Date().toISOString() || Number(row.attempts || 0) >= 5) return c.json({ error: 'Kode OTP salah atau kedaluwarsa.' }, 400);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(row.id + ':' + otp + ':' + c.env.SESSION_SECRET));
  const supplied = Array.from(new Uint8Array(digest)).map(v => v.toString(16).padStart(2, '0')).join('');
  if (supplied !== row.code_hash) {
    const failedAt = new Date().toISOString();
    await c.env.DB.prepare('UPDATE password_reset_codes SET attempts=attempts+1,used_at=CASE WHEN attempts+1>=5 THEN ? ELSE used_at END WHERE id=? AND used_at IS NULL AND attempts<5').bind(failedAt, row.id).run();
    return c.json({ error: 'Kode OTP salah atau kedaluwarsa.' }, 400);
  }
  const now = new Date().toISOString(), passwordHash = await hashPassword(password);
  const results = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE users SET password_hash=?,session_version=COALESCE(session_version,0)+1,updated_at=? WHERE id=? AND EXISTS (
      SELECT 1 FROM password_reset_codes WHERE id=? AND user_id=? AND code_hash=? AND used_at IS NULL AND expires_at>? AND attempts<5
    )`).bind(passwordHash, now, user.id, row.id, user.id, supplied, now),
    c.env.DB.prepare('UPDATE password_reset_codes SET used_at=? WHERE id=? AND user_id=? AND code_hash=? AND used_at IS NULL AND expires_at>? AND attempts<5').bind(now, row.id, user.id, supplied, now),
    c.env.DB.prepare('UPDATE password_reset_codes SET used_at=? WHERE user_id=? AND used_at IS NULL').bind(now, user.id)
  ]);
  if (!results[0]?.meta?.changes) return c.json({ error: 'Kode OTP salah atau kedaluwarsa.' }, 400);
  return c.json({ ok: true, message: 'Password berhasil diperbarui. Silakan masuk kembali.' });
});

export { adminRoutes as default, memberRoutes as memberEmailRoutes };
