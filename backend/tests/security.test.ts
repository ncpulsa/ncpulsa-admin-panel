import {describe,it,expect} from 'vitest';import {hashPassword,verifyPassword,isAllowedAppOrigin} from '../src/security';
describe('password hashing',()=>{it('verifies correct password and rejects incorrect password',async()=>{const h=await hashPassword('contoh-password-yang-kuat');expect(await verifyPassword('contoh-password-yang-kuat',h)).toBe(true);expect(await verifyPassword('salah',h)).toBe(false);});});

describe('application origin allowlist',()=> {
  it('allows the configured production origin',()=> {
    expect(isAllowedAppOrigin('https://ncpulsa-admin-panel.pages.dev','https://ncpulsa-admin-panel.pages.dev')).toBe(true);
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
