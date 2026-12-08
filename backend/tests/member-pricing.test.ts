import { describe, expect, it } from 'vitest';
import { memberQuote } from '../src/member';

type QuoteRows = {
  product?: any;
  custom?: any;
  rule?: any;
  margin?: any;
};

function mockPricingDb(rows: QuoteRows): D1Database {
  return {
    prepare(sql: string) {
      return {
        bind(..._args: unknown[]) {
          return {
            async first() {
              if (sql.includes('FROM products p JOIN users u')) return rows.product ?? null;
              if (sql.startsWith('SELECT selling_price FROM user_prices')) return rows.custom ?? null;
              if (sql.startsWith('SELECT * FROM price_rules')) return rows.rule ?? null;
              if (sql.includes('FROM price_rule_product_margins')) return rows.margin ?? null;
              return null;
            }
          };
        }
      };
    }
  } as unknown as D1Database;
}

const product = {
  id: 'product-1',
  provider_sku: 'SKU-1',
  product_type: 'prepaid',
  cost_price: 10500,
  selling_price: 11500,
  pricing_mode: 'automatic',
  category_id: 'category-1',
  brand: 'Telkomsel',
  level: 'user'
};

describe('member pricing quote margin rules', () => {
  it('uses the saved per-product margin for a shared manual rule', async () => {
    const db = mockPricingDb({
      product,
      rule: { id: 'rule-1', scope: 'default', markup_type: 'manual', markup_value: 15000 },
      margin: { markup_amount: 2000 }
    });

    const quote = await memberQuote(db, 'member-1', 'product-1');
    expect(quote.selling).toBe(12500);
    expect(quote.selling - quote.cost).toBe(2000);
  });

  it('ignores a stale below-cost member override and falls back to the manual rule', async () => {
    const db = mockPricingDb({
      product,
      custom: { selling_price: 9000 },
      rule: { id: 'rule-1', scope: 'default', markup_type: 'manual', markup_value: 15000 },
      margin: { markup_amount: 2000 }
    });

    const quote = await memberQuote(db, 'member-1', 'product-1');
    expect(quote.selling).toBe(12500);
  });

  it('gives a valid member-specific override precedence over shared rules', async () => {
    const db = mockPricingDb({
      product,
      custom: { selling_price: 13000 },
      rule: { id: 'rule-1', scope: 'default', markup_type: 'manual', markup_value: 15000 },
      margin: { markup_amount: 2000 }
    });

    const quote = await memberQuote(db, 'member-1', 'product-1');
    expect(quote.selling).toBe(13000);
  });

  it('uses the legacy manual product selling price when no shared rule applies', async () => {
    const db = mockPricingDb({ product: { ...product, pricing_mode: 'manual', selling_price: 12000 } });
    const quote = await memberQuote(db, 'member-1', 'product-1');
    expect(quote.selling).toBe(12000);
  });
});
