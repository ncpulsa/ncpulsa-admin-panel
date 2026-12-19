import { describe, expect, it } from 'vitest';
import { isSafeProviderUrl, isSafeProviderQueryTemplate, validHeaderName, validHeaderValue, normalizeCustomHeaders, classifyProviderResponse } from './whatsapp-otp';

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
    expect(rendered).not.toMatch(/\\{\\{(?:phone|otp|message)\\}\\}/);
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
