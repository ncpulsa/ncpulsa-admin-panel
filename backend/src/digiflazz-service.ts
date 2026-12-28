import { decryptSecret } from './security';
import type { Env } from './types';

const TIMEOUT_MS = 50000;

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

async function post(payload: Record<string, unknown>, env: Env, action: 'transaction' | 'balance' | 'price_list' | 'inquiry_pln' | 'deposit' = 'transaction'): Promise<{ httpStatus: number; raw: string; data: any }> {
  const relayUrl = String(env.NCPULSA_RELAY_URL || '').trim();
  const relaySecret = String(env.NCPULSA_RELAY_SECRET || '');
  if (!relayUrl || !relaySecret) throw new Error('Relay Digiflazz belum dikonfigurasi. Periksa NCPULSA_RELAY_URL dan NCPULSA_RELAY_SECRET pada Worker.');
  let target: URL;
  try { target = new URL(relayUrl); } catch { throw new Error('NCPULSA_RELAY_URL bukan URL yang valid.'); }
  if (target.protocol !== 'https:') throw new Error('Relay Digiflazz wajib menggunakan HTTPS.');
  const response = await fetch(target.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-NcPulsa-Relay-Key': relaySecret
    },
    body: JSON.stringify({ action, payload }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    // Workers supports only 'follow' or 'manual'; never use the unsupported 'error' mode.
    // Keep redirects manual so the relay endpoint cannot silently redirect credentials elsewhere.
    redirect: 'manual'
  });
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('Location');
    throw new Error('PHP relay mengembalikan redirect HTTP ' + response.status + (location ? ' ke lokasi lain' : '') + '. Periksa URL NCPULSA_RELAY_URL; endpoint relay harus merespons langsung tanpa redirect.');
  }
  // Read the complete relay envelope before parsing. Prepaid catalogs can be much larger than 6 KB.
  // Truncate only diagnostic/log output below, never the JSON used for parsing.
  const outerRaw = await response.text();
  let envelope: any = null;
  try { envelope = JSON.parse(outerRaw); } catch {}
  if (!response.ok || !envelope || envelope.ok !== true || typeof envelope.response !== 'string') {
    const message = String(envelope?.error || envelope?.message || outerRaw || ('HTTP ' + response.status)).slice(0, 1000);
    return { httpStatus: response.status, raw: JSON.stringify({ relay_error: message, relay_http_status: response.status }).slice(0, 4000), data: null };
  }
  // Parse the COMPLETE provider response. Catalog JSON can exceed 4,000 chars.
  // Truncation is only for stored/displayed logs, never before JSON.parse().
  const providerRaw = envelope.response;
  let providerJson: any = null;
  try { providerJson = JSON.parse(providerRaw); } catch {}
  const providerStatus = Number(envelope.http_status);
  return {
    httpStatus: Number.isInteger(providerStatus) && providerStatus >= 100 && providerStatus <= 599 ? providerStatus : 502,
    raw: providerRaw.slice(0, 4000),
    data: Array.isArray(providerJson?.data) ? providerJson.data : null
  };
}

function classify(data: any, httpStatus: number): DigiflazzState {
  if (!data) return 'unknown';
  const status = String(data.status || '').trim().toLowerCase();
  const rc = String(data.rc || '').trim();
  const providerMessage = String(data?.message || '').trim().toLowerCase();

  // Explicit terminal rejection from Digiflazz must win even when the
  // provider responds with HTTP 4xx/5xx. RC 44 is Digiflazz insufficient
  // balance; status Gagal is an explicit final failure.
  if (status === 'gagal' || status === 'failed' || rc === '44' ||
      /saldo\s+(tidak\s+cukup|tidak\s+mencukupi|kurang)|insufficient\s+balance|not\s+enough\s+balance/.test(providerMessage)) {
    return 'failed';
  }

  if (httpStatus < 200 || httpStatus >= 300) return 'unknown';
  if (status === 'sukses' || status === 'success') return 'success';
  if (status === 'pending' || status === 'proses' || status === 'process') return 'pending';
  if (!status && rc === '00') return 'success';
  if (!status && rc === '02') return 'failed';
  if (!status && rc === '03') return 'pending';
  // RC 01 means timeout; it does not prove that Digiflazz accepted the order.
  return 'unknown';
}

