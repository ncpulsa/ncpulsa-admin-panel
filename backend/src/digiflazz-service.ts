import { decryptSecret } from './security';

const ENDPOINT = 'https://api.digiflazz.com/v1/transaction';
const TIMEOUT_MS = 30000;

export type DigiflazzState = 'success' | 'failed' | 'pending' | 'unknown';
export type DigiflazzCredentials = { username: string; apiKey: string };

function md5(input: string): string {
  const bytes = new TextEncoder().encode(input), len = bytes.length, words: number[] = [];
  for (let i = 0; i < len; i++) words[i >> 2] = (words[i >> 2] || 0) | (bytes[i] << ((i % 4) * 8));
  words[len >> 2] = (words[len >> 2] || 0) | (0x80 << ((len % 4) * 8));
  words[(((len + 8) >> 6) << 4) + 14] = len * 8;
  let a0 = 0x67452301 | 0, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476 | 0;
  const shifts = [7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0);
  for (let offset = 0; offset < words.length; offset += 16) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number, g: number, s: number;
      if (i < 16) { F = (B & C) | (~B & D); g = i; s = shifts[i % 4]; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; s = shifts[4 + i % 4]; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; s = shifts[8 + i % 4]; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; s = shifts[12 + i % 4]; }
      const x = (A + F + K[i] + (words[offset + g] || 0)) | 0;
      const rot = (x << s) | (x >>> (32 - s));
      A = D; D = C; C = B; B = (B + rot) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  return [a0,b0,c0,d0].map(v => [0,8,16,24].map(n => ((v >>> n) & 255).toString(16).padStart(2,'0')).join('')).join('');
}

export async function getDigiflazzCredentials(db: D1Database, secret: string): Promise<DigiflazzCredentials & { configured: boolean }> {
  const row = await db.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?')
    .bind('digiflazz-catalog', 'production').first<any>();
  let config: any = {};
  try { config = JSON.parse(String(row?.config_json || '{}')); } catch {}
  const apiKey = config.apiKeyEncrypted ? await decryptSecret(String(config.apiKeyEncrypted), secret) : '';
  const username = String(config.username || '');
  return { username, apiKey, configured: !!(username && apiKey) };
}

function signature(credentials: DigiflazzCredentials, refId: string): string {
  return md5(credentials.username + credentials.apiKey + refId);
}

async function post(payload: Record<string, unknown>): Promise<{ httpStatus: number; raw: string; data: any }> {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const raw = await response.text();
  let parsed: any = null;
  try { parsed = JSON.parse(raw); } catch {}
  if (!parsed || typeof parsed !== 'object') {
    return { httpStatus: response.status, raw: raw.slice(0, 4000), data: null };
  }
  return { httpStatus: response.status, raw: raw.slice(0, 4000), data: parsed.data || null };
}

function classify(data: any, httpStatus: number): DigiflazzState {
  if (httpStatus < 200 || httpStatus >= 300 || !data) return 'unknown';
  const status = String(data.status || '').toLowerCase();
  const rc = String(data.rc || '');
  if (status === 'sukses' || status === 'success' || rc === '00') return 'success';
  if (status === 'gagal' || status === 'failed' || rc === '02') return 'failed';
  if (status === 'pending' || rc === '01' || rc === '03') return 'pending';
  return 'unknown';
}

function safeMessage(data: any, raw: string): string {
  return String(data?.message || data?.status || raw || 'Respons Digiflazz belum dapat dipastikan.').slice(0, 1000);
}

export function parseDigiflazzPrepaid(httpStatus: number, raw: string) {
  let json: any = null;
  try { json = JSON.parse(raw); } catch {}
  const data = json?.data || null;
  return {
    status: classify(data, httpStatus),
    serialNumber: data?.sn ? String(data.sn).slice(0, 500) : null,
    message: safeMessage(data, raw),
    data
  };
}

export async function requestDigiflazzPrepaid(credentials: DigiflazzCredentials, sku: string, customerNo: string, refId: string) {
  const response = await post({
    username: credentials.username,
    buyer_sku_code: sku,
    customer_no: customerNo,
    ref_id: refId,
    sign: signature(credentials, refId),
    testing: false
  });
  return { ...response, parsed: parseDigiflazzPrepaid(response.httpStatus, response.raw) };
}

export function parseDigiflazzInquiry(httpStatus: number, raw: string) {
  let json: any = null;
  try { json = JSON.parse(raw); } catch {}
  const data = json?.data || null;
  const status = classify(data, httpStatus);
  const detail = Array.isArray(data?.desc?.detail) ? data.desc.detail : [];
  const detailTotal = detail.reduce((sum: number, item: any) => sum + (Number(item?.nilai_tagihan) || 0), 0);
  const adminFee = Number(data?.admin ?? 0);
  const totalAmount = Number(data?.selling_price ?? (detailTotal > 0 ? detailTotal + adminFee : 0));
  const billAmount = detailTotal > 0 ? detailTotal : totalAmount - adminFee;
  const providerCost = Number(data?.price);
  const validAmounts = Number.isSafeInteger(billAmount) && billAmount > 0 &&
    Number.isSafeInteger(adminFee) && adminFee >= 0 &&
    Number.isSafeInteger(totalAmount) && totalAmount > 0 &&
    Number.isSafeInteger(providerCost) && providerCost > 0 && totalAmount >= billAmount;
  return {
    status: status === 'success' && validAmounts ? 'success' as DigiflazzState : status === 'success' ? 'unknown' as DigiflazzState : status,
    customerName: data?.customer_name ? String(data.customer_name).slice(0, 200) : null,
    billAmount: validAmounts ? billAmount : null,
    adminFee: validAmounts ? adminFee : null,
    totalAmount: validAmounts ? totalAmount : null,
    providerCost: validAmounts ? providerCost : null,
    serialNumber: null,
    message: safeMessage(data, raw),
    data
  };
}

