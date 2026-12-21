import { Hono } from 'hono';
import type { Env } from './types';
import { auth, audit, decryptSecret, encryptSecret } from './security';

const r = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
r.use('*', async (c, next) => {
  const path = new URL(c.req.url).pathname;
  // Google redirects to this endpoint without the native app's HttpOnly session cookie.
  // The callback performs its own one-time state and Super Admin checks below.
  if (c.req.method === 'GET' && path === '/api/drive/oauth/callback') return next();
  return auth(c, next);
});

const REDIRECT_URI = 'https://ncpulsa-api.ncpulsa.workers.dev/api/drive/oauth/callback';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file openid email';

type DriveSettings = {
  client_id: string;
  client_secret_encrypted: string;
  refresh_token_encrypted: string | null;
  google_email: string | null;
  folder_id?: string | null;
};

function isSuperAdmin(c: any) {
  return c.get('admin')?.role === 'Super Admin';
}

function randomState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let raw = '';
  for (const byte of bytes) raw += String.fromCharCode(byte);
  return btoa(raw).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(v => v.toString(16).padStart(2, '0')).join('');
}

async function readSettings(env: Env): Promise<DriveSettings | null> {
  return env.DB.prepare(
    'SELECT client_id,client_secret_encrypted,refresh_token_encrypted,google_email,folder_id FROM google_drive_settings WHERE id=1'
  ).first<DriveSettings>();
}

async function createAuthorizationUrl(c: any, settings: DriveSettings): Promise<string> {
  const state = randomState();
  const now = new Date();
  await c.env.DB.prepare(
    'INSERT INTO google_drive_oauth_states(state_hash,admin_id,expires_at,created_at) VALUES(?,?,?,?)'
  ).bind(await sha256(state), c.get('admin').id, new Date(now.getTime() + 10 * 60 * 1000).toISOString(), now.toISOString()).run();

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', settings.client_id);
  url.searchParams.set('redirect_uri', REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', DRIVE_SCOPE);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('state', state);
  return url.toString();
}

export async function getDriveAccessToken(env: Env): Promise<{ accessToken: string; settings: DriveSettings }> {
  const settings = await readSettings(env);
  if (!settings) throw new Error('DRIVE_NOT_CONFIGURED');
  if (!settings.refresh_token_encrypted) throw new Error('DRIVE_NOT_CONNECTED');
  const [clientSecret, refreshToken] = await Promise.all([
    decryptSecret(settings.client_secret_encrypted, env.SESSION_SECRET),
    decryptSecret(settings.refresh_token_encrypted, env.SESSION_SECRET)
  ]);
  const body = new URLSearchParams({
    client_id: settings.client_id,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token'
  });
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({})) as Record<string, any>;
  if (!response.ok || !data.access_token) {
    console.error('GOOGLE_DRIVE_TOKEN_REFRESH_FAILED', response.status, data.error || 'unknown');
    throw new Error('DRIVE_TOKEN_REFRESH_FAILED');
  }
  return { accessToken: String(data.access_token), settings };
}

export async function uploadPrivateDriveFile(env: Env, name: string, mimeType: string, bytes: Uint8Array): Promise<string> {
  const { accessToken, settings } = await getDriveAccessToken(env);
  let folderId = settings.folder_id || '';
  if (!folderId) {
    const createFolder = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST', headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'NcPulsa - Verifikasi Identitas', mimeType: 'application/vnd.google-apps.folder' }),
      signal: AbortSignal.timeout(15000)
    });
    const folder = await createFolder.json().catch(() => ({})) as Record<string, any>;
    if (!createFolder.ok || !folder.id) throw new Error('DRIVE_FOLDER_CREATE_FAILED');
    folderId = String(folder.id);
    await env.DB.prepare('UPDATE google_drive_settings SET folder_id=?,updated_at=? WHERE id=1').bind(folderId, new Date().toISOString()).run();
  }
  const boundary = 'ncpulsa_' + crypto.randomUUID().replaceAll('-', '');
  const metadata = JSON.stringify({ name, mimeType, parents: [folderId] });
  const encoder = new TextEncoder();
  const prefix = encoder.encode('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + metadata + '\r\n--' + boundary + '\r\nContent-Type: ' + mimeType + '\r\n\r\n');
  const suffix = encoder.encode('\r\n--' + boundary + '--');
  const body = new Uint8Array(prefix.length + bytes.length + suffix.length);
  body.set(prefix, 0); body.set(bytes, prefix.length); body.set(suffix, prefix.length + bytes.length);
  const uploadBody = new ArrayBuffer(body.byteLength);
  new Uint8Array(uploadBody).set(body);
  const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST', headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'multipart/related; boundary=' + boundary },
    body: uploadBody, signal: AbortSignal.timeout(30000)
  });
  const data = await response.json().catch(() => ({})) as Record<string, any>;
  if (!response.ok || !data.id) { console.error('GOOGLE_DRIVE_UPLOAD_FAILED', response.status); throw new Error('DRIVE_UPLOAD_FAILED'); }
  return String(data.id);
}

