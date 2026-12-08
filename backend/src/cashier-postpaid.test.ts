import { describe, expect, it } from 'vitest';
import { isSamePostpaidBillSnapshot } from './cashier-postpaid';

const saved = {
  customer_name: 'PELANGGAN CONTOH',
  bill_amount: 125000,
  admin_fee: 2500,
  total_amount: 127500,
  provider_cost: 126000,
  bill_period: '2026-12',
  tariff: 'R1/1300 VA'
};
const current = {
  status: 'success',
  customerName: 'PELANGGAN CONTOH',
  billAmount: 125000,
  adminFee: 2500,
  totalAmount: 127500,
  providerCost: 126000,
  billPeriod: '2026-12',
  tariff: 'R1/1300 VA'
};

describe('postpaid bill revalidation', () => {
  it('accepts an exact provider snapshot match', () => {
    expect(isSamePostpaidBillSnapshot(current, saved)).toBe(true);
  });
  it('rejects a changed customer identity', () => {
    expect(isSamePostpaidBillSnapshot({ ...current, customerName: 'NAMA LAIN' }, saved)).toBe(false);
  });
  it('rejects changed bill, admin fee, total, or provider cost', () => {
    for (const patch of [
      { billAmount: 125001 }, { adminFee: 2501 },
      { totalAmount: 127501 }, { providerCost: 126001 }
    ]) {
      expect(isSamePostpaidBillSnapshot({ ...current, ...patch }, saved)).toBe(false);
    }
  });
  it('rejects changed period, tariff, missing amounts, and uncertain provider status', () => {
    expect(isSamePostpaidBillSnapshot({ ...current, billPeriod: '2026-11' }, saved)).toBe(false);
    expect(isSamePostpaidBillSnapshot({ ...current, tariff: 'R2/2200 VA' }, saved)).toBe(false);
    expect(isSamePostpaidBillSnapshot({ ...current, totalAmount: null }, saved)).toBe(false);
    expect(isSamePostpaidBillSnapshot({ ...current, status: 'unknown' }, saved)).toBe(false);
  });
});
