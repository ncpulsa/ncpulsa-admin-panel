import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  sendMail: vi.fn(),
  notifyMember: vi.fn(),
  verifyPassword: vi.fn(),
  createSession: vi.fn()
}));

vi.mock('./email', async importOriginal => ({
  ...await importOriginal<typeof import('./email')>(),
  sendMail: mocks.sendMail
}));
vi.mock('./firebase-push', async importOriginal => ({
  ...await importOriginal<typeof import('./firebase-push')>(),
  notifyMember: mocks.notifyMember
}));
vi.mock('./security', async importOriginal => ({
  ...await importOriginal<typeof import('./security')>(),
  verifyPassword: mocks.verifyPassword,
  createSession: mocks.createSession
}));

import memberRoutes from './member';

const member = {
  id: 'member-otp-test',
  username: 'otpuser',
  name: 'Pengguna OTP',
  phone: '+6281234567890',
  email: 'otp@example.com',
  level: 'user',
  status: 'active',
  password_hash: 'test-password-hash',
  is_demo: 0
};

class FakeStatement {
  values: unknown[] = [];
  constructor(private db: FakeD1, private sql: string) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  first<T>() { return this.db.first<T>(this.sql, this.values); }
  run() { return this.db.run(this.sql, this.values); }
}

class FakeD1 {
  user: any = member;
  challenge: Record<string, any> | null = null;
  prepare(sql: string) { return new FakeStatement(this, sql); }
  async batch(statements: FakeStatement[]) {
    const results = [];
    for (const statement of statements) results.push(await statement.run());
    return results;
  }
  async first<T>(sql: string, values: unknown[]): Promise<T | null> {
    if (sql.includes('SELECT COUNT(*) n FROM login_attempts')) return { n: 0 } as T;
    if (sql.includes('SELECT COUNT(*) AS total FROM whatsapp_otp_providers')) return { total: 0 } as T;
    if (sql.includes('FROM users WHERE email=? COLLATE NOCASE')) return member as T;
    if (sql.includes('SELECT id,username,name,phone,email,level,status,password_hash,is_demo FROM users WHERE username=?')) return this.user as T;
    if (sql.includes('FROM users WHERE id=? AND status=\'active\'')) return member as T;
    if (sql.includes('FROM member_auth_otp_challenges')) {
      return this.challenge && this.challenge.id === values[0]
        ? { ...this.challenge } as T
        : null;
    }
    return null;
  }
  async run(sql: string, values: unknown[]) {
    if (sql.includes('INSERT INTO login_attempts')) return { meta: { changes: 1 } };
    if (sql.includes('UPDATE member_auth_otp_challenges SET used_at=? WHERE flow=?')) {
      if (this.challenge && this.challenge.flow === values[1] &&
          this.challenge.identifier === values[2] && !this.challenge.used_at) {
        this.challenge.used_at = values[0];
      }
      return { meta: { changes: 1 } };
    }
    if (sql.includes('INSERT INTO member_auth_otp_challenges')) {
      this.challenge = {
        id: values[0], flow: values[1], identifier: values[2],
        payload_json: values[3], code_hash: values[4], expires_at: values[5],
        attempts: 0, used_at: null, created_at: values[6]
      };
      return { meta: { changes: 1 } };
    }
    if (sql.includes('SET attempts=attempts+1')) {
      if (!this.challenge || this.challenge.id !== values[1] || this.challenge.used_at || this.challenge.attempts >= 5) {
        return { meta: { changes: 0 } };
      }
      this.challenge.attempts += 1;
      if (this.challenge.attempts >= 5) this.challenge.used_at = values[0];
      return { meta: { changes: 1 } };
    }
    if (sql.includes("SET used_at=? WHERE id=? AND flow='register'")) {
      const now = String(values[0]);
      if (!this.challenge || this.challenge.id !== values[1] ||
          this.challenge.flow !== 'register' || this.challenge.code_hash !== values[2] ||
          this.challenge.used_at || this.challenge.expires_at <= now ||
          this.challenge.attempts >= 5) return { meta: { changes: 0 } };
      this.challenge.used_at = now;
      return { meta: { changes: 1 } };
    }
    if (sql.includes("SET used_at=? WHERE id=? AND flow='login'")) {
      const now = String(values[0]);
      if (!this.challenge || this.challenge.id !== values[1] ||
          this.challenge.flow !== 'login' || this.challenge.code_hash !== values[2] ||
          this.challenge.used_at || this.challenge.expires_at <= now ||
          this.challenge.attempts >= 5) return { meta: { changes: 0 } };
      this.challenge.used_at = now;
      return { meta: { changes: 1 } };
    }
    return { meta: { changes: 1 } };
  }
}