export async function downloadPrivateDriveFile(env: Env, fileId: string): Promise<Response> {
  const { accessToken } = await getDriveAccessToken(env);
  const response = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?alt=media', {
    headers: { Authorization: 'Bearer ' + accessToken }, signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) { console.error('GOOGLE_DRIVE_DOWNLOAD_FAILED', response.status); throw new Error('DRIVE_DOWNLOAD_FAILED'); }
  return response;
}

export async function deletePrivateDriveFile(env: Env, fileId: string): Promise<void> {
  const { accessToken } = await getDriveAccessToken(env);
  const response = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId), {
    method: 'DELETE', headers: { Authorization: 'Bearer ' + accessToken }, signal: AbortSignal.timeout(15000)
  });
  if (!response.ok && response.status !== 404) { console.error('GOOGLE_DRIVE_DELETE_FAILED', response.status); throw new Error('DRIVE_DELETE_FAILED'); }
}

function page(message: string, success: boolean): Response {
  const title = success ? 'Google Drive terhubung' : 'Koneksi Google Drive gagal';
  const color = success ? '#137a4b' : '#b42318';
  const safeMessage = message.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return new Response(`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font-family:system-ui;background:#f3f7f8;margin:0;padding:32px;color:#18212b"><main style="max-width:520px;margin:8vh auto;background:white;padding:28px;border-radius:16px;box-shadow:0 8px 30px #10203014"><h2 style="color:${color}">${title}</h2><p>${safeMessage}</p><a href="https://ncpulsa-admin-panel.pages.dev" style="display:inline-block;background:#17A2B8;color:white;text-decoration:none;padding:12px 18px;border-radius:9px">Kembali ke Admin NcPulsa</a></main></body></html>`, {
    status: success ? 200 : 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  });
}

r.get('/config', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin yang dapat mengatur Google Drive.' }, 403);
  const settings = await readSettings(c.env);
  return c.json({
    configured: Boolean(settings),
    client_id: settings?.client_id || '',
    secret_saved: Boolean(settings?.client_secret_encrypted),
    connected: Boolean(settings?.refresh_token_encrypted),
    google_email: settings?.google_email || null
  });
});

r.put('/config', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin yang dapat mengubah pengaturan Google Drive.' }, 403);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const clientId = String(body.client_id || '').trim();
  const clientSecret = String(body.client_secret || '').trim();
  if (clientId.length > 300 || !/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    return c.json({ error: 'Google OAuth Client ID tidak valid. Gunakan Client ID Web dari proyek NcPulsa.' }, 400);
  }
  if (clientSecret && (clientSecret.length < 10 || clientSecret.length > 512)) {
    return c.json({ error: 'Client Secret tidak valid.' }, 400);
  }
  const existing = await readSettings(c.env);
  if (!existing && !clientSecret) return c.json({ error: 'Client Secret wajib diisi saat konfigurasi pertama.' }, 400);
  if (existing && existing.client_id !== clientId && !clientSecret) return c.json({ error: 'Client Secret baru wajib diisi jika Client ID diganti.' }, 400);
  const encryptedSecret = clientSecret
    ? await encryptSecret(clientSecret, c.env.SESSION_SECRET)
    : existing!.client_secret_encrypted;
  const clientChanged = Boolean(existing && existing.client_id !== clientId);
  const now = new Date().toISOString();
  await c.env.DB.prepare(`
    INSERT INTO google_drive_settings(id,client_id,client_secret_encrypted,refresh_token_encrypted,google_email,updated_at)
    VALUES(1,?,?,NULL,NULL,?)
    ON CONFLICT(id) DO UPDATE SET
      client_id=excluded.client_id,
      client_secret_encrypted=excluded.client_secret_encrypted,
      refresh_token_encrypted=CASE WHEN ? THEN NULL ELSE google_drive_settings.refresh_token_encrypted END,
      google_email=CASE WHEN ? THEN NULL ELSE google_drive_settings.google_email END,
      folder_id=CASE WHEN ? THEN NULL ELSE google_drive_settings.folder_id END,
      updated_at=excluded.updated_at
  `).bind(clientId, encryptedSecret, now, clientChanged ? 1 : 0, clientChanged ? 1 : 0, clientChanged ? 1 : 0).run();
  await audit(c, 'google_drive.credentials_updated', 'google_drive', '1', { client_changed: clientChanged, secret_updated: Boolean(clientSecret) });
  return c.json({ ok: true, message: 'Kredensial Google Drive tersimpan terenkripsi di D1. Secret tidak ditampilkan kembali.', configured: true, connected: clientChanged ? false : Boolean(existing?.refresh_token_encrypted) });
});

