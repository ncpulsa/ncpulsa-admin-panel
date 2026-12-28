export const DIGIFLAZZ_CATALOG_SNAPSHOT_MAX_AGE_MS = 10 * 60 * 1000;

/** Parse a complete provider catalogue only while its scheduled snapshot is fresh. */
export function readDigiflazzCatalogSnapshot(
  catalogJson: unknown,
  checkedAtValue: unknown,
  now = Date.now(),
  maxAgeMs = DIGIFLAZZ_CATALOG_SNAPSHOT_MAX_AGE_MS
): any[] | null {
  if (catalogJson === null || catalogJson === undefined || checkedAtValue === null || checkedAtValue === undefined) return null;
  const checkedAt = Date.parse(String(checkedAtValue));
  if (!Number.isFinite(checkedAt) || !Number.isFinite(now) || !Number.isFinite(maxAgeMs) ||
      maxAgeMs <= 0 || checkedAt > now + 60_000 || now - checkedAt > maxAgeMs) return null;
  try {
    const rows = typeof catalogJson === 'string' ? JSON.parse(catalogJson) : catalogJson;
    return Array.isArray(rows) && rows.length > 0 ? rows : null;
  } catch {
    return null;
  }
}
