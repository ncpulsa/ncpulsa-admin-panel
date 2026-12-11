import {describe,it,expect} from 'vitest';
import {normalizeCustomerServiceNumber} from '../src/customer-service-number';

describe('Customer Service WhatsApp number validation',()=>{
  it('accepts an Indonesian international number',()=>{
    expect(normalizeCustomerServiceNumber('6282162627474')).toBe('6282162627474');
  });
  it('normalizes common formatting characters',()=>{
    expect(normalizeCustomerServiceNumber('+62 821-6262-7474')).toBe('6282162627474');
    expect(normalizeCustomerServiceNumber('(62) 821.6262.7474')).toBe('6282162627474');
  });
  it('rejects letters, empty values, and numbers outside 8–15 digits',()=>{
    for(const value of ['', '62821ABC7474', '1234567', '1234567890123456']){
      expect(()=>normalizeCustomerServiceNumber(value)).toThrow();
    }
  });
});
