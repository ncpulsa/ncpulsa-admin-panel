import { describe, it, expect } from 'vitest';
import { parseOtomaxInquiry, parseOtomaxPayment, parseOtomaxResponse, parseOtomaxReportedBalance, jakartaDayExpiry } from '../src/otomax-service';

describe('Otomax postpaid v2 parser', () => {
  it('parses a successful PLN inquiry and invoice amounts', () => {
    const raw = 'Code=pln cek Tagihan SUKSES ke 530000000001 SN:Nama=SUBCRIBER NAME/Periode=202202/Meter=-/Tarif=R1/Daya=1300/Denda=0/Ref=/Tagihan=300000/Admin=2750/Total Tagihan=302750/JmlBulan=1.Saldo=0.Harga=300950.Clientid=123456.';
    expect(parseOtomaxInquiry(raw)).toMatchObject({
      status: 'success', customerName: 'SUBCRIBER NAME',
      billAmount: 300000, adminFee: 2750, totalAmount: 302750, providerCost: 300950
    });
  });

  it('does not treat incomplete invoice text as a valid bill', () => {
    expect(parseOtomaxInquiry('Code=pln cek Tagihan SUKSES ke 530000000001 SN:Nama=TEST')).toMatchObject({ status: 'unknown' });
  });

  it('maps explicit failure and pending payment responses', () => {
    expect(parseOtomaxPayment('Code=pln ke 530000000004 GAGAL. Saldo=100000. Alasan = Transaksi Gagal.')).toMatchObject({ status: 'failed' });
    expect(parseOtomaxPayment('Code=pln ke 530000000004 PROSES.')).toMatchObject({ status: 'pending' });
  });

  it('parses a successful payment and keeps serial detail', () => {
    const raw = 'Code=pln bayar Tagihan SUKSES ke 530000000001 SN:Nama=SUBCRIBER NAME/Periode=202202/Ref=SN123/Tagihan=300000/Admin=2750/Total Tagihan=302750/JmlBulan=1.Saldo=0.Harga=300950.Clientid=123456.Clientidinq=123455.';
    expect(parseOtomaxPayment(raw)).toMatchObject({ status: 'success', serialNumber: 'Nama=SUBCRIBER NAME/Periode=202202/Ref=SN123' });
  });

  it('expires inquiry at the end of the same Jakarta calendar day', () => {
    const date = new Date('2026-11-23T02:00:00.000Z');
    expect(jakartaDayExpiry(date)).toBe('2026-11-23T17:00:00.000Z');
  });
});

describe('Otomax prepaid response parser', () => {
  it('parses official success, failure, and pending response shapes', () => {
    expect(parseOtomaxResponse('TRX S1.087800001230 BERHASIL, HRG:10000 SN:1234567890. SISA SALDO:990000 CLIENTID=12345678.'))
      .toMatchObject({ status: 'success', serialNumber: '1234567890' });
    expect(parseOtomaxResponse('TRX S1.087800001232 GAGAL, Nomor tujuan salah. SISA SALDO 1000000 CLIENTID=12345678.'))
      .toMatchObject({ status: 'failed' });
    expect(parseOtomaxResponse('Request S1 ke 087800001233 segera diproses Saldo=990000 CLIENTID=12345678.'))
      .toMatchObject({ status: 'pending' });
  });
});

describe('Otomax reported balance parser', () => {
  it('reads balances reported in prepaid and postpaid Otomax responses', () => {
    expect(parseOtomaxReportedBalance('TRX S1 BERHASIL. SISA SALDO:990000 CLIENTID=1')).toBe(990000);
    expect(parseOtomaxReportedBalance('Code=pln cek Tagihan SUKSES. Saldo=1.250.000.Harga=300950')).toBe(1250000);
    expect(parseOtomaxReportedBalance('Code=pln ke 530000000004 GAGAL. Saldo=100000.')).toBe(100000);
  });
  it('returns null when an Otomax response does not report a balance', () => {
    expect(parseOtomaxReportedBalance('PROSES')).toBeNull();
  });
});
