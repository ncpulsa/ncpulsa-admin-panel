import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSafeProviderUrl, isSafeProviderQueryTemplate, validHeaderName, validHeaderValue, normalizeCustomHeaders, classifyProviderResponse, runProviderSequence, sendWhatsAppOtp } from './whatsapp-otp';
import { encryptSecret } from './security';

describe('WhatsApp generic provider URL guard', () => {
  it('requires HTTPS and an explicit exact hostname allowlist', () => {
    expect(isSafeProviderUrl('https://api.example.com/send', 'api.example.com')).toBe(true);
    expect(isSafeProviderUrl('http://api.example.com/send', 'api.example.com')).toBe(false);
    expect(isSafeProviderUrl('https://api.example.com/send', '')).toBe(false);
    expect(isSafeProviderUrl('https://sub.api.example.com/send', 'api.example.com')).toBe(false);
  });

  it('rejects credentials, non-default ports, fragments and IP literals', () => {
    expect(isSafeProviderUrl('https://user:pass@api.example.com/send', 'api.example.com')).toBe(false);
    expect(isSafeProviderUrl('https://api.example.com:8443/send', 'api.example.com')).toBe(false);
    expect(isSafeProviderUrl('https://api.example.com/send#fragment', 'api.example.com')).toBe(false);
    expect(isSafeProviderUrl('https://127.0.0.1/send', '127.0.0.1')).toBe(false);
    expect(isSafeProviderUrl('https://[::1]/send', '::1')).toBe(false);
    expect(isSafeProviderUrl('https://localhost/send', 'localhost')).toBe(false);
    expect(isSafeProviderUrl('https://metadata.google.internal/send', 'metadata.google.internal')).toBe(false);
  });
});

describe('WhatsApp generic provider header guard', () => {
  it('allows ordinary header names and values', () => {
    expect(validHeaderName('X-Api-Key')).toBe(true);
    expect(validHeaderValue('token-value')).toBe(true);
  });

  it('rejects transport and cookie headers', () => {
    for (const name of ['Host', 'Content-Length', 'Connection', 'Transfer-Encoding', 'Cookie', 'Set-Cookie']) {
      expect(validHeaderName(name)).toBe(false);
    }
  });

  it('rejects CR, LF, NUL and oversized values', () => {
    expect(validHeaderValue('safe\r\nInjected: yes')).toBe(false);
    expect(validHeaderValue('safe\0value')).toBe(false);
    expect(validHeaderValue('x'.repeat(2049))).toBe(false);
  });
});

describe('WhatsApp generic provider query template', () => {
  it('allows phone, OTP, and message placeholders but rejects token placeholders', () => {
    expect(isSafeProviderQueryTemplate('to={{phone}}&text={{message}}&code={{otp}}')).toBe(true);
    expect(isSafeProviderQueryTemplate('key={{token}}')).toBe(false);
    expect(isSafeProviderQueryTemplate('key={{ token }}')).toBe(false);
    expect(isSafeProviderQueryTemplate('key={{TOKEN}}')).toBe(false);
  });

  it('substitutes and URL-encodes only non-secret query values', async () => {
    const { renderProviderQueryTemplate } = await import('./whatsapp-otp');
    const rendered = renderProviderQueryTemplate(
      'to={{phone}}&text={{message}}&code={{otp}}',
      { phone: '628123456789', otp: '123456', message: 'Kode OTP: 123456 & aman', token: 'secret+token' }
    );
    expect(rendered).toBe('to=628123456789&text=Kode%20OTP%3A%20123456%20%26%20aman&code=123456');
  });

  it('does not leave supported non-secret placeholders unresolved', async () => {
    const { renderProviderQueryTemplate } = await import('./whatsapp-otp');
    const rendered = renderProviderQueryTemplate(
      'phone={{phone}}&otp={{otp}}&message={{message}}',
      { phone: '628123456789', otp: '654321', message: 'Pesan', token: 'api-key' }
    );
    expect(rendered).not.toMatch(/\{\{(?:phone|otp|message)\}\}/);
  });
});

describe('WhatsApp custom provider headers', () => {
  it('allows non-secret custom headers', () => {
    expect(normalizeCustomHeaders({ 'X-Channel': 'otp', 'X-Locale': 'id-ID' })).toEqual({ 'X-Channel': 'otp', 'X-Locale': 'id-ID' });
  });

  it('rejects plaintext credential headers and unsafe values', () => {
    expect(normalizeCustomHeaders({ Authorization: 'secret-token' })).toBeNull();
    expect(normalizeCustomHeaders({ 'X-API-Key': 'secret-token' })).toBeNull();
    expect(normalizeCustomHeaders({ 'X-Trace': 'safe\r\nInjected: yes' })).toBeNull();
    expect(normalizeCustomHeaders({ 'X-Trace': 'x'.repeat(2049) })).toBeNull();
  });

  it('rejects excessive or malformed header collections', () => {
    expect(normalizeCustomHeaders([])).toBeNull();
    expect(normalizeCustomHeaders(Object.fromEntries(Array.from({ length: 21 }, (_, i) => ['X-' + i, 'v'])))).toBeNull();
  });
});