r.get('/oauth/start', async c => {
  if (!isSuperAdmin(c)) return c.text('Akses hanya untuk Super Admin.', 403);
  const settings = await readSettings(c.env);
  if (!settings) return c.text('Simpan Client ID dan Client Secret terlebih dahulu di panel NcPulsa.', 400);
  return c.redirect(await createAuthorizationUrl(c, settings), 302);
});

// Native clients call this with their authenticated session, then open the returned
// Google authorization URL in the system browser. The session cookie never leaves the app.
r.get('/oauth/start-url', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Akses hanya untuk Super Admin.' }, 403);
  const settings = await readSettings(c.env);
  if (!settings) return c.json({ error: 'Simpan Client ID dan Client Secret terlebih dahulu di panel NcPulsa.' }, 400);
  return c.json({ authorization_url: await createAuthorizationUrl(c, settings) });
});

r.get('/oauth/callback', async c => {
  const state = String(c.req.query('state') || '');
  if (!state || state.length > 200) return page('Respons OAuth tidak lengkap atau kode keamanan tidak valid. Silakan ulangi koneksi dari aplikasi.', false);

  const stateHash = await sha256(state);
  const now = new Date().toISOString();
  const stateRecord = await c.env.DB.prepare(
    'SELECT admin_id FROM google_drive_oauth_states WHERE state_hash=? AND used_at IS NULL AND expires_at>?'
  ).bind(stateHash, now).first<{ admin_id: string }>();
  if (!stateRecord?.admin_id) return page('Kode keamanan tidak ditemukan, sudah digunakan, atau kedaluwarsa. Ulangi koneksi dari aplikasi.', false);

  // Claim atomically before processing either Google's success or denial response.
  const claimed = await c.env.DB.prepare(
    'UPDATE google_drive_oauth_states SET used_at=? WHERE state_hash=? AND admin_id=? AND used_at IS NULL AND expires_at>?'
  ).bind(now, stateHash, stateRecord.admin_id, now).run();
  if (!claimed.meta.changes) return page('Kode keamanan sudah digunakan atau kedaluwarsa. Ulangi koneksi dari aplikasi.', false);

  // The state is bound to the Super Admin who initiated the flow. Re-check current
  // account status and role because the browser callback intentionally has no session.
  const admin = await c.env.DB.prepare(
    'SELECT a.id FROM admins a JOIN admin_roles ar ON ar.admin_id=a.id JOIN roles r ON r.id=ar.role_id WHERE a.id=? AND a.status="active" AND r.name="Super Admin" LIMIT 1'
  ).bind(stateRecord.admin_id).first<{ id: string }>();
  if (!admin?.id) return page('Akun admin pemulai tidak lagi aktif sebagai Super Admin. Hubungkan ulang menggunakan akun Super Admin aktif.', false);
  c.set('admin', { id: admin.id, role: 'Super Admin', permissions: [] });

  const oauthError = c.req.query('error');
  if (oauthError) {
    await audit(c, 'google_drive.oauth_cancelled', 'google_drive', '1', { reason: String(oauthError).slice(0, 80) });
    return page(oauthError === 'access_denied' ? 'Izin Google Drive dibatalkan. Tidak ada perubahan pada data.' : 'Google tidak menyelesaikan proses otorisasi.', false);
  }

  const code = String(c.req.query('code') || '');
  if (!code || code.length > 4096) return page('Kode otorisasi Google tidak lengkap. Silakan ulangi koneksi dari aplikasi.', false);
  const settings = await readSettings(c.env);
  if (!settings) return page('Kredensial Google Drive belum tersimpan.', false);

  try {
    const clientSecret = await decryptSecret(settings.client_secret_encrypted, c.env.SESSION_SECRET);
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: settings.client_id,
        client_secret: clientSecret,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code'
      }),
      signal: AbortSignal.timeout(15000)
    });
    const tokenData = await tokenResponse.json().catch(() => ({})) as Record<string, any>;
    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error('GOOGLE_DRIVE_OAUTH_EXCHANGE_FAILED', tokenResponse.status, tokenData.error || 'unknown');
      await audit(c, 'google_drive.oauth_failed', 'google_drive', '1', { reason: 'token_exchange_rejected', http_status: tokenResponse.status });
      return page('Google menolak pertukaran kode OAuth. Periksa Client ID, Client Secret, dan Redirect URI.', false);
    }
    const oldRefresh = settings.refresh_token_encrypted
      ? await decryptSecret(settings.refresh_token_encrypted, c.env.SESSION_SECRET)
      : '';
    const refreshToken = String(tokenData.refresh_token || oldRefresh);
    if (!refreshToken) return page('Google tidak mengirim refresh token. Coba Hubungkan Google Drive sekali lagi dan pastikan akun memberi izin Drive.', false);

    let email = '';
    const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + String(tokenData.access_token) },
      signal: AbortSignal.timeout(10000)
    });
    if (profileResponse.ok) {
      const profile = await profileResponse.json() as Record<string, any>;
      email = String(profile.email || '');
    }
    const encryptedRefresh = await encryptSecret(refreshToken, c.env.SESSION_SECRET);
    await c.env.DB.prepare(
      'UPDATE google_drive_settings SET refresh_token_encrypted=?,google_email=?,updated_at=? WHERE id=1'
    ).bind(encryptedRefresh, email || null, new Date().toISOString()).run();
    await audit(c, 'google_drive.connected', 'google_drive', '1', { google_email: email || null });
    return page(email ? 'Akun ' + email + ' berhasil dihubungkan. Kredensial disimpan terenkripsi dan Drive tetap privat. Kembali ke aplikasi NcPulsa Admin untuk memeriksa status.' : 'Akun Google berhasil dihubungkan. Drive tetap privat. Kembali ke aplikasi NcPulsa Admin untuk memeriksa status.', true);
  } catch (error) {
    console.error('GOOGLE_DRIVE_OAUTH_CALLBACK_FAILED', error instanceof Error ? error.message : String(error));
    await audit(c, 'google_drive.oauth_failed', 'google_drive', '1', { reason: 'callback_exception' });
    return page('Proses koneksi Google Drive gagal. Periksa konfigurasi lalu coba kembali.', false);
  }
});

