import { describe, expect, it } from 'vitest';
import { classifyDigiflazzProductHealth, classifyDigiflazzFailureCode, readDigiflazzProviderPrice, readDigiflazzPriceSnapshot, evaluateDigiflazzProviderPrice } from '../src/product-health';

describe('Digiflazz product health classification', () => {
  it('marks a product normal when buyer and seller are active', () => {
    expect(classifyDigiflazzProductHealth({
      buyer_product_status: true, seller_product_status: true,
      unlimited_stock: true, stock: 0
    }).status).toBe('normal');
  });

  it('marks a disabled buyer or seller product as gangguan', () => {
    expect(classifyDigiflazzProductHealth({
      buyer_product_status: false, seller_product_status: true
    }).status).toBe('gangguan');
    expect(classifyDigiflazzProductHealth({
      buyer_product_status: true, seller_product_status: false
    }).status).toBe('gangguan');
  });

  it('marks finite zero stock as stok_habis', () => {
    expect(classifyDigiflazzProductHealth({
      buyer_product_status: true, seller_product_status: true,
      unlimited_stock: false, stock: 0
    }).status).toBe('stok_habis');
  });

  it('does not infer a failure when provider status fields are missing', () => {
    expect(classifyDigiflazzProductHealth({}).status).toBe('tidak_diketahui');
  });
});

describe('Digiflazz transaction failure-code health signals', () => {
  it('maps documented product outage codes to Gangguan', () => {
    expect(classifyDigiflazzFailureCode('55')?.status).toBe('gangguan');
    expect(classifyDigiflazzFailureCode('71')?.status).toBe('gangguan');
    expect(classifyDigiflazzFailureCode('70')?.status).toBe('gangguan');
  });

  it('maps stock exhaustion to Stok habis', () => {
    expect(classifyDigiflazzFailureCode('68')?.status).toBe('stok_habis');
  });

  it('does not misclassify customer, balance, signature, or router errors as product outages', () => {
    for (const rc of ['41', '44', '45', '51', '52', '54', '99']) {
      expect(classifyDigiflazzFailureCode(rc)).toBeNull();
    }
  });
});


describe('Digiflazz provider price protection', () => {
  it('reads the provider cost from the correct price-list field', () => {
    expect(readDigiflazzProviderPrice({ price: 12500, admin: 900 }, 'prepaid')).toBe(12500);
    expect(readDigiflazzProviderPrice({ price: 12500, admin: '1500' }, 'postpaid')).toBe(1500);
    expect(readDigiflazzProviderPrice({ price: null }, 'prepaid')).toBeNull();
    expect(readDigiflazzProviderPrice({ price: 'invalid' }, 'prepaid')).toBeNull();
  });

  it('reads a single SKU price from the compact background snapshot', () => {
    const json = JSON.stringify({ PLN20: 18500, DATA10: 9000 });
    expect(readDigiflazzPriceSnapshot(json, 'PLN20')).toBe(18500);
    expect(readDigiflazzPriceSnapshot(json, 'UNKNOWN')).toBeNull();
    expect(readDigiflazzPriceSnapshot('{bad json', 'PLN20')).toBeNull();
  });

  it('allows a fresh price only when the selling margin meets the minimum', () => {
    const now = Date.parse('2026-12-28T05:00:00.000Z');
    expect(evaluateDigiflazzProviderPrice({
      providerPrice: 10000, checkedAt: '2026-12-28T04:59:00.000Z',
      sellingPrice: 10100, now
    })).toEqual({ ok: true, cost: 10000, profit: 100 });
    expect(evaluateDigiflazzProviderPrice({
      providerPrice: 10001, checkedAt: '2026-12-28T04:59:00.000Z',
      sellingPrice: 10100, now
    })).toEqual({ ok: false, reason: 'margin' });
  });

  it('blocks missing, invalid, or older-than-12-minute price snapshots', () => {
    const now = Date.parse('2026-12-28T05:00:00.000Z');
    expect(evaluateDigiflazzProviderPrice({ providerPrice: null, checkedAt: now, sellingPrice: 11000, now }))
      .toEqual({ ok: false, reason: 'missing' });
    expect(evaluateDigiflazzProviderPrice({ providerPrice: 'unknown', checkedAt: now, sellingPrice: 11000, now }))
      .toEqual({ ok: false, reason: 'invalid' });
    expect(evaluateDigiflazzProviderPrice({
      providerPrice: 10000, checkedAt: '2026-12-28T04:44:59.999Z',
      sellingPrice: 11000, now
    })).toEqual({ ok: false, reason: 'stale' });
  });
});
