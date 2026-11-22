import {describe,it,expect} from 'vitest';import {hashPassword,verifyPassword} from '../src/security';
describe('password hashing',()=>{it('verifies correct password and rejects incorrect password',async()=>{const h=await hashPassword('contoh-password-yang-kuat');expect(await verifyPassword('contoh-password-yang-kuat',h)).toBe(true);expect(await verifyPassword('salah',h)).toBe(false);});});
