import { describe, expect, it } from 'vitest';
import { isCashierSaleSafeToResume, isValidCashierReservationInput, type CashierReservationInput } from './cashier-sale-reservation';

const base: CashierReservationInput = {
  saleId: 'sale-1',
  cashierId: 'cashier-1',
  quoteId: 'quote-1',
  idempotencyKey: 'pos-sale-0001',
  now: '2026-12-07T12:00:00.000Z',
  paymentMethod: 'cash',
  cashReceived: 15000
};

describe('cashier sale reservation input', () => {
  it('accepts a valid cash reservation', () => {
    expect(isValidCashierReservationInput(base)).toBe(true);
  });

  it('rejects malformed idempotency keys', () => {
    expect(isValidCashierReservationInput({ ...base, idempotencyKey: 'bad key' })).toBe(false);
  });

  it('rejects unsafe or negative cash received values', () => {
    expect(isValidCashierReservationInput({ ...base, cashReceived: -1 })).toBe(false);
    expect(isValidCashierReservationInput({ ...base, cashReceived: Number.MAX_SAFE_INTEGER + 1 })).toBe(false);
  });

  it('requires cash and member-wallet input shapes to stay separate', () => {
    expect(isValidCashierReservationInput({ ...base, authorizationId: 'auth-1' })).toBe(false);
    expect(isValidCashierReservationInput({
      ...base,
      paymentMethod: 'member_wallet',
      cashReceived: undefined,
      authorizationId: 'auth-1'
    })).toBe(true);
    expect(isValidCashierReservationInput({
      ...base,
      paymentMethod: 'member_wallet',
      authorizationId: undefined
    })).toBe(false);
  });

  it('rejects malformed timestamps and missing identities', () => {
    expect(isValidCashierReservationInput({ ...base, now: 'not-a-date' })).toBe(false);
    expect(isValidCashierReservationInput({ ...base, cashierId: '' })).toBe(false);
  });
});


describe('cashier sale recovery gate', () => {
  it('allows recovery only before the provider queue transition', () => {
    expect(isCashierSaleSafeToResume('created')).toBe(true);
  });

  it.each(['queued', 'pending', 'unknown', 'success', 'failed', 'cancelled', 'other'])(
    'does not re-dispatch a sale in %s state',
    (status) => {
      expect(isCashierSaleSafeToResume(status)).toBe(false);
    }
  );
});