r.get('/status', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const settings = await readSettings(c.env);
  if (!settings) return c.json({ configured: false, connected: false, message: 'Kredensial belum diatur.' });
  if (!settings.refresh_token_encrypted) return c.json({ configured: true, connected: false, google_email: null, message: 'Akun Google belum dihubungkan.' });
  try {
    const { accessToken } = await getDriveAccessToken(c.env);
    const response = await fetch('https://www.googleapis.com/drive/v3/files?pageSize=1&fields=files(id)', {
      headers: { Authorization: 'Bearer ' + accessToken },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) {
      console.error('GOOGLE_DRIVE_LIST_TEST_FAILED', response.status);
      return c.json({ configured: true, connected: false, google_email: settings.google_email, message: 'Token tersimpan, tetapi Google Drive belum dapat diakses. Hubungkan ulang akun.' });
    }
    return c.json({ configured: true, connected: true, google_email: settings.google_email, message: 'Google Drive terhubung dan dapat diakses.' });
  } catch {
    return c.json({ configured: true, connected: false, google_email: settings.google_email, message: 'Koneksi Google Drive perlu diperbarui. Hubungkan ulang akun.' });
  }
});

r.post('/disconnect', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  await c.env.DB.prepare('UPDATE google_drive_settings SET refresh_token_encrypted=NULL,google_email=NULL,updated_at=? WHERE id=1')
    .bind(new Date().toISOString()).run();
  await audit(c, 'google_drive.disconnected', 'google_drive', '1');
  return c.json({ ok: true, message: 'Akun Google Drive dilepas dari NcPulsa. File di Drive tidak dihapus.' });
});

export default r;
