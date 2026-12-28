import { describe, it, expect } from 'vitest';
import { extractDigiflazzPostpaidCustomerName, parseDigiflazzBalance, parseDigiflazzDepositTicket, parseDigiflazzInquiry, parseDigiflazzPayment, parseDigiflazzPrepaid, verifyDigiflazzWebhook } from '../src/digiflazz-service';
import { jakartaDayExpiry } from '../src/transaction-settlement';
import { MAX_WEBHOOK_BODY_BYTES, readWebhookBody } from '../src/digiflazz';


describe('Digiflazz Buyer API balance response parser', () => {
  it('reads the documented data.deposit response', () => {
    expect(parseDigiflazzBalance(200, JSON.stringify({data:{deposit:500000000000}})))
      .toMatchObject({balance:500000000000});
  });

  it('accepts equivalent nested relay envelopes and numeric strings', () => {
    expect(parseDigiflazzBalance(200, JSON.stringify({result:{data:{deposit:'125000'}}})))
      .toMatchObject({balance:125000});
    expect(parseDigiflazzBalance(200, JSON.stringify({data:{deposit:'Rp 1.250.000'}})))
      .toMatchObject({balance:1250000});
    expect(parseDigiflazzBalance(200, JSON.stringify(JSON.stringify({data:{deposit:75000}}))))
      .toMatchObject({balance:75000});
  });

  it('does not fabricate a balance for errors, malformed JSON, or invalid amounts', () => {
    expect(parseDigiflazzBalance(200, 'not-json').balance).toBeNull();
    expect(parseDigiflazzBalance(502, JSON.stringify({data:{deposit:1000}})).balance).toBeNull();
    expect(parseDigiflazzBalance(200, JSON.stringify({data:{deposit:'unknown'}})).balance).toBeNull();
    expect(parseDigiflazzBalance(200, JSON.stringify({data:{message:'API key salah'}})))
      .toMatchObject({balance:null,message:'API key salah'});
  });
});

describe('Digiflazz Buyer deposit ticket response parser', () => {
  it('accepts a confirmed deposit ticket response', () => {
    expect(parseDigiflazzDepositTicket(200, JSON.stringify({data:{
      rc:'00',message:'Tiket deposit dibuat',payment_method:'Flip',account_no:'123456',amount:200123
    }}))).toMatchObject({ok:true,rc:'00',data:{account_no:'123456',amount:200123}});
  });

  it('does not accept missing data, non-success RC, or HTTP errors', () => {
    expect(parseDigiflazzDepositTicket(200, JSON.stringify({data:{rc:'01',message:'Pending'}})).ok).toBe(false);
    expect(parseDigiflazzDepositTicket(200, JSON.stringify({data:{rc:'00'}})).ok).toBe(true);
    expect(parseDigiflazzDepositTicket(502, JSON.stringify({data:{rc:'00'}})).ok).toBe(false);
    expect(parseDigiflazzDepositTicket(200, 'not-json').ok).toBe(false);
  });
});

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

  it('extracts customer names from nested Digiflazz response objects', () => {
    expect(extractDigiflazzPostpaidCustomerName(JSON.stringify({data:{result:{customer:{name:'NAMA LENGKAP'}}}})))
      .toBe('NAMA LENGKAP');
  });

  it('rejects masked names for payment reconciliation but preserves them in inquiry display', () => {
    for (const value of ['***', 'N***A', 'A•••• B', 'NAMA..']) {
      expect(extractDigiflazzPostpaidCustomerName(JSON.stringify({data:{customer_name:value}}))).toBeNull();
    }
    expect(parseDigiflazzInquiry(200, JSON.stringify({data:{
      status:'Sukses',rc:'00',customer_name:'***',admin:100,price:1100,selling_price:1200,
      desc:{detail:[{nilai_tagihan:'1100'}]}
    }})).customerName).toBe('***');
    expect(parseDigiflazzInquiry(200, JSON.stringify({data:{
      status:'Sukses',rc:'00',customer_name:'BUDI***',admin:100,price:1100,selling_price:1200,
      desc:{detail:[{nilai_tagihan:'1100'}]}
    }})).customerName).toBe('BUDI***');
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


describe('Digiflazz webhook HMAC-SHA1 verification', () => {
  async function signature(body: string, secret: string) {
    const key = await crypto.subtle.importKey(
      'raw', new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']
    );
    const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
    return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  }

  it('accepts the official sha1=<hex> header for the exact raw JSON body', async () => {
    const body = '{ "data": { "ref_id": "123", "status": "Sukses" } }';
    const secret = 'nc-pulsa-webhook-secret-test-1234567890';
    const digest = await signature(body, secret);
    await expect(verifyDigiflazzWebhook(body, 'sha1=' + digest, secret)).resolves.toBe(true);
  });

  it('rejects a changed body, missing signature, or wrong secret', async () => {
    const body = '{"data":{"ref_id":"123","status":"Sukses"}}';
    const secret = 'nc-pulsa-webhook-secret-test-1234567890';
    const digest = await signature(body, secret);
    await expect(verifyDigiflazzWebhook(body + ' ', 'sha1=' + digest, secret)).resolves.toBe(false);
    await expect(verifyDigiflazzWebhook(body, '', secret)).resolves.toBe(false);
    await expect(verifyDigiflazzWebhook(body, 'sha1=' + digest, secret + '-wrong')).resolves.toBe(false);
  });
});


describe('Digiflazz webhook request body size limit', () => {
  it('accepts a body exactly at the configured limit', async () => {
    const body = 'x'.repeat(MAX_WEBHOOK_BODY_BYTES);
    await expect(readWebhookBody(new Request('https://example.test/webhook', { method: 'POST', body })))
      .resolves.toBe(body);
  });

  it('rejects a body larger than the configured limit', async () => {
    const body = 'x'.repeat(MAX_WEBHOOK_BODY_BYTES + 1);
    await expect(readWebhookBody(new Request('https://example.test/webhook', { method: 'POST', body })))
      .resolves.toBeNull();
  });

  it('rejects invalid UTF-8 instead of parsing replacement characters', async () => {
    const body = new Uint8Array([0xff, 0xfe]);
    await expect(readWebhookBody(new Request('https://example.test/webhook', { method: 'POST', body })))
      .rejects.toThrow();
  });
});
