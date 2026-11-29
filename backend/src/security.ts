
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
  try {
    if (typeof password !== 'string' || typeof stored !== 'string' || stored.length > 256) return false;
    const parts = stored.split('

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
  // Member sessions are isolated from the admin TTL. The persisted version
  // allows password recovery to revoke every previously issued member token.
  const ttlSeconds = audience === 'member'
    ? Number(env.MEMBER_SESSION_TTL_SECONDS || 2592000)
    : Number(env.SESSION_TTL_SECONDS || 2592000);
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sessionVersion = audience === 'member'
    ? Number((await env.DB.prepare('SELECT session_version FROM users WHERE id=?').bind(adminId).first<{session_version:number}>())?.session_version ?? 0)
    : undefined;

  const payload = b64(
    enc.encode(
      JSON.stringify({
        sub: adminId,
        aud: audience,
        exp,
        nonce: crypto.randomUUID(),
        ...(audience === 'member' ? { sv: sessionVersion } : {})
      })
    )
  );

  return `${payload}.${await sign(payload, env.SESSION_SECRET)}`;
}

export async function refreshSession(env: Env, token: string, audience: 'admin' | 'member' = 'member') {
  const id = await readSession(env, token, audience);
  if (!id) return null;
  try {
    const payload = token.split('.')[0];
    const claims = JSON.parse(new TextDecoder().decode(unb64(payload)));
    const remaining = Number(claims.exp) - Math.floor(Date.now() / 1000);
    // Keep active sessions rolling, but renew only during the final 7 days.
    const refreshWindow = 7 * 24 * 60 * 60;
    return remaining <= refreshWindow
      ? await createSession(env, id, audience)
      : token;
  } catch {
    return null;
  }
}

export async function readSession(env: Env, token: string, audience: 'admin' | 'member' = 'admin') {
  const [payload, sig] = token.split('.');

  if (!payload || !sig || await sign(payload, env.SESSION_SECRET) !== sig) {
    return null;
  }

  try {
    const p = JSON.parse(
      new TextDecoder().decode(unb64(payload))
    );
    // Accept legacy audience-less tokens only for admin sessions during migration.
    const audienceMatches = p.aud === audience || (audience === 'admin' && p.aud === undefined);
    if (!audienceMatches || p.exp <= Date.now() / 1000 || typeof p.sub !== 'string') return null;
    if (audience === 'member') {
      // Existing member tokens predate session versions; treat them as version 0
      // so deploying this change does not log out everyone. A password reset
      // increments the stored version and invalidates those legacy tokens.
      const tokenVersion = p.sv === undefined ? 0 : p.sv;
      if (!Number.isInteger(tokenVersion) || tokenVersion < 0) return null;
      const current = await env.DB.prepare('SELECT session_version FROM users WHERE id=? AND status="active"')
        .bind(p.sub).first<{session_version:number}>();
      if (!current || Number(current.session_version) !== tokenVersion) return null;
    }
    return p.sub as string;
  } catch {
    return null;
  }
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

  const id = await readSession(c.env, token);

  if (!id) {
    return c.json({ error: 'Sesi tidak valid atau kedaluwarsa' }, 401);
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
);
    if (parts.length !== 4) return false;
    const [alg, it, saltText, expectedText] = parts;
    if (alg !== 'pbkdf2_sha256' || !it || !saltText || !expectedText) return false;
    // Keep the current Worker CPU ceiling until a separately tested hash migration is approved.
    const iterations = Number(it);
    if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 100000) return false;
    if (!/^[A-Za-z0-9_-]+$/.test(saltText) || !/^[A-Za-z0-9_-]+$/.test(expectedText)) return false;

    const saltBytes = unb64(saltText);
    const expectedBytes = unb64(expectedText);
    // Hashes created by hashPassword use a 16-byte salt and a 256-bit digest.
    if (saltBytes.length !== 16 || expectedBytes.length !== 32) return false;

    const material = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
      material,
      256
    ));

    // Compare every byte rather than returning at the first mismatch.
    let difference = 0;
    for (let i = 0; i < bits.length; i++) difference |= bits[i] ^ expectedBytes[i];
    return difference === 0;
  } catch {
    // Corrupt or legacy-invalid hashes must fail authentication, never crash login.
    return false;
  }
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
  // Member sessions are isolated from the admin TTL. The persisted version
  // allows password recovery to revoke every previously issued member token.
  const ttlSeconds = audience === 'member'
    ? Number(env.MEMBER_SESSION_TTL_SECONDS || 2592000)
    : Number(env.SESSION_TTL_SECONDS || 2592000);
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sessionVersion = audience === 'member'
    ? Number((await env.DB.prepare('SELECT session_version FROM users WHERE id=?').bind(adminId).first<{session_version:number}>())?.session_version ?? 0)
    : undefined;

  const payload = b64(
    enc.encode(
      JSON.stringify({
        sub: adminId,
        aud: audience,
        exp,
        nonce: crypto.randomUUID(),
        ...(audience === 'member' ? { sv: sessionVersion } : {})
      })
    )
  );

  return `${payload}.${await sign(payload, env.SESSION_SECRET)}`;
}

export async function refreshSession(env: Env, token: string, audience: 'admin' | 'member' = 'member') {
  const id = await readSession(env, token, audience);
  if (!id) return null;
  try {
    const payload = token.split('.')[0];
    const claims = JSON.parse(new TextDecoder().decode(unb64(payload)));
    const remaining = Number(claims.exp) - Math.floor(Date.now() / 1000);
    // Keep active sessions rolling, but renew only during the final 7 days.
    const refreshWindow = 7 * 24 * 60 * 60;
    return remaining <= refreshWindow
      ? await createSession(env, id, audience)
      : token;
  } catch {
    return null;
  }
}

export async function readSession(env: Env, token: string, audience: 'admin' | 'member' = 'admin') {
  const [payload, sig] = token.split('.');

  if (!payload || !sig || await sign(payload, env.SESSION_SECRET) !== sig) {
    return null;
  }

  try {
    const p = JSON.parse(
      new TextDecoder().decode(unb64(payload))
    );
    // Accept legacy audience-less tokens only for admin sessions during migration.
    const audienceMatches = p.aud === audience || (audience === 'admin' && p.aud === undefined);
    if (!audienceMatches || p.exp <= Date.now() / 1000 || typeof p.sub !== 'string') return null;
    if (audience === 'member') {
      // Existing member tokens predate session versions; treat them as version 0
      // so deploying this change does not log out everyone. A password reset
      // increments the stored version and invalidates those legacy tokens.
      const tokenVersion = p.sv === undefined ? 0 : p.sv;
      if (!Number.isInteger(tokenVersion) || tokenVersion < 0) return null;
      const current = await env.DB.prepare('SELECT session_version FROM users WHERE id=? AND status="active"')
        .bind(p.sub).first<{session_version:number}>();
      if (!current || Number(current.session_version) !== tokenVersion) return null;
    }
    return p.sub as string;
  } catch {
    return null;
  }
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

  const id = await readSession(c.env, token);

  if (!id) {
    return c.json({ error: 'Sesi tidak valid atau kedaluwarsa' }, 401);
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