describe('member login OTP challenge lifecycle', () => {
  let db: FakeD1;
  const env = () => ({ DB: db, SESSION_SECRET: 'member-auth-otp-test-secret-32-characters-long', FIREBASE_WEB_API_KEY: 'test-firebase-web-api-key' }) as any;

  afterEach(() => { vi.unstubAllGlobals(); });

  beforeEach(() => {
    db = new FakeD1();
    mocks.sendMail.mockReset().mockResolvedValue(undefined);
    mocks.notifyMember.mockReset().mockResolvedValue(undefined);
    mocks.verifyPassword.mockReset().mockResolvedValue(true);
    mocks.createSession.mockReset().mockResolvedValue('test-session-token');
  });

  async function requestOtp() {
    const response = await memberRoutes.request('/auth/login/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.10' },
      body: JSON.stringify({ username: member.username, password: 'correct-password', channel: 'email' })
    }, env());
    const body = await response.json() as Record<string, any>;
    const emailBody = String(mocks.sendMail.mock.calls[0]?.[3] || '');
    const otp = emailBody.match(/Kode OTP Anda: (\d{6})/)?.[1];
    return { response, body, otp };
  }

  async function requestRegisterOtp() {
    const response = await memberRoutes.request('/auth/register/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'newotpuser', name: 'Pengguna Baru', phone: '081234567891', email: 'newotp@example.com', password: 'secure-pass-123', channel: 'email' })
    }, env());
    const body = await response.json() as Record<string, any>;
    const emailBody = String(mocks.sendMail.mock.calls[0]?.[3] || '');
    const otp = emailBody.match(/Kode OTP Anda: (\d{6})/)?.[1];
    return { response, body, otp };
  }

  async function verifyRegister(challengeId: string, otp: string) {
    return memberRoutes.request('/auth/register/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challenge_id: challengeId, otp })
    }, env());
  }

  async function verify(challengeId: string, otp: string) {
    return memberRoutes.request('/auth/login/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challenge_id: challengeId, otp })
    }, env());
  }

  it('allows an active demo member to sign in without OTP delivery', async () => {
    db.user = { ...member, is_demo: 1 };
    const options = await memberRoutes.request('/auth/otp-options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.11' },
      body: JSON.stringify({ flow: 'login', username: member.username, password: 'correct-password' })
    }, env());
    expect(options.status).toBe(200);
    expect(await options.json()).toMatchObject({ demo_login: true, whatsapp_enabled: false, email_enabled: false });

    const login = await memberRoutes.request('/auth/login/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.11' },
      body: JSON.stringify({ username: member.username, password: 'correct-password', channel: 'email' })
    }, env());
    expect(login.status).toBe(200);
    expect(await login.json()).toMatchObject({
      token: 'test-session-token', demo_login: true,
      member: { username: member.username, is_demo: true }
    });
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.createSession).toHaveBeenCalledTimes(1);
  });

  it('rejects an incorrect code, accepts the correct code once, and rejects replay', async () => {
    const issued = await requestOtp();
    expect(issued.response.status).toBe(200);
    expect(issued.otp).toMatch(/^\d{6}$/);

    const wrong = await verify(issued.body.challenge_id, '000000');
    expect(wrong.status).toBe(400);
    expect(db.challenge?.attempts).toBe(1);
    expect(db.challenge?.used_at).toBeNull();

    const accepted = await verify(issued.body.challenge_id, issued.otp!);
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toMatchObject({ token: 'test-session-token' });
    expect(db.challenge?.used_at).toBeTruthy();
    expect(mocks.createSession).toHaveBeenCalledTimes(1);

    const replay = await verify(issued.body.challenge_id, issued.otp!);
    expect([400, 409]).toContain(replay.status);
    expect(mocks.createSession).toHaveBeenCalledTimes(1);
  });


  it('creates a registration account only after the email OTP is accepted once', async () => {
    const issued = await requestRegisterOtp();
    expect(issued.response.status).toBe(200);
    expect(issued.otp).toMatch(/^\d{6}$/);
    expect(db.challenge?.flow).toBe('register');

    const wrong = await verifyRegister(issued.body.challenge_id, '000000');
    expect(wrong.status).toBe(400);
    expect(mocks.createSession).not.toHaveBeenCalled();

    const accepted = await verifyRegister(issued.body.challenge_id, issued.otp!);
    expect(accepted.status).toBe(201);
    expect(await accepted.json()).toMatchObject({
      token: 'test-session-token',
      member: { username: 'newotpuser', email: 'newotp@example.com', phone: '+6281234567891' }
    });
    expect(db.challenge?.used_at).toBeTruthy();
    expect(mocks.createSession).toHaveBeenCalledTimes(1);

    const replay = await verifyRegister(issued.body.challenge_id, issued.otp!);
    expect([400, 409]).toContain(replay.status);
    expect(mocks.createSession).toHaveBeenCalledTimes(1);
  });

  it('rejects an expired challenge without creating a session', async () => {
    const issued = await requestOtp();
    db.challenge!.expires_at = new Date(Date.now() - 1000).toISOString();

    const response = await verify(issued.body.challenge_id, issued.otp!);
    expect(response.status).toBe(400);
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('locks the challenge after five incorrect attempts', async () => {
    const issued = await requestOtp();
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await verify(issued.body.challenge_id, '999999');
      expect(response.status).toBe(400);
    }
    expect(db.challenge?.attempts).toBe(5);
    expect(db.challenge?.used_at).toBeTruthy();

    const correct = await verify(issued.body.challenge_id, issued.otp!);
    expect(correct.status).toBe(400);
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('allows only one session when the same challenge is verified concurrently', async () => {
    const issued = await requestOtp();
    const results = await Promise.all([
      verify(issued.body.challenge_id, issued.otp!),
      verify(issued.body.challenge_id, issued.otp!)
    ]);
    expect(results.filter(response => response.status === 200)).toHaveLength(1);
    expect(mocks.createSession).toHaveBeenCalledTimes(1);
  });

  it('requires a server-validated Google identity and completes Google OTP login', async () => {
    const firebaseIdentity = {
      users: [{
        localId: 'firebase-google-user',
        email: member.email,
        emailVerified: true,
        providerUserInfo: [{ providerId: 'google.com' }]
      }]
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(firebaseIdentity), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    }));
    vi.stubGlobal('fetch', fetchMock);

    const requested = await memberRoutes.request('/auth/google/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: 'firebase-id-token', channel: 'email' })
    }, env());
    const requestBody = await requested.json() as Record<string, any>;
    expect(requested.status).toBe(200);
    expect(requestBody.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(db.challenge?.flow).toBe('login');
    expect(JSON.parse(String(db.challenge?.payload_json))).toMatchObject({
      member_id: member.id,
      auth_provider: 'google',
      firebase_uid: 'firebase-google-user'
    });

    const emailBody = String(mocks.sendMail.mock.calls[0]?.[3] || '');
    const otp = emailBody.match(/Kode OTP Anda: (\d{6})/)?.[1];
    expect(otp).toMatch(/^\d{6}$/);
    const verified = await verify(requestBody.challenge_id, otp!);
    expect(verified.status).toBe(200);
    expect(await verified.json()).toMatchObject({ token: 'test-session-token' });
    expect(mocks.createSession).toHaveBeenCalledTimes(1);
  });

  it('rejects an unverified or non-Google Firebase identity without issuing an OTP', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      users: [{
        localId: 'firebase-user',
        email: member.email,
        emailVerified: false,
        providerUserInfo: [{ providerId: 'password' }]
      }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })));

    const response = await memberRoutes.request('/auth/google/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: 'unverified-token', channel: 'email' })
    }, env());
    expect(response.status).toBe(403);
    expect(db.challenge).toBeNull();
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

});
