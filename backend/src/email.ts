import { Hono } from 'hono';
import type { Env } from './types';
import { auth, hashPassword } from './security';

const adminRoutes = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
const memberRoutes = new Hono<{ Bindings: Env }>();

// Protect administrative email status and test-send endpoints with the existing session auth.
adminRoutes.use('*', auth);

async function sendMail(env: Env, to: string, subject: string, text: string): Promise<void> {
  if (!env.MAIL_BRIDGE_URL || !env.MAIL_BRIDGE_SECRET) throw new Error('MAIL_BRIDGE_NOT_CONFIGURED');
  const response = await fetch(env.MAIL_BRIDGE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-NcPulsa-Mail-Secret': env.MAIL_BRIDGE_SECRET },
    body: JSON.stringify({ to, subject, text })
  });
  if (!response.ok) throw new Error('MAIL_BRIDGE_HTTP_' + response.status);
}

adminRoutes.get('/status', c => {
  if (c.get('admin')?.role !== 'Super Admin') return c.json({ error: 'Hanya Super Admin yang dapat melihat pengaturan email.' }, 403);
  return c.json({
  configured: Boolean(c.env.MAIL_BRIDGE_URL && c.env.MAIL_BRIDGE_SECRET),
  from: 'noreply@ncpulsa.my.id',
  smtp_host: 'mail.ncpulsa.my.id',
  smtp_port: 465,
  encryption: 'SSL'
  });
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
    return c.json({ error: 'Pengiriman gagal. Periksa konfigurasi penghubung email di hosting.' }, 502);
  }
});

memberRoutes.post('/forgot-password', async c => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190)
    return c.json({ error: 'Masukkan alamat email yang valid.' }, 400);

  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const attempts = await c.env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND created_at>?')
    .bind('password-reset:' + ip, since).first<any>();
  if (Number(attempts?.n || 0) >= 5) return c.json({ error: 'Terlalu banyak permintaan. Coba lagi satu jam.' }, 429);
  await c.env.DB.prepare('INSERT INTO login_attempts(ip,success,created_at) VALUES(?,0,?)')
    .bind('password-reset:' + ip, new Date().toISOString()).run();

  const user = await c.env.DB.prepare("SELECT id,email,name FROM users WHERE email=? AND status='active'").bind(email).first<any>();
  // Use the same response whether the account exists or not to avoid account enumeration.
  if (!user) return c.json({ ok: true, message: 'Jika email terdaftar, kode pemulihan akan dikirim.' });

  const otp = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
  const id = crypto.randomUUID(), now = new Date().toISOString();
  const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id + ':' + otp + ':' + c.env.SESSION_SECRET));
  const codeHash = Array.from(new Uint8Array(digest)).map(v => v.toString(16).padStart(2, '0')).join('');

  await c.env.DB.prepare("UPDATE password_reset_codes SET used_at=? WHERE user_id=? AND used_at IS NULL")
    .bind(now, user.id).run();
  await c.env.DB.prepare('INSERT INTO password_reset_codes(id,user_id,code_hash,expires_at,created_at) VALUES(?,?,?,?,?)')
    .bind(id, user.id, codeHash, expires, now).run();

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

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(otp))
    return c.json({ error: 'Email atau kode OTP tidak valid.' }, 400);
  if (password.length < 8 || password.length > 128)
    return c.json({ error: 'Password baru minimal 8 karakter.' }, 400);

  const user = await c.env.DB.prepare("SELECT id FROM users WHERE email=? AND status='active'").bind(email).first<any>();
  if (!user) return c.json({ error: 'Kode OTP salah atau kedaluwarsa.' }, 400);

  const row = await c.env.DB.prepare('SELECT id,code_hash,expires_at,attempts FROM password_reset_codes WHERE user_id=? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1')
    .bind(user.id).first<any>();
  if (!row || row.expires_at <= new Date().toISOString() || Number(row.attempts || 0) >= 5)
    return c.json({ error: 'Kode OTP salah atau kedaluwarsa.' }, 400);

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(row.id + ':' + otp + ':' + c.env.SESSION_SECRET));
  const supplied = Array.from(new Uint8Array(digest)).map(v => v.toString(16).padStart(2, '0')).join('');

  if (supplied !== row.code_hash) {
    // Increment in SQL so simultaneous wrong guesses cannot overwrite each other's counter.
    const failedAt = new Date().toISOString();
    await c.env.DB.prepare('UPDATE password_reset_codes SET attempts=attempts+1,used_at=CASE WHEN attempts+1>=5 THEN ? ELSE used_at END WHERE id=? AND used_at IS NULL AND attempts<5')
      .bind(failedAt, row.id).run();
    return c.json({ error: 'Kode OTP salah atau kedaluwarsa.' }, 400);
  }

  // D1 batch is transactional. The conditional user update and code consumption
  // make the OTP single-use even when two reset requests arrive concurrently.
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(password);
  const results = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE users SET password_hash=?,session_version=COALESCE(session_version,0)+1,updated_at=?
      WHERE id=? AND EXISTS (
        SELECT 1 FROM password_reset_codes
        WHERE id=? AND user_id=? AND code_hash=? AND used_at IS NULL
          AND expires_at>? AND attempts<5
      )`).bind(passwordHash, now, user.id, row.id, user.id, supplied, now),
    c.env.DB.prepare('UPDATE password_reset_codes SET used_at=? WHERE id=? AND user_id=? AND code_hash=? AND used_at IS NULL AND expires_at>? AND attempts<5')
      .bind(now, row.id, user.id, supplied, now),
    c.env.DB.prepare('UPDATE password_reset_codes SET used_at=? WHERE user_id=? AND used_at IS NULL')
      .bind(now, user.id)
  ]);

  if (!results[0]?.meta?.changes) {
    return c.json({ error: 'Kode OTP salah atau kedaluwarsa.' }, 400);
  }
  return c.json({ ok: true, message: 'Password berhasil diperbarui. Silakan masuk kembali.' });
});

export { adminRoutes as default, memberRoutes as memberEmailRoutes };
