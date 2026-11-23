import { decryptSecret } from './security';
import { sendTransactionPush } from './firebase-push';

const RELAY_TIMEOUT_MS = 30000;

type RelayEnv = { NCPULSA_RELAY_URL?: string; NCPULSA_RELAY_SECRET?: string };

async function requestViaRelay(env: RelayEnv, params: Record<string, string>): Promise<{ httpStatus: number; raw: string }> {
  const endpoint = String(env.NCPULSA_RELAY_URL || '').trim();
  const secret = String(env.NCPULSA_RELAY_SECRET || '');
  if (!endpoint || !secret) throw new Error('Otomax relay belum dikonfigurasi.');
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new Error('URL Otomax relay tidak valid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error('URL Otomax relay wajib HTTPS dan tidak boleh berisi kredensial/query.');
  const response = await fetch(url.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-NcPulsa-Relay-Key': secret
    },
    body: JSON.stringify({ action: 'otomax', ...params, testing: 'false' }),
    signal: AbortSignal.timeout(RELAY_TIMEOUT_MS)
  });
  const payload = await response.json().catch(() => null) as any;
  if (!response.ok || !payload || typeof payload !== 'object' || typeof payload.response !== 'string' || !Number.isInteger(Number(payload.http_status)))
    throw new Error('Relay Otomax mengembalikan respons tidak valid (HTTP ' + response.status + ').');
  return { httpStatus: Number(payload.http_status), raw: payload.response };
}

export type OtomaxState = 'success' | 'failed' | 'pending' | 'unknown';

export function parseOtomaxReportedBalance(raw: string): number | null {
  const match = String(raw || '').match(/(?:SISA\s+SALDO|SALDO)\s*[:=]?\s*(?:Rp\.?\s*)?([0-9][0-9.,]*)/i);
  if (!match) return null;
  const digits = match[1].replace(/[^0-9]/g, '');
  const value = Number(digits);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}


export async function getOtomaxCredentials(db: D1Database, secret: string) {
  const row = await db.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?')
    .bind('otomax', 'buyer_credentials').first<any>();
  let config: any = {};
  try { config = JSON.parse(String(row?.config_json || '{}')); } catch {}
  const decrypt = async (value: unknown) => value ? decryptSecret(String(value), secret) : '';
  return {
    id: String(config.id || ''),
    user: String(config.user || ''),
    pin: await decrypt(config.productionPinEncrypted),
    pass: await decrypt(config.productionPassEncrypted)
  };
}

export function parseOtomaxResponse(raw: string): { status: OtomaxState; serialNumber: string | null; message: string } {
  const text = String(raw || '').trim();
  if (/\bBERHASIL\b/i.test(text)) {
    const sn = text.match(/\bSN\s*:\s*([^\s.]+)/i)?.[1] || null;
    return { status: 'success', serialNumber: sn, message: text.slice(0, 1000) };
  }
  if (/\bGAGAL\b/i.test(text)) return { status: 'failed', serialNumber: null, message: text.slice(0, 1000) };
  if (/\b(PROSES|DIPROSES|PENDING|SEGERA\s+DIPROSES)\b/i.test(text))
    return { status: 'pending', serialNumber: null, message: text.slice(0, 1000) };
  return { status: 'unknown', serialNumber: null, message: text.slice(0, 1000) || 'Respons Otomax kosong; status perlu direkonsiliasi.' };
}

export async function requestOtomax(
  env: RelayEnv,
  credentials: { id: string; user: string; pin: string; pass: string },
  productCode: string,
  destination: string,
  idtrx: string
): Promise<{ httpStatus: number; raw: string; parsed: ReturnType<typeof parseOtomaxResponse> }> {
  const response = await requestViaRelay(env, {
    id: credentials.id, pin: credentials.pin, user: credentials.user, pass: credentials.pass,
    kodeproduk: productCode, tujuan: destination, idtrx
  });
  const raw = response.raw;
  return { httpStatus: response.httpStatus, raw, parsed: response.httpStatus >= 200 && response.httpStatus < 300
    ? parseOtomaxResponse(raw)
    : { status: 'unknown', serialNumber: null, message: 'HTTP provider ' + response.httpStatus + ': ' + raw.slice(0, 900) } };
}

