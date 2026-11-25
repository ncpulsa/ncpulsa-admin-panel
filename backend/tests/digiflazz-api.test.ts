import { describe, it, expect } from 'vitest';
import { parseDigiflazzInquiry, parseDigiflazzPayment, parseDigiflazzPrepaid } from '../src/digiflazz-service';
import { jakartaDayExpiry } from '../src/transaction-settlement';

describe('Digiflazz Buyer API prepaid response parser', () => {
  it('classifies success, failure and pending using the official data envelope', () => {
    expect(parseDigiflazzPrepaid(200, JSON.stringify({data:{status:'Sukses',rc:'00',message:'Transaksi Sukses',sn:'SN-001'}})))
      .toMatchObject({status:'success',serialNumber:'SN-001'});
    expect(parseDigiflazzPrepaid(200, JSON.stringify({data:{status:'Gagal',rc:'02',message:'Nomor tujuan salah'}})))
      .toMatchObject({status:'failed'});
    expect(parseDigiflazzPrepaid(200, JSON.stringify({data:{status:'Pending',rc:'03',message:'Sedang diproses'}})))
      .toMatchObject({status:'pending'});
  });

  it('does not classify malformed or non-2xx responses as success', () => {
    expect(parseDigiflazzPrepaid(200, 'not-json')).toMatchObject({status:'unknown'});
    expect(parseDigiflazzPrepaid(500, JSON.stringify({data:{status:'Sukses',rc:'00'}}))).toMatchObject({status:'unknown'});
  });
});

describe('Digiflazz Buyer API postpaid parser', () => {
  const invoice = JSON.stringify({data:{
    status:'Sukses',rc:'00',message:'Inquiry berhasil',customer_name:'SUBSCRIBER NAME',
    admin:2750,price:300950,selling_price:302750,tarif:'R1/1300 VA',
    desc:{detail:[{nilai_tagihan:'300000',admin:'2750',periode:'202611'}]}
  }});

  it('parses the customer and PLN invoice amounts', () => {
    expect(parseDigiflazzInquiry(200, invoice)).toMatchObject({
      status:'success',customerName:'SUBSCRIBER NAME',
      billAmount:300000,adminFee:2750,totalAmount:302750,providerCost:300950,
      billPeriod:'202611',tariff:'R1/1300 VA'
    });
  });

  it('keeps incomplete invoice amounts unknown', () => {
    expect(parseDigiflazzInquiry(200, JSON.stringify({data:{status:'Sukses',rc:'00',customer_name:'TEST'}})))
      .toMatchObject({status:'unknown'});
  });

  it('parses payment status using the same Digiflazz data envelope', () => {
    expect(parseDigiflazzPayment(200, JSON.stringify({data:{status:'Sukses',rc:'00',sn:'BILL-001'}})))
      .toMatchObject({status:'success',serialNumber:'BILL-001'});
  });
});

describe('Postpaid inquiry expiry', () => {
  it('expires at the end of the same Jakarta calendar day', () => {
    const date = new Date('2026-11-23T02:00:00.000Z');
    expect(jakartaDayExpiry(date)).toBe('2026-11-23T17:00:00.000Z');
  });
});
