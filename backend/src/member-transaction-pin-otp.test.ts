import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  sendMail: vi.fn(),
  sendWhatsAppOtp: vi.fn(),
  readSession: vi.fn()
}));

vi.mock('./email', async importOriginal => ({
  ...await importOriginal<typeof import('./email')>(),
  sendMail: mocks.sendMail
}));
vi.mock('./whatsapp-otp', async importOriginal => ({
  ...await importOriginal<typeof import('./whatsapp-otp')>(),
  sendWhatsAppOtp: mocks.sendWhatsAppOtp
}));
vi.mock('./security', async importOriginal => ({
  ...await importOriginal<typeof import('./security')>(),
  readSession: mocks.readSession
}));

import memberRoutes from './member';

const member = {
  id: 'pin-otp-member',
  username: 'pinotp',
  name: 'Pengguna PIN',
  phone: '081234567890',
  email: 'pinotp@example.com',
  level: 'user',
  status: 'active',
  is_demo: 0
};

type OtpRow = {
  id: string;
  user_id: string;
  purpose: string;
  code_hash: string;
  expires_at: string;
  attempts: number;
  used_at: string | null;
  created_at: string;
};

class FakeStatement {
  values: unknown[] = [];
  constructor(private db: FakeD1, private sql: string) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  first<T>() { return this.db.first<T>(this.sql, this.values); }
  run() { return this.db.run(this.sql, this.values); }
}

class FakeD1 {
  otp: OtpRow | null = null;
  statements: string[] = [];
  prepare(sql: string) { return new FakeStatement(this, sql); }

  async first<T>(sql: string, _values: unknown[]): Promise<T | null> {
    if (sql.includes('FROM users WHERE id=? AND status="active"')) return member as T;
    if (sql.includes('SELECT COUNT(*) AS total FROM whatsapp_otp_providers')) return { total: 1 } as T;
    if (sql.includes('SELECT COUNT(*) n FROM login_attempts')) return { n: 0 } as T;
    if (sql.includes('SELECT pin_hash FROM member_transaction_security')) return { pin_hash: null } as T;
    return null;
  }

  async run(sql: string, values: unknown[]) {
    this.statements.push(sql);
    if (sql.includes('INSERT INTO member_transaction_pin_otps')) {
      this.otp = {
        id: String(values[0]), user_id: String(values[1]), purpose: String(values[2]),
        code_hash: String(values[3]), expires_at: String(values[4]), attempts: 0,
        used_at: null, created_at: String(values[5])
      };
    } else if (sql.includes('UPDATE member_transaction_pin_otps SET used_at=? WHERE id=?')) {
      if (this.otp && this.otp.id === values[1]) this.otp.used_at = String(values[0]);
    }
    return { meta: { changes: 1 } };
  }
}

describe('transaction PIN OTP request routes', () => {
  let db: FakeD1;
  const env = () => ({
    DB: db,
    SESSION_SECRET: 'pin-otp-test-secret-that-is-at-least-thirty-two-characters',
  }) as any;

  beforeEach(() => {
    db = new FakeD1();
    mocks.readSession.mockReset().mockResolvedValue(member.id);
    mocks.sendMail.mockReset().mockResolvedValue(undefined);
    mocks.sendWhatsAppOtp.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  async function requestOtp(body: Record<string, unknown>) {
    return memberRoutes.request('/transaction-pin/request-otp', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-member-session',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '192.0.2.44'
      },
      body: JSON.stringify(body)
    }, env());
  }

  it('requires email only when requesting OTP to disable the transaction PIN', async () => {
    const response = await requestOtp({ purpose: 'disable', channel: 'email' });
    const body = await response.json() as Record<string, any>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, purpose: 'disable', delivery: 'email' });
    expect(db.otp?.purpose).toBe('disable');
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(mocks.sendWhatsAppOtp).not.toHaveBeenCalled();
  });

  it('allows WhatsApp OTP when disabling the transaction PIN', async () => {
    const response = await requestOtp({ purpose: 'disable', channel: 'whatsapp' });
    const body = await response.json() as Record<string, any>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, purpose: 'disable', delivery: 'WhatsApp' });
    expect(db.otp?.purpose).toBe('disable');
    expect(mocks.sendWhatsAppOtp).toHaveBeenCalledTimes(1);
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it('does not fall back to email when disable WhatsApp delivery is uncertain', async () => {
    mocks.sendWhatsAppOtp.mockRejectedValue(new Error('WHATSAPP_OTP_DELIVERY_UNCERTAIN'));

    const response = await requestOtp({ purpose: 'disable', channel: 'whatsapp' });
    const body = await response.json() as Record<string, any>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, purpose: 'disable', delivery: 'WhatsApp', delivery_uncertain: true });
    expect(db.otp?.purpose).toBe('disable');
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it('does not fall back to email when WhatsApp delivery is uncertain', async () => {
    mocks.sendWhatsAppOtp.mockRejectedValue(new Error('WHATSAPP_OTP_DELIVERY_UNCERTAIN'));

    const response = await requestOtp({ channel: 'whatsapp' });
    const body = await response.json() as Record<string, any>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, delivery: 'WhatsApp', delivery_uncertain: true });
    expect(db.otp?.purpose).toBe('setup');
    expect(db.otp?.used_at).toBeNull();
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it('falls back to email only after WhatsApp providers definitively reject', async () => {
    mocks.sendWhatsAppOtp.mockRejectedValue(new Error('WHATSAPP_OTP_DELIVERY_FAILED'));

    const response = await requestOtp({ channel: 'whatsapp' });
    const body = await response.json() as Record<string, any>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, purpose: 'setup', delivery: 'email' });
    expect(mocks.sendWhatsAppOtp).toHaveBeenCalledTimes(1);
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(db.otp?.used_at).toBeNull();
  });
});