function safeMessage(data: any, raw: string): string {
  return String(data?.message || data?.status || raw || 'Respons Digiflazz belum dapat dipastikan.').slice(0, 1000);
}

export function parseDigiflazzPrepaid(httpStatus: number, raw: string) {
  let json: any = null;
  try { json = JSON.parse(raw); } catch {}
  const data = json?.data || null;
  const classificationData = data && typeof data === 'object'
    ? { ...data, message: data.message || json?.message || json?.error || '' }
    : { message: json?.message || json?.error || '' };
  return {
    status: classify(classificationData, httpStatus),
    serialNumber: data?.sn ? String(data.sn).slice(0, 500) : null,
    message: safeMessage(data || json, raw),
    data
  };
}

export async function requestDigiflazzPlnInquiry(credentials: DigiflazzCredentials, customerNo: string, env: Env) {
  const response = await post({
    username: credentials.username,
    customer_no: customerNo,
    sign: md5(credentials.username + credentials.apiKey + customerNo)
  }, env, 'inquiry_pln');
  let json: any = null;
  try { json = JSON.parse(response.raw); } catch {}
  const data = json?.data || null;
  const status = classify(data, response.httpStatus);
  return {
    ...response,
    parsed: {
      status,
      customerNo: String(data?.customer_no || customerNo),
      meterNo: data?.meter_no ? String(data.meter_no) : null,
      subscriberId: data?.subscriber_id ? String(data.subscriber_id) : null,
      customerName: data?.name ? String(data.name).slice(0, 200) : null,
      segmentPower: data?.segment_power ? String(data.segment_power).slice(0, 80) : null,
      message: safeMessage(data || json, response.raw)
    }
  };
}

export async function requestDigiflazzPrepaid(credentials: DigiflazzCredentials, sku: string, customerNo: string, refId: string, env: Env) {
  const response = await post({
    username: credentials.username,
    buyer_sku_code: sku,
    customer_no: customerNo,
    ref_id: refId,
    sign: signature(credentials, refId)
  }, env);
  return { ...response, parsed: parseDigiflazzPrepaid(response.httpStatus, response.raw) };
}

export function extractDigiflazzPostpaidCustomerName(raw: string, allowMasked = false): string | null {
  try {
    const root = JSON.parse(raw);
    const queue: Array<{ value: any; depth: number }> = [{ value: root, depth: 0 }];
    const visited = new Set<any>();
    const candidateKeys = ['customer_name', 'customerName', 'subscriber_name', 'subscriberName', 'nama_pelanggan', 'nama', 'name'];
    const nestedKeys = ['data', 'result', 'response', 'desc', 'customer', 'subscriber', 'bill', 'details', 'detail'];
    let inspected = 0;
    while (queue.length && inspected < 80) {
      const current = queue.shift()!;
      const value = current.value;
      if (!value || typeof value !== 'object' || visited.has(value) || current.depth > 5) continue;
      visited.add(value);
      inspected++;
      if (Array.isArray(value)) {
        for (const item of value) queue.push({ value: item, depth: current.depth + 1 });
        continue;
      }
      for (const key of candidateKeys) {
        const candidate = value[key];
        if (typeof candidate !== 'string') continue;
        const name = candidate.trim().replace(/\s+/g, ' ').slice(0, 200);
        const masked = !name || /[*•●·…?]/.test(name) || /\.{2,}/.test(name) ||
          /(?:^|\s)x{2,}(?:$|\s)/i.test(name);
        if (name && /[A-Za-zÀ-ÿ*•●·…?]/.test(name) && (allowMasked || !masked)) return name;
      }
      for (const key of nestedKeys) {
        if (value[key] && typeof value[key] === 'object')
          queue.push({ value: value[key], depth: current.depth + 1 });
      }
    }
  } catch {}
  return null;
}

