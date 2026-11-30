import { describe, expect, it } from 'vitest';
import { classifyDigiflazzProductHealth } from '../src/product-health';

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
