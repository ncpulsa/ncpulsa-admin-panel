import { describe, expect, it } from 'vitest';
import { readDigiflazzCatalogSnapshot } from '../src/catalog-snapshot';

describe('Digiflazz catalog snapshot cache', () => {
  const now = Date.parse('2026-12-28T12:00:00.000Z');
  const rows = [{ buyer_sku_code: 'SKU1', _type: 'prepaid' }];

  it('returns a non-empty catalog while the scheduled snapshot is fresh', () => {
    expect(readDigiflazzCatalogSnapshot(JSON.stringify(rows), '2026-12-28T11:55:00.000Z', now)).toEqual(rows);
  });

  it('rejects missing, malformed, empty, stale, or future-dated snapshots', () => {
    expect(readDigiflazzCatalogSnapshot(null, now, now)).toBeNull();
    expect(readDigiflazzCatalogSnapshot('{bad json', now, now)).toBeNull();
    expect(readDigiflazzCatalogSnapshot('[]', now, now)).toBeNull();
    expect(readDigiflazzCatalogSnapshot(JSON.stringify(rows), '2026-12-28T11:49:59.999Z', now)).toBeNull();
    expect(readDigiflazzCatalogSnapshot(JSON.stringify(rows), '2026-12-28T12:02:00.000Z', now)).toBeNull();
  });
});
