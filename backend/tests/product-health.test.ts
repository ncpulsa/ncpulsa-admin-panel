import { describe, expect, it } from 'vitest';
import { classifyDigiflazzProductHealth, classifyDigiflazzFailureCode } from '../src/product-health';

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