export function parseDigiflazzInquiry(httpStatus: number, raw: string) {
  let json: any = null;
  try { json = JSON.parse(raw); } catch {}
  const data = json?.data || null;
  const status = classify(data, httpStatus);
  const detail = Array.isArray(data?.desc?.detail) ? data.desc.detail : [];
  const detailTotal = detail.reduce((sum: number, item: any) => sum + (Number(item?.nilai_tagihan) || 0), 0);
  const periodFromDetails = detail.map((item: any) => item?.periode ?? item?.period)
    .filter((value: unknown) => value !== null && value !== undefined && String(value).trim() !== '')
    .map((value: unknown) => String(value).trim()).join(', ');
  const billPeriod = String(data?.bill_period ?? data?.period ?? data?.periode ??
    data?.desc?.bill_period ?? data?.desc?.period ?? data?.desc?.periode ?? periodFromDetails ?? '').slice(0, 120) || null;
  const tariff = String(data?.tariff ?? data?.tarif ?? data?.daya ?? data?.power ??
    data?.desc?.tariff ?? data?.desc?.tarif ?? data?.desc?.daya ?? data?.desc?.power ?? '').slice(0, 80) || null;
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
    // Inquiry responses may intentionally mask subscriber names (e.g. BUDI***).
    // Preserve the provider value for display; payment reconciliation separately
    // accepts only an unmasked full name before replacing the stored inquiry name.
    customerName: extractDigiflazzPostpaidCustomerName(raw, true),
    billAmount: validAmounts ? billAmount : null,
    adminFee: validAmounts ? adminFee : null,
    totalAmount: validAmounts ? totalAmount : null,
    providerCost: validAmounts ? providerCost : null,
    billPeriod,
    tariff,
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
  command: 'inq-pasca' | 'pay-pasca' | 'status-pasca',
  env: Env
) {
  return post({
    commands: command,
    username: credentials.username,
    buyer_sku_code: sku,
    customer_no: customerNo,
    ref_id: refId,
    sign: signature(credentials, refId)
  }, env);
}

