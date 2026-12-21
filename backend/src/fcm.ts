import type { Env } from './types';

let cachedAccessToken = '';
let cachedExpiry = 0;

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replaceAll('+', '-').replaceAll('/', '_');
}
function encodeJson(value: unknown): string {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}
function pemBytes(pem: string): Uint8Array {
  const body = pem.split('-----BEGIN PRIVATE KEY-----').join('').split('-----END PRIVATE KEY-----').join('').replaceAll(' ', '').replaceAll(String.fromCharCode(10), '').replaceAll(String.fromCharCode(13), '').replaceAll(String.fromCharCode(9), '');
  const binary = atob(body);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function googleAccessToken(env: Env, account: any): Promise<string> {
  if (cachedAccessToken && Date.now() < cachedExpiry - 60_000) return cachedAccessToken;
  const now = Math.floor(Date.now() / 1000);
  const header = encodeJson({ alg: 'RS256', typ: 'JWT' });
  const claims = encodeJson({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  });
  const unsigned = header + '.' + claims;
  const key = await crypto.subtle.importKey(
    'pkcs8', pemBytes(account.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)
  ));
  const assertion = unsigned + '.' + base64Url(signature);
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    })
  });
  if (!response.ok) throw new Error('FCM OAuth gagal');
  const token = await response.json() as { access_token: string; expires_in?: number };
  cachedAccessToken = token.access_token;
  cachedExpiry = Date.now() + Math.max(60, Number(token.expires_in || 3600)) * 1000;
  return cachedAccessToken;
}

export async function saveAdminFcmToken(env: Env, adminId: string, token: string, platform = 'android') {
  if (token.length < 100 || token.length > 4096 || /\\s/.test(token)) throw new Error('Token perangkat tidak valid');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  const id = 'fcm_' + [...digest].map(x => x.toString(16).padStart(2, '0')).join('');
  const config = JSON.stringify({ token, admin_id: adminId, platform: platform === 'android' ? 'android' : 'unknown' });
  await env.DB.prepare(
    'INSERT INTO scheduled_jobs(id,job_type,schedule,enabled,config_json,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET enabled=1,config_json=excluded.config_json,updated_at=excluded.updated_at'
  ).bind(id, 'admin_fcm_token', 'event', 1, config, new Date().toISOString()).run();
  return id;
}
export async function removeAdminFcmToken(env: Env, adminId: string, token: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  const id = 'fcm_' + [...digest].map(x => x.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare(
    'DELETE FROM scheduled_jobs WHERE id=? AND job_type=? AND json_extract(config_json, "$.admin_id")=?'
  ).bind(id, 'admin_fcm_token', adminId).run();
}
export async function notifyAdminDeposit(env: Env, event: 'deposit.created' | 'deposit.approved' | 'deposit.rejected', data: { id: string; amount: number; username?: string }) {
  if (!env.FCM_SERVICE_ACCOUNT_JSON) return;
  let account: any;
  try { account = JSON.parse(env.FCM_SERVICE_ACCOUNT_JSON); } catch { return; }
  if (!account.project_id || !account.client_email || !account.private_key) return;
  const rows = await env.DB.prepare(
    'SELECT id,config_json FROM scheduled_jobs WHERE job_type=? AND enabled=1'
  ).bind('admin_fcm_token').all<any>();
  if (!rows.results?.length) return;
  const accessToken = await googleAccessToken(env, account);
  const title = event === 'deposit.created' ? 'Deposit baru masuk'
    : event === 'deposit.approved' ? 'Deposit disetujui' : 'Deposit ditolak';
  const body = 'Rp ' + Math.max(0, Math.trunc(data.amount)).toLocaleString('id-ID')
    + (data.username ? ' • @' + data.username.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 32) : '')
    + (event === 'deposit.created' ? ' • Menunggu persetujuan' : '');
  await Promise.all(rows.results.map(async row => {
    try {
      const config = JSON.parse(row.config_json || '{}');
      if (!config.token) return;
      const response = await fetch('https://fcm.googleapis.com/v1/projects/' + encodeURIComponent(account.project_id) + '/messages:send', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token: config.token,
            notification: { title, body },
            data: { event, deposit_id: data.id, amount: String(data.amount), username: String(data.username || '') },
            android: { priority: 'high', notification: { channel_id: 'ncpulsa_deposits', sound: 'default' } }
          }
        })
      });
      if (response.status === 404 || response.status === 400) {
        const err = await response.text();
        if (/UNREGISTERED|INVALID_ARGUMENT/.test(err)) await env.DB.prepare('DELETE FROM scheduled_jobs WHERE id=? AND job_type=?').bind(row.id, 'admin_fcm_token').run();
      }
    } catch { /* Push is best-effort; deposit processing must remain successful. */ }
  }));
}
