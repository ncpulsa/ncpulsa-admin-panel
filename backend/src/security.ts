
import type { Context, MiddlewareHandler } from 'hono';
import type { Env, Admin } from './types';

const enc = new TextEncoder();

export function b64(bytes: Uint8Array) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export function unb64(s: string) {
  const raw = atob(s.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

export async function encryptSecret(value: string, secret: string) {
  const material = await crypto.subtle.digest('SHA-256', enc.encode(secret));
  const key = await crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(value));
  return `v1.${b64(iv)}.${b64(new Uint8Array(encrypted))}`;
}

export async function decryptSecret(value: string, secret: string) {
  const [version, ivText, dataText] = value.split('.');
  if (version !== 'v1' || !ivText || !dataText) throw new Error('Format secret terenkripsi tidak valid');
  const material = await crypto.subtle.digest('SHA-256', enc.encode(secret));
  const key = await crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['decrypt']);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(ivText) }, key, unb64(dataText));
  return new TextDecoder().decode(decrypted);
}

export async function hashPassword(password: string) {
  const iterations = 100000;
  const salt = crypto.getRandomValues(new Uint8Array(16));

  const material = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256'
    },
    material,
    256
  );

  return `pbkdf2_sha256$${iterations}$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [alg, it, salt, expected] = stored.split('$');

  if (alg !== 'pbkdf2_sha256' || !it || !salt || !expected) {
    return false;
  }

  const iterations = Number(it);

  if (!Number.isInteger(iterations) || iterations < 1 || iterations > 100000) {
    return false;
  }

  const material = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: unb64(salt),
      iterations,
      hash: 'SHA-256'
    },
    material,
    256
  );

  return b64(new Uint8Array(bits)) === expected;
}

async function sign(value: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    {
      name: 'HMAC',
      hash: 'SHA-256'
    },
    false,
    ['sign']
  );

  return b64(
    new Uint8Array(
      await crypto.subtle.sign('HMAC', key, enc.encode(value))
    )
  );
}

export async function createSession(env: Env, adminId: string, audience: 'admin' | 'member' = 'admin') {
  const exp = Math.floor(Date.now() / 1000) +
    Number(env.SESSION_TTL_SECONDS || 28800);

  const payload = b64(enc.encode(JSON.stringify({
    sub: adminId,
    aud: audience,
    exp,
    nonce: crypto.randomUUID()
  })));

  return `${payload}.${await sign(payload, env.SESSION_SECRET)}`;
}

async function hashSessionToken(token: string) {
  return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token))));
}

/** Persistent admin sessions are revocable through scheduled_jobs; member sessions keep their normal TTL. */
export async function createPersistentAdminSession(env: Env, db: D1Database, adminId: string) {
  const sid = crypto.randomUUID();
  const maxAge = 2147483647; // Long-lived client cookie; the server-side record is revoked on logout.
  const payload = b64(enc.encode(JSON.stringify({
    sub: adminId,
    aud: 'admin',
    sid,
    nonce: crypto.randomUUID()
  })));
  const token = `${payload}.${await sign(payload, env.SESSION_SECRET)}`;
  const now = new Date().toISOString();
  await db.prepare(
    'INSERT INTO scheduled_jobs(id,job_type,schedule,enabled,config_json,updated_at) VALUES(?,?,?,?,?,?)'
  ).bind(sid, 'admin_session', 'persistent', 1, JSON.stringify({
    admin_id: adminId,
    token_hash: await hashSessionToken(token),
    created_at: now
  }), now).run();
  return { token, maxAge };
}

export async function readSessionDetails(env: Env, token: string, audience: 'admin' | 'member' = 'admin') {
  const [payload, sig] = token.split('.');
  if (!payload || !sig || await sign(payload, env.SESSION_SECRET) !== sig) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(unb64(payload)));
    const audienceMatches = p.aud === audience || (audience === 'admin' && p.aud === undefined);
    const persistent = typeof p.sid === 'string';
    if (!audienceMatches || typeof p.sub !== 'string' || (!persistent && !(p.exp > Date.now() / 1000))) return null;
    return { id: p.sub as string, sid: typeof p.sid === 'string' ? p.sid : null };
  } catch {
    return null;
  }
}

export async function readSession(env: Env, token: string, audience: 'admin' | 'member' = 'admin') {
  const details = await readSessionDetails(env, token, audience);
  return details?.id || null;
}

export const auth: MiddlewareHandler<{
  Bindings: Env;
  Variables: { admin: Admin }
}> = async (c, next) => {
  const token = c.req.header('Cookie')
    ?.split(';')
    .map(x => x.trim())
    .find(x => x.startsWith('np_session='))
    ?.slice(11);

  if (!token) {
    return c.json({ error: 'Autentikasi diperlukan' }, 401);
  }

  const session = await readSessionDetails(c.env, token);
  const id = session?.id;

  if (!id) {
    return c.json({ error: 'Sesi tidak valid atau kedaluwarsa' }, 401);
  }

  // New persistent admin sessions must have a live server-side record.
  // Legacy sessions without sid remain valid only until their original expiry.
  if (session.sid) {
    const stored = await c.env.DB.prepare(
      'SELECT config_json FROM scheduled_jobs WHERE id=? AND job_type=? AND enabled=1'
    ).bind(session.sid, 'admin_session').first<any>();
    let config: any = {};
    try { config = JSON.parse(String(stored?.config_json || '{}')); } catch {}
    if (!stored || config.admin_id !== id || config.token_hash !== await hashSessionToken(token)) {
      return c.json({ error: 'Sesi telah dicabut atau tidak valid. Silakan login kembali.' }, 401);
    }
  }

  const row = await c.env.DB.prepare(
    'SELECT a.id,a.username,a.display_name,r.name AS role FROM admins a LEFT JOIN admin_roles ar ON ar.admin_id=a.id LEFT JOIN roles r ON r.id=ar.role_id WHERE a.id=? AND a.status="active"'
  ).bind(id).first<any>();

  if (!row) {
    return c.json({ error: 'Admin tidak ditemukan' }, 401);
  }

  const perms = await c.env.DB.prepare(
    'SELECT p.code FROM permissions p JOIN role_permissions rp ON rp.permission_id=p.id JOIN roles r ON r.id=rp.role_id JOIN admin_roles ar ON ar.role_id=r.id WHERE ar.admin_id=?'
  ).bind(id).all<any>();

  c.set('admin', {
    ...row,
    permissions: perms.results.map((x: any) => x.code)
  });

  await next();
};

export function requirePermission(
  code: string
): MiddlewareHandler<{
  Bindings: Env;
  Variables: { admin: Admin }
}> {
  return async (c, next) => {
    const a = c.get('admin');

    if (a.role !== 'Super Admin' && !a.permissions.includes(code)) {
      return c.json({ error: 'Tidak memiliki izin' }, 403);
    }

    await next();
  };
}

export async function audit(
  c: Context<{ Bindings: Env; Variables: { admin: any } }, any, {}>,
  action: string,
  entity?: string,
  entityId?: string,
  details?: unknown
) {
  await c.env.DB.prepare(
    'INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,ip,created_at) VALUES(?,?,?,?,?,?,?,?)'
  ).bind(
    crypto.randomUUID(),
    c.get('admin')?.id || null,
    action,
    entity || null,
    entityId || null,
    details ? JSON.stringify(details) : null,
    c.req.header('CF-Connecting-IP') || null,
    new Date().toISOString()
  ).run();
}

export function jsonError(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

/**
 * Check an exact HTTPS origin against the configured admin app origin allowlist.
 * Kept separate from the Worker entrypoint helper so admin-only routes can enforce
 * the same origin policy without importing the entrypoint module.
 */
function isExactHttpsOrigin(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:'
      && parsed.origin === value
      && parsed.username === ''
      && parsed.password === '';
  } catch {
    return false;
  }
}

export function isAllowedAppOrigin(origin: string | undefined, configuredOrigin: string, additionalOrigins = ''): boolean {
  if (!isExactHttpsOrigin(origin)) return false;
  if (isExactHttpsOrigin(configuredOrigin) && origin === configuredOrigin) return true;
  return additionalOrigins
    .split(',')
    .map(value => value.trim())
    .filter(isExactHttpsOrigin)
    .some(value => value === origin);
}
