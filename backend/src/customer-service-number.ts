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
  if (!/^62[0-9]{8,13}$/.test(number)) {
    throw new Error('Nomor WhatsApp harus menggunakan kode negara Indonesia 62 dan total 10–15 digit.');
  }
  return number;
}
