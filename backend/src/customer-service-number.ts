/**
 * Normalize a Customer Service WhatsApp number to digits only.
 * Accepts common visual separators but rejects letters and invalid lengths.
 */
export function normalizeCustomerServiceNumber(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) throw new Error('Nomor WhatsApp wajib diisi.');
  if (!/^[0-9\s()+.\-]+$/.test(raw)) {
    throw new Error('Nomor WhatsApp hanya boleh berisi angka dan pemisah umum.');
  }
  const number = raw.replace(/[\s()+.\-]/g, '');
  if (!/^\d{8,15}$/.test(number)) {
    throw new Error('Nomor WhatsApp harus 8–15 digit dengan kode negara.');
  }
  return number;
}

/** True only for the public phone format consumed by Android 0.6.69 (192). */
export function isApkCompatibleCustomerServiceNumber(value: unknown): boolean {
  try {
    return /^62[0-9]{8,13}$/.test(normalizeCustomerServiceNumber(value));
  } catch {
    return false;
  }
}
