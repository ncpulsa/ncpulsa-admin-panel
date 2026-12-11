import {describe,it,expect} from 'vitest';
import {normalizeCustomerServiceNumber,isApkCompatibleCustomerServiceNumber} from '../src/customer-service-number';

describe('Customer Service WhatsApp number validation',()=>{
  it('accepts an Indonesian international number',()=>{
    expect(normalizeCustomerServiceNumber('6282162627474')).toBe('6282162627474');
  });
  it('preserves legacy local-format numbers for older APK clients',()=>{
    expect(normalizeCustomerServiceNumber('0812-6262-7474')).toBe('081262627474');
  });
  it('accepts only the APK 0.6.69 public number format',()=>{
    expect(isApkCompatibleCustomerServiceNumber('6281234567')).toBe(true);
    expect(isApkCompatibleCustomerServiceNumber('+62 821-6262-7474')).toBe(true);
    expect(isApkCompatibleCustomerServiceNumber('081262627474')).toBe(false);
    expect(isApkCompatibleCustomerServiceNumber('1234567890')).toBe(false);
  });
  it('normalizes common formatting characters',()=>{
    expect(normalizeCustomerServiceNumber('+62 821-6262-7474')).toBe('6282162627474');
    expect(normalizeCustomerServiceNumber('(62) 821.6262.7474')).toBe('6282162627474');
  });
  it('rejects letters, empty values, and numbers outside the legacy 8–15 digit range',()=>{
    for(const value of ['', '62821ABC7474', '1234567', '1234567890123456']){
      expect(()=>normalizeCustomerServiceNumber(value)).toThrow();
    }
  });
});
