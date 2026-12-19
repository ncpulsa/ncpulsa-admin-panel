import { describe, expect, it } from 'vitest';
import { isSafeProviderUrl, validHeaderName, validHeaderValue } from './whatsapp-otp';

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
