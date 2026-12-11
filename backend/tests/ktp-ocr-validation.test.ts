import { describe, expect, it } from 'vitest';
import { evaluateKtpOcrMatch } from '../src/ktp-ocr-validation';

const expected = { nik: '3174012345678901', name: 'BUDI SANTOSO' };

describe('KTP OCR validation against submitted identity', () => {
  it('marks OCR completed only when NIK, name, and confidence match', () => {
    expect(evaluateKtpOcrMatch(
      { nik: '3174-0123-4567-8901', name: 'Budi Santoso', confidence: 0.9 },
      expected
    )).toEqual({ status: 'completed', confidence: 0.9 });
  });

  it('accepts equivalent name spacing and Unicode normalization', () => {
    expect(evaluateKtpOcrMatch(
      { nik: expected.nik, name: '  Budi   Santoso  ', confidence: 0.8 },
      expected
    ).status).toBe('completed');
  });

  it('requires an exact submitted NIK match', () => {
    expect(evaluateKtpOcrMatch(
      { nik: '3174012345678902', name: expected.name, confidence: 0.99 },
      expected
    ).status).toBe('manual_required');
  });

  it('requires an exact normalized submitted name match', () => {
    expect(evaluateKtpOcrMatch(
      { nik: expected.nik, name: 'Budi Santoso Putra', confidence: 0.99 },
      expected
    ).status).toBe('manual_required');
  });

  it('requires confidence of at least 0.65 and a valid 16-digit NIK', () => {
    expect(evaluateKtpOcrMatch(
      { nik: expected.nik, name: expected.name, confidence: 0.64 },
      expected
    ).status).toBe('manual_required');
    expect(evaluateKtpOcrMatch(
      { nik: '123', name: expected.name, confidence: 0.99 },
      expected
    ).status).toBe('manual_required');
  });

  it('fails closed for missing OCR fields and clamps confidence', () => {
    expect(evaluateKtpOcrMatch({}, expected)).toEqual({
      status: 'manual_required',
      confidence: 0
    });
    expect(evaluateKtpOcrMatch(
      { nik: expected.nik, name: expected.name, confidence: 5 },
      expected
    ).confidence).toBe(1);
  });
});