export async function logOtomaxRequest(
  db: D1Database, idtrx: string, httpStatus: number, raw: string, durationMs: number
) {
  await db.prepare(
    'INSERT INTO provider_request_logs(id,provider,mode,request_ref,http_status,response_body,duration_ms,created_at) VALUES(?,?,?,?,?,?,?,?)'
  ).bind(crypto.randomUUID(), 'otomax', 'production', idtrx, httpStatus, raw.slice(0, 4000), durationMs, new Date().toISOString()).run();
}


export type OtomaxInvoice = {
  status: OtomaxState;
  customerName: string | null;
  billAmount: number | null;
  adminFee: number | null;
  totalAmount: number | null;
  providerCost: number | null;
  serialNumber: string | null;
  message: string;
};

function numericField(raw: string, key: string): number | null {
  const match = raw.match(new RegExp('(?:^|[/ .])' + key + '=(\\d+)(?=[/ .]|$)', 'i'));
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function parseOtomaxInquiry(raw: string): OtomaxInvoice {
  const text = String(raw || '').trim();
  if (/cek Tagihan SUKSES/i.test(text)) {
    const billAmount = numericField(text, 'Tagihan');
    const adminFee = numericField(text, 'Admin');
    const totalAmount = numericField(text, 'Total Tagihan');
    const providerCost = numericField(text, 'Harga');
    const details = text.match(/\bSN:(.*?)(?:\/Tagihan=)/i)?.[1] || '';
    const customerName = details.match(/(?:^|\/)Nama=([^/]+)/i)?.[1]?.trim() || null;
    if (billAmount === null || adminFee === null || totalAmount === null || providerCost === null || billAmount <= 0 || totalAmount <= 0 || providerCost <= 0 || totalAmount < billAmount)
      return { status: 'unknown', customerName, billAmount, adminFee, totalAmount, providerCost, serialNumber: null, message: text.slice(0,1000) || 'Format tagihan Otomax tidak lengkap.' };
    return { status: 'success', customerName, billAmount, adminFee, totalAmount, providerCost, serialNumber: null, message: text.slice(0,1000) };
  }
  if (/\bGAGAL\b/i.test(text)) return { status: 'failed', customerName: null, billAmount: null, adminFee: null, totalAmount: null, providerCost: null, serialNumber: null, message: text.slice(0,1000) };
  if (/\b(PROSES|DIPROSES|PENDING)\b/i.test(text)) return { status: 'pending', customerName: null, billAmount: null, adminFee: null, totalAmount: null, providerCost: null, serialNumber: null, message: text.slice(0,1000) };
  return { status: 'unknown', customerName: null, billAmount: null, adminFee: null, totalAmount: null, providerCost: null, serialNumber: null, message: text.slice(0,1000) || 'Respons inquiry Otomax kosong.' };
}

export function parseOtomaxPayment(raw: string): { status: OtomaxState; serialNumber: string | null; message: string } {
  const text = String(raw || '').trim();
  if (/bayar Tagihan SUKSES/i.test(text)) {
    const sn = text.match(/\bSN:(.*?)(?:\/Tagihan=)/i)?.[1]?.trim() || null;
    return { status: 'success', serialNumber: sn, message: text.slice(0,1000) };
  }
  if (/\bGAGAL\b/i.test(text)) return { status: 'failed', serialNumber: null, message: text.slice(0,1000) };
  if (/\b(PROSES|DIPROSES|PENDING)\b/i.test(text)) return { status: 'pending', serialNumber: null, message: text.slice(0,1000) };
  return { status: 'unknown', serialNumber: null, message: text.slice(0,1000) || 'Respons pembayaran Otomax kosong.' };
}

// PLN pascabayar inquiry: sama dengan script PHP yang berhasil, jenis=5 tanpa parameter tambahan.
export async function requestOtomaxPlnInquiry(env: RelayEnv, credentials: { id: string; user: string; pin: string; pass: string }, productCode: string, destination: string, idtrx: string): Promise<{ httpStatus: number; raw: string }> {
  return requestViaRelay(env, {
    id: credentials.id, pin: credentials.pin, user: credentials.user, pass: credentials.pass,
    kodeproduk: productCode, tujuan: destination, idtrx, jenis: '5'
  });
}

export async function requestOtomaxPostpaid(
  env: RelayEnv,
  credentials: { id: string; user: string; pin: string; pass: string },
  productCode: string,
  destination: string,
  idtrx: string,
  kind: 5 | 6
): Promise<{ httpStatus: number; raw: string }> {
  return requestViaRelay(env, {
    id: credentials.id, pin: credentials.pin, user: credentials.user, pass: credentials.pass,
    kodeproduk: productCode, tujuan: destination, idtrx,
    jenis: String(kind), version: '2'
  });
}

function jakartaDay(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function jakartaDayExpiry(date: Date): string {
  const day = jakartaDay(date);
  const [year, month, dayNumber] = day.split('-').map(Number);
  // Jakarta is UTC+7; the end of the local calendar day is next midnight minus one millisecond.
  return new Date(Date.UTC(year, month - 1, dayNumber + 1) - 7 * 60 * 60 * 1000).toISOString();
}

export async function settleOtomaxTransaction(
  db: D1Database,
  transactionId: string,
  status: 'success' | 'failed',
  serialNumber: string | null,
  message: string,
  source: 'otomax_response' | 'otomax_callback' | 'digiflazz_response' | 'digiflazz_webhook',
  env?: import('./types').Env
): Promise<boolean> {
  const now = new Date().toISOString();
  const result = await db.batch([
    db.prepare('UPDATE transactions SET status=?,serial_number=?,provider_message=?,updated_at=? WHERE id=? AND status="pending"')
      .bind(status, serialNumber, message.slice(0, 1000), now, transactionId),
    db.prepare('INSERT INTO transaction_status_history(id,transaction_id,old_status,new_status,source,note,created_at) SELECT ?,?,"pending",?,?,?,? WHERE changes()=1')
      .bind(crypto.randomUUID(), transactionId, status, source, message.slice(0, 500), now),
    db.prepare('INSERT INTO notifications(id,user_id,title,message,channel,status,created_at) SELECT ?,user_id,?,?, "in_app","queued",? FROM transactions WHERE id=? AND status=? AND updated_at=? AND changes()=1')
      .bind(crypto.randomUUID(), status === 'success' ? 'Transaksi berhasil' : 'Transaksi gagal',
        status === 'success' ? 'Pesanan berhasil diproses.' : 'Pesanan gagal. Saldo dikembalikan ke wallet.',
        now, transactionId, status, now),
    db.prepare('UPDATE wallets SET balance=balance+(SELECT selling_price FROM transactions WHERE id=?),updated_at=? WHERE user_id=(SELECT user_id FROM transactions WHERE id=?) AND ?="failed" AND EXISTS(SELECT 1 FROM transaction_status_history WHERE transaction_id=? AND new_status="failed" AND created_at=?) AND NOT EXISTS(SELECT 1 FROM wallet_ledger WHERE reference_type="transaction_refund" AND reference_id=?)')
      .bind(transactionId, now, transactionId, status, transactionId, now, transactionId),
    db.prepare('INSERT OR IGNORE INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) SELECT ?,user_id,selling_price,"credit","transaction_refund",?,"Refund transaksi provider gagal",? FROM transactions WHERE id=? AND status="failed" AND updated_at=? AND NOT EXISTS(SELECT 1 FROM wallet_ledger WHERE reference_type="transaction_refund" AND reference_id=?) AND changes()=1')
      .bind(crypto.randomUUID(), transactionId, now, transactionId, now, transactionId),
    db.prepare('INSERT OR IGNORE INTO commissions(id,user_id,transaction_id,amount,status,created_at) SELECT ?,u.upline_id,t.id,CAST(t.profit*COALESCE(rl.commission_rate,0)/100 AS INTEGER),"approved",? FROM transactions t JOIN users u ON u.id=t.user_id LEFT JOIN reseller_levels rl ON rl.name=(SELECT level FROM users WHERE id=u.upline_id) WHERE t.id=? AND t.status="success" AND u.upline_id IS NOT NULL')
      .bind(crypto.randomUUID(), now, transactionId)
  ]);
  const changed = Number(result[0]?.meta?.changes || 0) === 1;
  if (changed && env) {
    const owner = await db.prepare('SELECT user_id FROM transactions WHERE id=?').bind(transactionId).first<{user_id:string}>();
    if (owner?.user_id) {
      try { await sendTransactionPush(env, owner.user_id, transactionId, status); }
      catch (error) { console.error('TRANSACTION_PUSH_ERROR', error instanceof Error ? error.message : String(error)); }
    }
  }
  return changed;
}
