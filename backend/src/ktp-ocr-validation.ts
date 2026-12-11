export type KtpOcrStatus = 'completed' | 'manual_required';

export function evaluateKtpOcrMatch(
  ocr: { nik?: unknown; name?: unknown; confidence?: unknown },
  expected: { nik: string; name: string }
): { status: KtpOcrStatus; confidence: number } {
  const nik = String(ocr.nik ?? '').replace(/\\D/g, '');
  const name = String(ocr.name ?? '').trim().replace(/\\s+/g, ' ');
  const rawConfidence = Number(ocr.confidence) || 0;
  const confidence = Math.max(0, Math.min(1, rawConfidence));
  const expectedNik = expected.nik.replace(/\\D/g, '');
  const normalizeName = (value: string) =>
    value.normalize('NFKC').toLocaleUpperCase('id-ID').replace(/[^A-Z0-9]/g, '');
  const matchesSubmittedData =
    nik === expectedNik && normalizeName(name) === normalizeName(expected.name);

  return {
    status:
      /^\\d{16}$/.test(nik) &&
      name.length >= 2 &&
      name.length <= 100 &&
      confidence >= 0.65 &&
      matchesSubmittedData
        ? 'completed'
        : 'manual_required',
    confidence
  };
}