export async function reserveDigiflazzStatusCheck(db: D1Database, refId: string): Promise<boolean> {
  const now = new Date().toISOString();
  const requestRef = 'status-check:' + refId;
  // Atomic reservation: simultaneous admin clicks cannot both pass the 60-second gate.
  // julianday() avoids lexical differences between ISO timestamps and SQLite datetime().
  const result = await db.prepare(`
    INSERT INTO provider_request_logs(id,provider,mode,request_ref,http_status,response_body,duration_ms,created_at)
    SELECT ?, 'digiflazz-api', 'production', ?, 0, 'STATUS_CHECK_STARTED', 0, ?
    WHERE NOT EXISTS (
      SELECT 1 FROM provider_request_logs
      WHERE provider='digiflazz-api' AND mode='production' AND request_ref=?
        AND julianday(created_at) > julianday(?) - (1.0 / 1440.0)
    )
  `).bind(crypto.randomUUID(), requestRef, now, requestRef, now).run();
  return Number(result.meta?.changes || 0) === 1;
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


export async function requestDigiflazzPriceList(credentials: DigiflazzCredentials, command: 'prepaid' | 'pasca', env: Env): Promise<any[]> {
  const response = await post({
    cmd: command,
    username: credentials.username,
    sign: md5(credentials.username + credentials.apiKey + 'pricelist')
  }, env, 'price_list');

  // Digiflazz may return HTTP 200 with a provider-level error object instead
  // of the expected { data: [...] } catalog. Preserve that message and RC so
  // the admin panel can distinguish rate limits, credential errors and schema issues.
  let provider: any = null;
  try { provider = JSON.parse(response.raw); } catch {}

  if (response.httpStatus < 200 || response.httpStatus >= 300 || !Array.isArray(response.data)) {
    const providerMessage = String(
      provider?.message ||
      provider?.data?.message ||
      provider?.error ||
      'Respons daftar harga Digiflazz tidak berisi array data.'
    ).slice(0, 300);
    const rc = provider?.rc != null ? ' (RC ' + String(provider.rc).slice(0, 20) + ')' : '';
    const status = provider?.status ? ' [status: ' + String(provider.status).slice(0, 40) + ']' : '';
    throw new Error('Gagal mengambil katalog ' + command + ' (HTTP ' + response.httpStatus + ')' + rc + status + ': ' + providerMessage);
  }
  return response.data;
}

export function parseDigiflazzBalance(httpStatus: number, raw: string) {
  let json: any = null;
  try {
    json = JSON.parse(raw);
    // Some relay/proxy deployments serialize the provider JSON one extra time.
    if (typeof json === 'string') json = JSON.parse(json);
  } catch {}

  const candidates = [
    json?.data,
    json?.result?.data,
    json?.result,
    json?.response?.data,
    json?.response,
    json
  ].filter(value => value && typeof value === 'object' && !Array.isArray(value));

  let deposit: unknown;
  let message = '';
  for (const candidate of candidates) {
    if (deposit === undefined && candidate.deposit !== undefined && candidate.deposit !== null) {
      deposit = candidate.deposit;
    }
    if (!message) message = String(candidate.message || candidate.error || '').trim();
  }

  let balance: number | null = null;
  if (typeof deposit === 'number') {
    balance = Number.isFinite(deposit) && deposit >= 0 ? deposit : null;
  } else if (typeof deposit === 'string') {
    const value = deposit.trim();
    if (value) {
      const direct = Number(value);
      if (Number.isFinite(direct) && direct >= 0) {
        balance = direct;
      } else {
        // Accept a human-formatted Rupiah amount (e.g. "Rp 1.250.000"),
        // but never guess when the text contains no digits.
        const rupiah = value.replace(/^rp\.?\s*/i, '').replace(/\s/g, '');
        if (/^[0-9][0-9.,]*$/.test(rupiah)) {
          const digitsOnly = rupiah.replace(/[.,]/g, '');
          const parsed = Number(digitsOnly);
          if (Number.isFinite(parsed) && parsed >= 0) balance = parsed;
        }
      }
    }
  }

  const ok = httpStatus >= 200 && httpStatus < 300 && balance !== null;
  return {
    balance: ok ? balance : null,
    message: message.slice(0, 1000) || (
      httpStatus < 200 || httpStatus >= 300
        ? 'Relay/Digiflazz mengembalikan HTTP ' + httpStatus
        : deposit === undefined
          ? 'Respons Digiflazz diterima, tetapi field data.deposit tidak ditemukan.'
          : balance === null
            ? 'Nilai deposit dari Digiflazz bukan angka saldo yang valid.'
            : 'Cek saldo Digiflazz berhasil.'
    )
  };
}

export async function requestDigiflazzBalance(credentials: DigiflazzCredentials, env: Env) {
  const response = await post({
    cmd: 'deposit',
    username: credentials.username,
    sign: md5(credentials.username + credentials.apiKey + 'depo')
  }, env, 'balance');
  const parsed = parseDigiflazzBalance(response.httpStatus, response.raw);
  return {
    httpStatus: response.httpStatus,
    raw: response.raw,
    balance: parsed.balance,
    message: parsed.message
  };
}

export function parseDigiflazzDepositTicket(httpStatus: number, raw: string) {
  let json: any = null;
  try { json = JSON.parse(raw); } catch {}
  const data = json?.data && typeof json.data === 'object' && !Array.isArray(json.data) ? json.data : null;
  const rc = String(data?.rc ?? json?.rc ?? '').trim();
  const message = String(data?.message || json?.message || json?.error || '').slice(0, 500);
  return {
    ok: httpStatus >= 200 && httpStatus < 300 && !!data && rc === '00',
    data,
    rc: rc || null,
    message: message || (httpStatus < 200 || httpStatus >= 300 ? 'Digiflazz mengembalikan HTTP ' + httpStatus : 'Digiflazz belum mengonfirmasi tiket deposit.')
  };
}

export async function requestDigiflazzDepositTicket(
  credentials: DigiflazzCredentials,
  amount: number,
  bank: string,
  ownerName: string,
  env: Env
) {
  const response = await post({
    username: credentials.username,
    amount,
    Bank: bank,
    owner_name: ownerName,
    sign: md5(credentials.username + credentials.apiKey + 'deposit')
  }, env, 'deposit');
  const parsed = parseDigiflazzDepositTicket(response.httpStatus, response.raw);
  return { httpStatus: response.httpStatus, raw: response.raw, ...parsed };
}

export async function requestDigiflazzPostpaidStatus(credentials: DigiflazzCredentials, sku: string, destination: string, refId: string, env: Env) {
  return requestDigiflazzPostpaid(credentials, sku, destination, refId, 'status-pasca', env);
}
