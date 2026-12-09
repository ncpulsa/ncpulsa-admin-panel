import { describe, it, expect } from 'vitest';
import { requiresIdentityVerification } from '../src/catalog';

describe('automatic e-wallet identity gate', () => {
  it.each(['DANA', 'OVO', 'GoPay', 'ShopeePay', 'LinkAja', 'iSaku', 'Sakuku', 'DOKU', 'AstraPay', 'KasPro', 'Netzme', 'TrueMoney', 'PayTren', 'JakOne Pay', 'MotionPay', 'Virgo', 'OttoCash', 'PosPay', 'YUP'])(
    'gates recognized wallet brand %s', brand => {
      expect(requiresIdentityVerification({ brand, category: 'Pulsa', name: 'Top Up' })).toBe(true);
    }
  );

  it('recognizes wallet brand tokens in product names even if the provider brand is generic', () => {
    expect(requiresIdentityVerification({ brand: 'Digital', category: 'Voucher', name: 'Top Up DANA 20.000' })).toBe(true);
    expect(requiresIdentityVerification({ brand: 'Digital', category: 'Voucher', name: 'Saldo iSaku 50.000' })).toBe(true);
  });

  it.each(['E-Wallet', 'E-Money', 'Dompet Digital', 'Uang Elektronik'])(
    'gates explicit digital-wallet category %s', category => {
      expect(requiresIdentityVerification({ brand: 'Unknown', category, name: 'Produk' })).toBe(true);
    }
  );

  it('does not classify unrelated products by accidental substring matches', () => {
    expect(requiresIdentityVerification({ brand: 'Indana', category: 'Pulsa', name: 'Indana Regular' })).toBe(false);
    expect(requiresIdentityVerification({ brand: 'Telkomsel', category: 'Pulsa', name: 'Paket Data 10 GB' })).toBe(false);
  });
});
