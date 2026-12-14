import { describe, expect, it } from 'vitest';
import {
  fixedReferralCommissionAmount,
  parseFixedReferralCommissionAmounts,
  REFERRAL_MIN_PURCHASE,
  REFERRAL_MIN_EXCHANGE
} from '../src/referral-commission';

describe('fixed referral commission rules', () => {
  const amounts = { user: 1000, agen: 2000, reseller: 3000 };

  it('uses the admin-configured fixed nominal for each referrer level', () => {
    expect(fixedReferralCommissionAmount('user', 5000, amounts)).toBe(1000);
    expect(fixedReferralCommissionAmount('agen', 12000, amounts)).toBe(2000);
    expect(fixedReferralCommissionAmount('reseller', 50000, amounts)).toBe(3000);
  });

  it('requires a successful purchase amount threshold of Rp5,000', () => {
    expect(REFERRAL_MIN_PURCHASE).toBe(5000);
    expect(fixedReferralCommissionAmount('reseller', 4999, amounts)).toBe(0);
    expect(fixedReferralCommissionAmount('reseller', 5000, amounts)).toBe(3000);
  });

  it('does not award commission for unknown levels, zero settings, or invalid amounts', () => {
    expect(fixedReferralCommissionAmount('guest', 10000, amounts)).toBe(0);
    expect(fixedReferralCommissionAmount('agen', 10000, { ...amounts, agen: 0 })).toBe(0);
    expect(fixedReferralCommissionAmount('user', 10000.5, amounts)).toBe(0);
  });

  it('normalizes stored settings and defaults malformed settings to the standard amounts', () => {
    expect(parseFixedReferralCommissionAmounts('{"user":500,"agen":1250,"reseller":2500}'))
      .toEqual({ user: 500, agen: 1250, reseller: 2500 });
    expect(parseFixedReferralCommissionAmounts({ user: -1, agen: '1.5', reseller: 900 }))
      .toEqual({ user: 0, agen: 0, reseller: 900 });
    expect(parseFixedReferralCommissionAmounts('{broken')).toEqual({ user: 1, agen: 2, reseller: 3 });
  });

  it('sets the minimum exchange amount to Rp500', () => {
    expect(REFERRAL_MIN_EXCHANGE).toBe(500);
  });
});
