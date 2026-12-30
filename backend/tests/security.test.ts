import {describe,it,expect} from 'vitest';import {hashPassword,verifyPassword,isAllowedAppOrigin,normalizeIdentityNIK,hashIdentityNIK,normalizeIndonesianMobilePhone} from '../src/security';
describe('password hashing',()=>{it('verifies correct password and rejects incorrect password',async()=>{const h=await hashPassword('contoh-password-yang-kuat');expect(await verifyPassword('contoh-password-yang-kuat',h)).toBe(true);expect(await verifyPassword('salah',h)).toBe(false);});});

describe('application origin allowlist',()=> {
  it('allows the configured production origin',()=> {
    expect(isAllowedAppOrigin('https://ncpulsa-admin-panel.pages.dev','https://ncpulsa-admin-panel.pages.dev')).toBe(true);
  });
  it('allows the approved custom panel domain without removing the Pages origin',()=> {
    const additional='https://panel.ncpulsa.my.id';
    expect(isAllowedAppOrigin('https://panel.ncpulsa.my.id','https://ncpulsa-admin-panel.pages.dev',additional)).toBe(true);
    expect(isAllowedAppOrigin('https://ncpulsa-admin-panel.pages.dev','https://ncpulsa-admin-panel.pages.dev',additional)).toBe(true);
  });
  it('rejects arbitrary origins not present in the allowlist',()=> {
    expect(isAllowedAppOrigin('https://evil.example','https://ncpulsa-admin-panel.pages.dev','https://panel.ncpulsa.my.id')).toBe(false);
  });
  it('rejects arbitrary Pages preview subdomains by default',()=> {
    expect(isAllowedAppOrigin('https://preview-123.ncpulsa-admin-panel.pages.dev','https://ncpulsa-admin-panel.pages.dev')).toBe(false);
  });
  it('allows only explicitly configured HTTPS preview origins',()=> {
    expect(isAllowedAppOrigin('https://preview-123.ncpulsa-admin-panel.pages.dev','https://ncpulsa-admin-panel.pages.dev','https://preview-123.ncpulsa-admin-panel.pages.dev')).toBe(true);
    expect(isAllowedAppOrigin('https://other.ncpulsa-admin-panel.pages.dev','https://ncpulsa-admin-panel.pages.dev','https://preview-123.ncpulsa-admin-panel.pages.dev')).toBe(false);
  });
  it('rejects HTTP origins and non-origin URLs',()=> {
    expect(isAllowedAppOrigin('http://ncpulsa-admin-panel.pages.dev','http://ncpulsa-admin-panel.pages.dev')).toBe(false);
    expect(isAllowedAppOrigin('https://ncpulsa-admin-panel.pages.dev/path','https://ncpulsa-admin-panel.pages.dev/path')).toBe(false);
    expect(isAllowedAppOrigin('https://ncpulsa-admin-panel.pages.dev','https://ncpulsa-admin-panel.pages.dev/path')).toBe(false);
  });
});

describe('password hash input validation',()=>{
  it('returns false for malformed, truncated, or unsupported hashes without throwing',async()=>{
    for (const value of ['', 'broken', 'pbkdf2_sha256$abc$salt$digest', 'pbkdf2_sha256$100001$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'pbkdf2_sha256$100000$bad!salt$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'pbkdf2_sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$short']) {
      await expect(verifyPassword('password',value)).resolves.toBe(false);
    }
  });
});

describe('Indonesian mobile phone validation',()=>{
  it('normalizes local and international Indonesian mobile numbers',()=>{
    expect(normalizeIndonesianMobilePhone('0812 3456 7890')).toBe('+6281234567890');
    expect(normalizeIndonesianMobilePhone('+62 812-3456-7890')).toBe('+6281234567890');
    expect(normalizeIndonesianMobilePhone('6281234567890')).toBe('+6281234567890');
  });
  it('rejects incomplete, landline, and non-Indonesian numbers',()=>{
    for (const value of ['', '0812', '0215551234', '+1 202 555 0100', '08ABC1234567']) {
      expect(()=>normalizeIndonesianMobilePhone(value)).toThrow();
    }
  });
});

describe('identity NIK protection',()=>{
  const secret='ncpulsa-identity-hmac-secret-test-only-32chars';
  it('normalizes spaces and requires exactly 16 digits',()=>{
    expect(normalizeIdentityNIK(' 3201 0101 1234 5678 ')).toBe('3201010112345678');
    expect(()=>normalizeIdentityNIK('320101011234567')).toThrow();
    expect(()=>normalizeIdentityNIK('320101011234567X')).toThrow();
    expect(()=>normalizeIdentityNIK('')).toThrow();
  });
  it('creates a stable keyed hash without exposing the NIK',async()=>{
    const first=await hashIdentityNIK('3201010112345678',secret);
    const second=await hashIdentityNIK('3201 0101 1234 5678',secret);
    expect(first.hash).toBe(second.hash);
    expect(first.last4).toBe('5678');
    expect(first.hash).not.toContain('3201010112345678');
    expect((await hashIdentityNIK('3201010112345679',secret)).hash).not.toBe(first.hash);
  });
  it('refuses weak or missing server HMAC keys',async()=>{
    await expect(hashIdentityNIK('3201010112345678','short')).rejects.toThrow();
    await expect(hashIdentityNIK('3201010112345678','')).rejects.toThrow();
  });
});
