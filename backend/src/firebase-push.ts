import type { Env } from './types';

function base64Url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function accessToken(env: Env, scope = 'https://www.googleapis.com/auth/firebase.messaging'): Promise<string> {
  const email = String(env.FCM_CLIENT_EMAIL || '').trim();
  const pem = String(env.FCM_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  if (!email || !pem) throw new Error('FCM service account is not configured');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' +
    base64Url(JSON.stringify({
      iss: email,
      scope,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600
    }));
  const keyBytes = Uint8Array.from(
    atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '')),
    ch => ch.charCodeAt(0)
  );
  const key = await crypto.subtle.importKey(
    'pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)
  );
  const assertion = unsigned + '.' + base64Url(new Uint8Array(signature));
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    })
  });
  if (!response.ok) throw new Error('FCM OAuth token request failed: ' + response.status);
  const result = await response.json() as { access_token?: string };
  if (!result.access_token) throw new Error('FCM OAuth token missing');
  return result.access_token;
}


/**
 * Issue a short-lived Firebase custom token for a verified NcPulsa member.
 * The Firebase UID is the immutable NcPulsa member ID; never accept it from the client.
 */
export async function createMemberFirebaseCustomToken(env: Env, memberId: string): Promise<string> {
  const email = String(env.FCM_CLIENT_EMAIL || '').trim();
  const pem = String(env.FCM_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  const projectId = String(env.FCM_PROJECT_ID || '').trim();
  if (!email || !pem || !projectId || !memberId) {
    throw new Error('Firebase service account is not configured');
  }
  const now = Math.floor(Date.now() / 1000);
  const unsigned = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' +
    base64Url(JSON.stringify({
      iss: email,
      sub: email,
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      iat: now,
      exp: now + 600,
      uid: memberId,
      claims: { ncpulsa_member: true }
    }));
  const keyBytes = Uint8Array.from(
    atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '')),
    ch => ch.charCodeAt(0)
  );
  const key = await crypto.subtle.importKey(
    'pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)
  );
  return unsigned + '.' + base64Url(new Uint8Array(signature));
}


/** Short-lived OAuth token for backend-only reads of private Firebase Storage objects. */
export async function createFirebaseStorageReadAccessToken(env: Env): Promise<string> {
  return accessToken(env, 'https://www.googleapis.com/auth/devstorage.read_only');
}

export async function sendMemberPush(
  env: Env,
  userId: string,
  title: string,
  body: string,
  data: Record<string, string> = {}
): Promise<boolean> {
  const projectId = String(env.FCM_PROJECT_ID || '').trim();
  if (!projectId || !env.FCM_CLIENT_EMAIL || !env.FCM_PRIVATE_KEY) {
    console.warn('FCM_NOT_CONFIGURED: push notification skipped');
    return false;
  }
  try {
    // Gunakan satu token perangkat terbaru agar jumlah subrequest selalu terkendali.
    const device = await env.DB.prepare(
      'SELECT token FROM member_push_tokens WHERE user_id=? ORDER BY updated_at DESC LIMIT 1'
    ).bind(userId).first<{ token: string }>();
    if (!device?.token) {
      console.warn('FCM_NO_DEVICE_TOKEN: push notification skipped for member', userId);
      return false;
    }
    const access = await accessToken(env);
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          token: device.token,
          data: { title, body, ...data },
          android: { priority: 'HIGH' }
        }
      })
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error('FCM_SEND_FAILED', response.status, detail.slice(0, 500));
      if (response.status === 404 || response.status === 400 && /UNREGISTERED|registration-token-not-registered/i.test(detail)) {
        await env.DB.prepare('DELETE FROM member_push_tokens WHERE token=?').bind(device.token).run();
        console.warn('FCM_INVALID_DEVICE_TOKEN_REMOVED');
      }
      return false;
    } else {
      console.log('FCM_SEND_SUCCESS', { userId, event: data.event || 'notification' });
      return true;
    }
  } catch (error) {
    // Push adalah fitur tambahan; kegagalannya tidak boleh menggagalkan chat atau transaksi.
    console.error('FCM_SEND_EXCEPTION', error instanceof Error ? error.message : String(error));
    return false;
  }
}

export async function notifyMember(
  env: Env,
  userId: string,
  title: string,
  body: string,
  data: Record<string, string> = {}
): Promise<boolean> {
  await env.DB.prepare('INSERT INTO notifications(id,user_id,title,message,channel,status,created_at) VALUES(?,?,?,?,"push","sent",?)')
    .bind(crypto.randomUUID(), userId, title, body, new Date().toISOString()).run();
  try {
    return await sendMemberPush(env, userId, title, body, data);
  } catch (error) {
    console.error('FCM_NOTIFY_NON_FATAL', error instanceof Error ? error.message : String(error));
    return false;
  }
}

export async function sendTransactionPush(
  env: Env,
  userId: string,
  transactionId: string,
  status: 'success' | 'failed'
): Promise<void> {
  const tx = await env.DB.prepare('SELECT t.destination,t.selling_price,p.name product_name FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.id=? AND t.user_id=?')
    .bind(transactionId, userId).first<any>();
  if (!tx) return;
  const title = status === 'success' ? 'Transaksi berhasil' : 'Transaksi gagal';
  const destination = String(tx.destination || '');
  const masked = destination.length > 4 ? destination.slice(0, 2) + '••••' + destination.slice(-2) : '••••';
  const body = status === 'success'
    ? `${tx.product_name} untuk ${masked} berhasil diproses.`
    : `${tx.product_name} untuk ${masked} gagal. Saldo dikembalikan.`;
  await sendMemberPush(env, userId, title, body, { transaction_id: transactionId, status });
}


