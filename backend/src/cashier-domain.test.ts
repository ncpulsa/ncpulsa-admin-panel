import { describe, expect, it } from 'vitest';
import { CashierPaymentError, prepareCashierPayment } from './cashier-domain';

const quote = { quoteId: 'quote-01', amount: 12500 };
const authorization = {
  authorizationId: 'auth-01',
  memberId: 'member-01',
  quoteId: 'quote-01',
  amount: 12500,
  expiresAt: 2_000,
  consumedAt: null
};

describe('cashier payment domain', () => {
  it('calculates exact cash payment with no change', () => {
    expect(prepareCashierPayment(quote, { method: 'cash', cashReceived: 12500 }, 1_000))
      .toMatchObject({ ok: true, method: 'cash', amount: 12500, change: 0 });
  });

  it('calculates cash change without floating point arithmetic', () => {
    expect(prepareCashierPayment(quote, { method: 'cash', cashReceived: 20000 }, 1_000))
      .toMatchObject({ ok: true, cashReceived: 20000, change: 7500 });
  });

  it('rejects cash underpayment', () => {
    expect(() => prepareCashierPayment(quote, { method: 'cash', cashReceived: 12000 }, 1_000))
      .toThrowError(new CashierPaymentError('CASH_UNDERPAID'));
  });

  it('rejects invalid or unsafe amounts', () => {
    expect(() => prepareCashierPayment({ ...quote, amount: -1 }, { method: 'cash', cashReceived: 1 }, 1_000))
      .toThrowError(new CashierPaymentError('INVALID_AMOUNT'));
    expect(() => prepareCashierPayment(quote, { method: 'cash', cashReceived: Number.MAX_SAFE_INTEGER + 1 }, 1_000))
      .toThrowError(new CashierPaymentError('INVALID_CASH_RECEIVED'));
  });

  it('requires server-verified member authorization', () => {
    expect(() => prepareCashierPayment(quote, {
      method: 'member_wallet', memberId: 'member-01', authorization: null
    }, 1_000)).toThrowError(new CashierPaymentError('MEMBER_AUTH_REQUIRED'));
  });

  it('accepts a valid one-time authorization bound to member and quote', () => {
    expect(prepareCashierPayment(quote, {
      method: 'member_wallet', memberId: 'member-01', authorization
    }, 1_000)).toMatchObject({ ok: true, method: 'member_wallet', authorizationId: 'auth-01' });
  });

  it('rejects authorization bound to a different member or quote', () => {
    expect(() => prepareCashierPayment(quote, {
      method: 'member_wallet', memberId: 'member-02', authorization
    }, 1_000)).toThrowError(new CashierPaymentError('MEMBER_AUTH_MISMATCH'));
    expect(() => prepareCashierPayment(quote, {
      method: 'member_wallet', memberId: 'member-01',
      authorization: { ...authorization, quoteId: 'other-quote' }
    }, 1_000)).toThrowError(new CashierPaymentError('MEMBER_AUTH_MISMATCH'));
  });

  it('rejects expired and already-consumed authorizations', () => {
    expect(() => prepareCashierPayment(quote, {
      method: 'member_wallet', memberId: 'member-01',
      authorization: { ...authorization, expiresAt: 1_000 }
    }, 1_000)).toThrowError(new CashierPaymentError('MEMBER_AUTH_EXPIRED'));
    expect(() => prepareCashierPayment(quote, {
      method: 'member_wallet', memberId: 'member-01',
      authorization: { ...authorization, consumedAt: 900 }
    }, 1_000)).toThrowError(new CashierPaymentError('MEMBER_AUTH_ALREADY_USED'));
  });
});