describe('WhatsApp provider delivery classification', () => {
  it('accepts successful responses unless provider explicitly returns a negative 2xx body', () => {
    expect(classifyProviderResponse(200, { status: true })).toBe('accepted');
    expect(classifyProviderResponse(201, {})).toBe('accepted');
    expect(classifyProviderResponse(200, { success: false })).toBe('ambiguous');
    expect(classifyProviderResponse(202, { status: false })).toBe('ambiguous');
  });

  it('allows failover only for explicit client rejections', () => {
    for (const status of [400, 401, 403, 404, 413, 415, 422, 429]) {
      expect(classifyProviderResponse(status, {})).toBe('definite_rejection');
    }
  });

  it('stops failover for redirects, timeouts, conflicts and server errors', () => {
    for (const status of [300, 301, 302, 408, 409, 425, 500, 502, 503, 504]) {
      expect(classifyProviderResponse(status, {})).toBe('ambiguous');
    }
  });
});


describe('WhatsApp provider sequence integration helper', () => {
  it('tries the next provider after a definite rejection and reuses the same OTP', async () => {
    const attempted: Array<{ provider: string; otp: string }> = [];
    await runProviderSequence(['A', 'B'], async provider => {
      const otp = '246810';
      attempted.push({ provider, otp });
      return provider === 'A' ? 'definite_rejection' : 'accepted';
    });
    expect(attempted).toEqual([
      { provider: 'A', otp: '246810' },
      { provider: 'B', otp: '246810' }
    ]);
  });

  it('does not call provider B after provider A accepts', async () => {
    const attempted: string[] = [];
    await runProviderSequence(['A', 'B'], async provider => {
      attempted.push(provider);
      return 'accepted';
    });
    expect(attempted).toEqual(['A']);
  });

  it('stops immediately on an ambiguous result and never calls provider B', async () => {
    const attempted: string[] = [];
    await expect(runProviderSequence(['A', 'B'], async provider => {
      attempted.push(provider);
      return 'ambiguous';
    })).rejects.toThrow('WHATSAPP_OTP_DELIVERY_UNCERTAIN');
    expect(attempted).toEqual(['A']);
  });

  it('continues after a definite local provider configuration error', async () => {
    const attempted: string[] = [];
    await runProviderSequence(['A', 'B'], async provider => {
      attempted.push(provider);
      if (provider === 'A') throw new Error('PROVIDER_CONFIG_INVALID');
      return 'accepted';
    });
    expect(attempted).toEqual(['A', 'B']);
  });
});


describe('WhatsApp real sender provider failover', () => {
  afterEach(() => vi.restoreAllMocks());

  async function makeEnv() {
    const secret = 'test-session-secret-for-provider-integration';
    const token = await encryptSecret('fonnte-test-token', secret);
    const rows = ['Provider A', 'Provider B'].map((provider_name, index) => ({
      id: String(index + 1), provider_name, provider_type: 'fonnte',
      api_url: 'https://api.fonnte.com/send', method: 'POST',
      token_encrypted: token, enabled: 1, priority: index + 1
    }));
    const statement = {
      all: async () => ({ results: rows })
    };
    return {
      SESSION_SECRET: secret,
      DB: { prepare: () => statement }
    } as any;
  }

  it('sends the same OTP to provider B only after provider A explicitly rejects', async () => {
    const calls: Array<{ url: string; body: any }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
      return calls.length === 1
        ? new Response('{}', { status: 401 })
        : new Response('{"status":true}', { status: 200 });
    });
    await sendWhatsAppOtp(await makeEnv(), '081234567890', '135790');
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe('https://api.fonnte.com/send');
    expect(calls[1].url).toBe('https://api.fonnte.com/send');
    expect(calls[0].body.message).toContain('135790');
    expect(calls[1].body.message).toBe(calls[0].body.message);
    expect(calls[0].body.target).toBe('6281234567890');
    expect(calls[1].body.target).toBe(calls[0].body.target);
  });

  it('does not contact provider B after provider A accepts', async () => {
    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      calls.push(String(input));
      return new Response('{"status":true}', { status: 200 });
    });
    await sendWhatsAppOtp(await makeEnv(), '081234567890', '135790');
    expect(calls).toEqual(['https://api.fonnte.com/send']);
  });

  it('does not contact provider B when provider A delivery is ambiguous', async () => {
    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      calls.push(String(input));
      throw new Error('simulated network timeout');
    });
    await expect(sendWhatsAppOtp(await makeEnv(), '081234567890', '135790'))
      .rejects.toThrow('WHATSAPP_OTP_DELIVERY_UNCERTAIN');
    expect(calls).toEqual(['https://api.fonnte.com/send']);
  });
});