export async function sendBroadcastPush(
  env: Env,
  title: string,
  body: string,
  imageUrl?: string
): Promise<{ total: number; sent: number }> {
  const projectId = String(env.FCM_PROJECT_ID || '').trim();
  if (!projectId || !env.FCM_CLIENT_EMAIL || !env.FCM_PRIVATE_KEY) {
    throw new Error('Konfigurasi Firebase Cloud Messaging belum lengkap.');
  }
  const devices = await env.DB.prepare(
    'SELECT token FROM member_push_tokens GROUP BY token ORDER BY MAX(updated_at) DESC'
  ).all<{ token: string }>();
  const tokens = (devices.results || []).map(row => row.token).filter(Boolean);
  if (!tokens.length) return { total: 0, sent: 0 };
  const access = await accessToken(env);
  let sent = 0;
  for (const token of tokens) {
    try {
      const message: Record<string, unknown> = {
        token,
        data: { title, body, event: 'admin_promo', ...(imageUrl ? { image_url: imageUrl } : {}) },
        android: { priority: 'HIGH' }
      };
      if (imageUrl) message.notification = { title, body, image: imageUrl };
      const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message })
      });
      if (response.ok) sent++;
      else {
        const detail = await response.text();
        if (response.status === 404 || response.status === 400 && /UNREGISTERED|registration-token-not-registered/i.test(detail)) {
          await env.DB.prepare('DELETE FROM member_push_tokens WHERE token=?').bind(token).run();
        }
        console.error('FCM_BROADCAST_SEND_FAILED', response.status, detail.slice(0, 250));
      }
    } catch (error) {
      console.error('FCM_BROADCAST_SEND_ERROR', error instanceof Error ? error.message : String(error));
    }
  }
  return { total: tokens.length, sent };
}


/** Send a data-only operational alert to active native admin devices. */
export async function sendAdminPush(
  env: Env,
  title: string,
  body: string,
  data: Record<string, string> = {}
): Promise<{ total: number; sent: number }> {
  const projectId = String(env.FCM_PROJECT_ID || '').trim();
  const event = String(data.event || 'notification').slice(0, 80);
  const requiredProjectId = 'ncpulsa-a67f6';
  if (projectId !== requiredProjectId) {
    console.error('ADMIN_FCM_PROJECT_MISMATCH', {
      event,
      projectIdPresent: Boolean(projectId),
      requiredProjectConfigured: false
    });
    return { total: 0, sent: 0 };
  }
  if (!env.FCM_CLIENT_EMAIL || !env.FCM_PRIVATE_KEY) {
    console.warn('ADMIN_FCM_NOT_CONFIGURED', {
      event,
      projectIdPresent: Boolean(projectId),
      clientEmailPresent: Boolean(env.FCM_CLIENT_EMAIL),
      privateKeyPresent: Boolean(env.FCM_PRIVATE_KEY)
    });
    return { total: 0, sent: 0 };
  }

  let stage = 'device_lookup';
  try {
    const devices = await env.DB.prepare(
      "SELECT t.admin_id,t.token FROM admin_push_tokens t JOIN admins a ON a.id=t.admin_id WHERE a.status='active' ORDER BY t.updated_at DESC"
    ).all<{ admin_id: string; token: string }>();
    const rows = devices.results || [];
    if (!rows.length) {
      console.warn('ADMIN_FCM_NO_ACTIVE_DEVICE_TOKENS', { event });
      return { total: 0, sent: 0 };
    }

    console.log('ADMIN_FCM_SEND_STARTED', { event, deviceCount: rows.length });
    stage = 'oauth';
    const access = await accessToken(env);
    stage = 'fcm_send';
    let sent = 0;

    for (const device of rows) {
      try {
        const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              token: device.token,
              data: { title: title.slice(0, 120), body: body.slice(0, 300), ...data },
              android: { priority: 'HIGH' }
            }
          })
        });

        if (response.ok) {
          sent++;
          console.log('ADMIN_FCM_ACCEPTED', { event, httpStatus: response.status });
        } else {
          const detail = await response.text();
          let errorStatus = 'unknown';
          try {
            const payload = JSON.parse(detail) as {
              error?: { status?: unknown; details?: Array<{ errorCode?: unknown }> };
            };
            const status = payload.error?.status;
            const detailCode = payload.error?.details?.find(item => typeof item.errorCode === 'string')?.errorCode;
            if (typeof status === 'string') errorStatus = status;
            else if (typeof detailCode === 'string') errorStatus = detailCode;
          } catch {
            errorStatus = 'unparseable';
          }

          // Jangan pernah mencatat token perangkat, isi pesan, email, atau kredensial.
          console.error('ADMIN_FCM_REJECTED', {
            event,
            httpStatus: response.status,
            errorStatus
          });
          if (response.status === 404 || response.status === 400 && /UNREGISTERED|registration-token-not-registered/i.test(detail)) {
            await env.DB.prepare('DELETE FROM admin_push_tokens WHERE token=?').bind(device.token).run();
            console.warn('ADMIN_FCM_INVALID_TOKEN_REMOVED', { event });
          }
        }
      } catch (error) {
        console.error('ADMIN_FCM_DEVICE_EXCEPTION', {
          event,
          error: error instanceof Error ? error.message.slice(0, 160) : 'unknown'
        });
      }
    }

    console.log('ADMIN_FCM_SEND_SUMMARY', {
      event,
      total: rows.length,
      sent,
      failed: rows.length - sent
    });
    return { total: rows.length, sent };
  } catch (error) {
    console.error('ADMIN_FCM_SEND_EXCEPTION', {
      event,
      stage,
      error: error instanceof Error ? error.message.slice(0, 160) : 'unknown'
    });
    return { total: 0, sent: 0 };
  }
}
