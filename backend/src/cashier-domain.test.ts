import { describe, expect, it } from 'vitest';
import { CashierPaymentError, prepareCashierPayment } from './cashier-domain';

const quote = { quoteId: 'quote-01', amount: 12_500 };
const validAuthorization = {
  authorizationId: 'auth-01',
  memberId: 'member-01',
  quoteId: 'quote-01',
  amount: 12_500,
  expiresAt: 2_000,
  consumedAt: null as number | null,
};

describe('cashier payment domain', () => {
  it('calculates exact cash payment with no change', () => {
    expect(prepareCashierPayment(quote, { method: 'cash', cashReceived: 12_500 }, 1_000))
      .toEqual({ ok: true, method: 'cash', amount: 12_500, cashReceived: 12_500, change: 0 });
  });

  it('calculates cash change using integer arithmetic', () => {
    expect(prepareCashierPayment(quote, { method: 'cash', cashReceived: 20_000 }, 1_000))
      .toMatchObject({ ok: true, cashReceived: 20_000, change: 7_500 });
  });

  it('rejects cash underpayment', () => {
    expect(() => prepareCashierPayment(quote, { method: 'cash', cashReceived: 12_499 }, 1_000))
      .toThrowError(new CashierPaymentError('CASH_UNDERPAID'));
  });

  it.each([-1, 12_500.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid cash amount %s',
    (cashReceived) => {
      expect(() => prepareCashierPayment(quote, { method: 'cash', cashReceived }, 1_000))
        .toThrowError(new CashierPaymentError('INVALID_CASH_RECEIVED'));
    },
  );

  it.each([0, -1, 12_500.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid quote amount %s',
    (amount) => {
      expect(() => prepareCashierPayment({ ...quote, amount }, { method: 'cash', cashReceived: 20_000 }, 1_000))
        .toThrowError(new CashierPaymentError('INVALID_AMOUNT'));
    },
  );

  it('requires server-verified member authorization', () => {
    expect(() => prepareCashierPayment(quote, {
      method: 'member_wallet', memberId: 'member-01', authorization: null,
    }, 1_000)).toThrowError(new CashierPaymentError('MEMBER_AUTH_REQUIRED'));
  });

  it('accepts a valid one-time authorization bound to member and quote', () => {
    expect(prepareCashierPayment(quote, {
      method: 'member_wallet', memberId: 'member-01', authorization: validAuthorization,
    }, 1_000)).toEqual({
      ok: true, method: 'member_wallet', amount: 12_500,
      memberId: 'member-01', authorizationId: 'auth-01',
    });
  });

  it.each([
    ['member', { memberId: 'member-02' }],
    ['quote', { quoteId: 'other-quote' }],
    ['amount', { amount: 12_499 }],
  ])('rejects authorization bound to a different %s', (_label, overrides) => {
    expect(() => prepareCashierPayment(quote, {
      method: 'member_wallet', memberId: 'member-01',
      authorization: { ...validAuthorization, ...overrides },
    }, 1_000)).toThrowError(new CashierPaymentError('MEMBER_AUTH_MISMATCH'));
  });

  it('rejects expired and already-consumed authorizations', () => {
    expect(() => prepareCashierPayment(quote, {
      method: 'member_wallet', memberId: 'member-01',
      authorization: { ...validAuthorization, expiresAt: 1_000 },
    }, 1_000)).toThrowError(new CashierPaymentError('MEMBER_AUTH_EXPIRED'));

    expect(() => prepareCashierPayment(quote, {
      method: 'member_wallet', memberId: 'member-01',
      authorization: { ...validAuthorization, consumedAt: 900 },
    }, 1_000)).toThrowError(new CashierPaymentError('MEMBER_AUTH_ALREADY_USED'));
  });

  it('rejects invalid timestamps', () => {
    expect(() => prepareCashierPayment(quote, {
      method: 'cash', cashReceived: 20_000,
    }, -1)).toThrowError(new CashierPaymentError('INVALID_AMOUNT'));
  });
});