export function parseDigiflazzPayment(httpStatus: number, raw: string) {
  const parsed = parseDigiflazzPrepaid(httpStatus, raw);
  return { status: parsed.status, serialNumber: parsed.serialNumber, message: parsed.message, data: parsed.data };
}

export async function requestDigiflazzPostpaid(
  credentials: DigiflazzCredentials,
  sku: string,
  customerNo: string,
  refId: string,
  command: 'inq-pasca' | 'pay-pasca' | 'status-pasca'
) {
  return post({
    commands: command,
    username: credentials.username,
    buyer_sku_code: sku,
    customer_no: customerNo,
    ref_id: refId,
    sign: signature(credentials, refId)
  });
}

export async function logDigiflazzRequest(db: D1Database, refId: string, httpStatus: number, raw: string, durationMs: number) {
  await db.prepare('INSERT INTO provider_request_logs(id,provider,mode,request_ref,http_status,response_body,duration_ms,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), 'digiflazz-api', 'production', refId, httpStatus, raw.slice(0, 4000), durationMs, new Date().toISOString()).run();
}

export async function verifyDigiflazzWebhook(rawBody: string, signatureHeader: string, secret: string): Promise<boolean> {
  if (!secret || !signatureHeader) return false;
  const supplied = signatureHeader.trim().replace(/^sha1=/i, '').toLowerCase();
  if (!/^[a-f0-9]{40}$/.test(supplied)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody)));
  const expected = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  if (expected.length !== supplied.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  return diff === 0;
}


// Compatibility exports for the existing transaction orchestration. All requests below
// go directly to Digiflazz Buyer API; no Otomax relay is called.
export async function getOtomaxCredentials(db: D1Database, secret: string) {
  const credentials = await getDigiflazzCredentials(db, secret);
  return { id: credentials.username, user: credentials.username, pin: credentials.apiKey, pass: credentials.apiKey,
    username: credentials.username, apiKey: credentials.apiKey };
}
type LegacyCredentials = { id: string; user: string; pin: string; pass: string; username?: string; apiKey?: string };
function apiCredentials(c: LegacyCredentials): DigiflazzCredentials {
  return { username: String(c.username || c.user || c.id || ''), apiKey: String(c.apiKey || c.pass || '') };
}
export async function requestOtomax(_env: unknown, credentials: LegacyCredentials, sku: string, destination: string, refId: string) {
  const response = await requestDigiflazzPrepaid(apiCredentials(credentials), sku, destination, refId);
  return { httpStatus: response.httpStatus, raw: response.raw, parsed: {
    status: response.parsed.status, serialNumber: response.parsed.serialNumber, message: response.parsed.message
  }};
}
export async function requestOtomaxPostpaid(_env: unknown, credentials: LegacyCredentials, sku: string, destination: string, refId: string, kind: 5 | 6) {
  return requestDigiflazzPostpaid(apiCredentials(credentials), sku, destination, refId, kind === 5 ? 'inq-pasca' : 'pay-pasca');
}
export async function requestOtomaxPlnInquiry(_env: unknown, credentials: LegacyCredentials, sku: string, destination: string, refId: string) {
  return requestDigiflazzPostpaid(apiCredentials(credentials), sku, destination, refId, 'inq-pasca');
}
export function parseOtomaxInquiry(raw: string) {
  const parsed = parseDigiflazzInquiry(200, raw);
  return { status: parsed.status, customerName: parsed.customerName, billAmount: parsed.billAmount,
    adminFee: parsed.adminFee, totalAmount: parsed.totalAmount, providerCost: parsed.providerCost,
    serialNumber: parsed.serialNumber, message: parsed.message };
}
export function parseOtomaxPayment(raw: string) {
  return parseDigiflazzPayment(200, raw);
}
export async function logOtomaxRequest(db: D1Database, refId: string, httpStatus: number, raw: string, durationMs: number) {
  return logDigiflazzRequest(db, refId, httpStatus, raw, durationMs);
}
export async function requestDigiflazzPostpaidStatus(credentials: LegacyCredentials, sku: string, destination: string, refId: string) {
  return requestDigiflazzPostpaid(apiCredentials(credentials), sku, destination, refId, 'status-pasca');
}


export async function requestDigiflazzBalance(credentials: DigiflazzCredentials) {
  const response = await fetch('https://api.digiflazz.com/v1/cek-saldo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({
      cmd: 'deposit',
      username: credentials.username,
      sign: md5(credentials.username + credentials.apiKey + 'depo')
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const raw = await response.text();
  let json: any = null;
  try { json = JSON.parse(raw); } catch {}
  const data = json?.data || null;
  const balance = Number(data?.deposit);
  return {
    httpStatus: response.status,
    raw: raw.slice(0, 4000),
    balance: Number.isSafeInteger(balance) && balance >= 0 ? balance : null,
    message: String(data?.message || json?.message || 'Respons cek saldo tidak dikenali.')
  };
}
