import { Hono } from 'hono';
import type { Env } from './types';
import { auth, audit, decryptSecret, encryptSecret } from './security';

const adminRoutes = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
adminRoutes.use('*', auth);
const isSuperAdmin = (c: any) => c.get('admin')?.role === 'Super Admin';
const FONNTE_URL = 'https://api.fonnte.com/send';

// Generic providers are fail-closed: hostname must be explicitly allowlisted
// by the deployment operator. DNS resolution is managed by Workers; DNS rebinding
// still requires infrastructure-level egress controls and is not claimed as solved.
export function isSafeProviderUrl(value: string, allowedHosts: string): boolean {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
    if (u.hash || u.href.length > 2048) return false;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    if (!host || host.includes(':')) return false;
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
        host.endsWith('.internal') || host.endsWith('.lan') || host.endsWith('.home') ||
        host === 'metadata' || host === 'metadata.google.internal' || host === 'instance-data.ec2.internal') return false;
    if (/^(?:0x[0-9a-f]+|[0-9]+)$/i.test(host) || /^\d+(?:\.\d+){1,3}$/.test(host)) return false;
    if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host)) return false;
    const allowed = allowedHosts.split(',').map(x => x.trim().toLowerCase().replace(/\.$/, '')).filter(Boolean);
    return allowed.includes(host);
  } catch { return false; }
}
export type ProviderResponseDisposition = 'accepted' | 'definite_rejection' | 'ambiguous';
export function classifyProviderResponse(status: number, body: unknown): ProviderResponseDisposition {
  if (status >= 200 && status < 300) {
    const data = body && typeof body === 'object' ? body as Record<string, unknown> : {};
    // A negative 2xx may represent an accepted/queued request with an application warning.
    if (data.status === false || data.success === false) return 'ambiguous';
    return 'accepted';
  }
  // Only these explicit client rejection responses are treated as not accepted.
  if ([400, 401, 403, 404, 413, 415, 422, 429].includes(status)) return 'definite_rejection';
  // Redirects, timeouts, conflicts, rate-limit intermediaries and server errors are ambiguous.
  return 'ambiguous';
}

export function isSafeProviderQueryTemplate(template: string): boolean {
  // API credentials must never appear in URLs, where intermediaries may log them.
  return !/\{\{\s*token\s*\}\}/i.test(template);
}

export function renderProviderQueryTemplate(template: string, values: { phone: string; otp: string; message: string; token: string }): string {
  return template
    .replaceAll('{{phone}}', encodeURIComponent(values.phone))
    .replaceAll('{{otp}}', encodeURIComponent(values.otp))
    .replaceAll('{{message}}', encodeURIComponent(values.message))
    .replaceAll('{{token}}', encodeURIComponent(values.token));
}

export function validHeaderName(value: string): boolean {
  return /^[A-Za-z0-9-]{1,64}$/.test(value) &&
    !/^(host|content-length|connection|transfer-encoding|proxy-authorization|proxy-connection|te|trailer|upgrade|cookie|set-cookie)$/i.test(value);
}
export function validHeaderValue(value: string): boolean {
  return value.length <= 2048 && !/[\r\n\0]/.test(value);
}
export function normalizeCustomHeaders(value: unknown): Record<string, string> | null {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) return null;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 20) return null;
  const result: Record<string, string> = {};
  for (const [name, raw] of entries) {
    // Credentials must use the encrypted provider token field, never a plaintext custom header.
    if (!validHeaderName(name) || /authorization|api[-_]?key|token|secret|credential|cookie/i.test(name)) return null;
    const headerValue = String(raw);
    if (!validHeaderValue(headerValue)) return null;
    result[name] = headerValue;
  }
  return result;
}

type Provider = { id:string; provider_name:string; provider_type:string; api_url:string; method:string; token_encrypted:string; enabled:number; priority:number; config_json?:string };
function normalizePhone(value: unknown): string {
  const digits = String(value || '').replace(/\D/g, '');
  const normalized = digits.startsWith('0') ? '62' + digits.slice(1) : digits;
  if (!/^628[1-9]\d{7,10}$/.test(normalized)) throw new Error('Nomor WhatsApp Indonesia tidak valid.');
  return normalized;
}
async function providers(env: Env): Promise<Provider[]> {
  const rows = await env.DB.prepare('SELECT id,provider_name,provider_type,api_url,method,token_encrypted,enabled,priority,config_json FROM whatsapp_otp_providers WHERE enabled=1 ORDER BY priority ASC,created_at ASC').all<Provider>();
  return rows.results || [];
}
export async function runProviderSequence<T>(
  items: T[],
  attempt: (item: T) => Promise<ProviderResponseDisposition>
): Promise<void> {
  let lastError = 'Tidak ada provider OTP yang berhasil.';
  for (const item of items) {
    try {
      const disposition = await attempt(item);
      if (disposition === 'accepted') return;
      if (disposition === 'ambiguous') throw new Error('WHATSAPP_OTP_DELIVERY_UNCERTAIN');
      lastError = 'PROVIDER_REJECTED';
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'provider_error';
      if (lastError === 'WHATSAPP_OTP_DELIVERY_UNCERTAIN') throw error;
      // Configuration/decryption errors are definite local failures; try the next provider.
    }
  }
  console.error('WHATSAPP_OTP_DELIVERY_FAILED', lastError);
  throw new Error('WHATSAPP_OTP_DELIVERY_FAILED');
}

export async function sendWhatsAppOtp(env: Env, phone: string, otp: string, purpose = 'verifikasi akun'): Promise<void> {
  if (!/^\d{6}$/.test(otp)) throw new Error('OTP tidak valid.');
  const target = normalizePhone(phone);
  const list = await providers(env);
  if (!list.length) throw new Error('WHATSAPP_OTP_NOT_CONFIGURED');
  await runProviderSequence(list, async provider => {
      const text = 'Kode OTP NcPulsa Anda: ' + otp + '. Berlaku 10 menit. Gunakan hanya untuk ' + purpose + '. Jangan berikan kode ini kepada siapa pun.';
      const token = await decryptSecret(provider.token_encrypted, env.SESSION_SECRET);
      let endpoint = FONNTE_URL, method = 'POST', headers: Record<string,string> = {}, body: BodyInit | undefined;
      if (provider.provider_type === 'fonnte') {
        if (provider.api_url !== FONNTE_URL || provider.method !== 'POST') throw new Error('FONNTE_CONFIG_INVALID');
        headers = { Authorization: token, 'Content-Type': 'application/json' };
        body = JSON.stringify({ target, message: text });
      } else if (provider.provider_type === 'generic_http') {
        const config = JSON.parse(provider.config_json || '{}') as Record<string, any>;
        endpoint = String(provider.api_url || '');
        method = String(provider.method || 'POST').toUpperCase();
        if (!isSafeProviderUrl(endpoint, env.WHATSAPP_OTP_ALLOWED_HOSTS || '') || !['GET','POST'].includes(method)) throw new Error('GENERIC_PROVIDER_URL_INVALID');
        const safeHeaders = normalizeCustomHeaders(config.headers) || {};
        for (const [key,value] of Object.entries(safeHeaders)) {
          if (!validHeaderName(key)) continue;
          const renderedHeader = String(value).replaceAll('{{token}}',token).replaceAll('{{phone}}',target).replaceAll('{{otp}}',otp).replaceAll('{{message}}',text);
          if (!validHeaderValue(renderedHeader)) throw new Error('GENERIC_PROVIDER_HEADER_INVALID');
          if (!/authorization|api[-_]?key|token|secret|credential|cookie/i.test(key)) headers[key] = renderedHeader;
        }
        if (config.auth_header) {
          const authName = String(config.auth_header);
          const authValue = String(config.auth_prefix || '') + token;
          if (!validHeaderName(authName) || !validHeaderValue(authValue)) throw new Error('GENERIC_PROVIDER_HEADER_INVALID');
          headers[authName] = authValue;
        }
        if (method === 'GET') {
          const queryTemplate = String(config.query_template || 'phone={{phone}}&message={{message}}');
          if (!isSafeProviderQueryTemplate(queryTemplate)) throw new Error('GENERIC_PROVIDER_GET_TOKEN_IN_QUERY_FORBIDDEN');
          const query = renderProviderQueryTemplate(
            queryTemplate,
            { phone: target, otp, message: text, token }
          );
          const suffix = query.replace(/^\?/,'');
          if (suffix) endpoint += (endpoint.includes('?') ? '&' : '?') + suffix;
        } else {
          const template = String(config.body_template || '{"phone":"{{phone}}","message":"{{message}}"}');
          const rendered = template.replaceAll('{{phone}}',JSON.stringify(target).slice(1,-1)).replaceAll('{{otp}}',JSON.stringify(otp).slice(1,-1)).replaceAll('{{message}}',JSON.stringify(text).slice(1,-1)).replaceAll('{{token}}',JSON.stringify(token).slice(1,-1));
          body = rendered;
          const contentType = String(config.content_type || 'application/json');
          if (!validHeaderValue(contentType) || !contentType.trim()) throw new Error('GENERIC_PROVIDER_HEADER_INVALID');
          headers['Content-Type'] = contentType;
        }
      } else return 'definite_rejection';
      let response: Response;
      try {
        response = await fetch(endpoint, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(12000) });
      } catch (error) {
        // Network errors/timeouts are ambiguous: the provider may already have accepted the message.
        // Stop here to avoid sending the same OTP through another provider.
        console.error('WHATSAPP_OTP_DELIVERY_UNCERTAIN', provider.provider_name, error instanceof Error ? error.message : 'network_error');
        throw new Error('WHATSAPP_OTP_DELIVERY_UNCERTAIN');
      }
      const data = await response.json().catch(() => ({})) as Record<string, any>;
      const disposition = classifyProviderResponse(response.status, data);
      if (disposition === 'definite_rejection') {
        return 'definite_rejection';
      }
      if (disposition === 'ambiguous') {
        console.error('WHATSAPP_OTP_DELIVERY_UNCERTAIN', provider.provider_name, 'HTTP_' + response.status);
        throw new Error('WHATSAPP_OTP_DELIVERY_UNCERTAIN');
      }
      return 'accepted';

  });
}

adminRoutes.get('/providers', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const rows = await c.env.DB.prepare('SELECT id,provider_name,provider_type,api_url,method,enabled,priority,config_json,1 AS token_saved FROM whatsapp_otp_providers ORDER BY priority ASC,created_at ASC').all<Record<string, any>>();
  const items = (rows.results || []).map(row => {
    let config: Record<string, any> = {};
    try { config = JSON.parse(String(row.config_json || '{}')); } catch { config = {}; }
    const { config_json: _privateConfig, ...safeRow } = row;
    return { ...safeRow, config: {
      auth_header: String(config.auth_header || 'Authorization'),
      auth_prefix: String(config.auth_prefix || ''),
      content_type: String(config.content_type || 'application/json'),
      headers: normalizeCustomHeaders(config.headers) || {},
      body_template: String(config.body_template || '{\"phone\":\"{{phone}}\",\"message\":\"{{message}}\"}'),
      query_template: String(config.query_template || 'phone={{phone}}&message={{message}}')
    }};
  });
  return c.json({ items });
});
adminRoutes.post('/providers', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const type = String(body.provider_type || 'fonnte');
  const name = String(body.provider_name || (type === 'fonnte' ? 'Fonnte' : 'Provider WhatsApp')).trim().slice(0,60);
  const token = String(body.token || '');
  const method = String(body.method || 'POST').toUpperCase();
  const endpoint = String(body.api_url || (type === 'fonnte' ? FONNTE_URL : '')).trim();
  if (!token || token.length > 2048) return c.json({ error: 'Token atau API key provider wajib diisi.' }, 400);
  if (type !== 'fonnte' && type !== 'generic_http') return c.json({error:'Jenis provider tidak didukung.'},400);
  if (type === 'fonnte' && (endpoint !== FONNTE_URL || method !== 'POST')) return c.json({error:'Konfigurasi Fonnte harus menggunakan endpoint resmi dan POST.'},400);
  if (type === 'generic_http') {
    try { if(!isSafeProviderUrl(endpoint,c.env.WHATSAPP_OTP_ALLOWED_HOSTS || '')||!['GET','POST'].includes(method)) throw new Error(); }
    catch { return c.json({error:'URL wajib HTTPS publik yang valid dan metode GET atau POST.'},400); }
  }
  const customHeaders = normalizeCustomHeaders(body.headers);
  if (type === 'generic_http' && !customHeaders) return c.json({error:'Header tambahan tidak valid. Simpan token hanya pada kolom Token / API key.'},400);
  const id=crypto.randomUUID(),now=new Date().toISOString(),encrypted=await encryptSecret(token,c.env.SESSION_SECRET);
  const config = type === 'generic_http' ? {
    auth_header:String(body.auth_header||'Authorization').slice(0,64),
    auth_prefix:String(body.auth_prefix||'').slice(0,80),
    content_type:String(body.content_type||'application/json').slice(0,100),
    headers:customHeaders || {},
    body_template:String(body.body_template||'{"phone":"{{phone}}","message":"{{message}}"}').slice(0,4000),
    query_template:String(body.query_template||'phone={{phone}}&message={{message}}').slice(0,2000)
  } : {};
  if (type === 'generic_http' && method === 'GET' && !isSafeProviderQueryTemplate(String(config.query_template || ''))) {
    return c.json({error:'Metode GET tidak boleh menempatkan token/API key pada URL. Gunakan header autentikasi.'},400);
  }
  await c.env.DB.prepare('INSERT INTO whatsapp_otp_providers(id,provider_name,provider_type,api_url,method,token_encrypted,enabled,priority,created_at,updated_at,config_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id,name,type,endpoint,method,encrypted,body.enabled===false?0:1,Math.max(1,Math.min(999,Number(body.priority)||100)),now,now,JSON.stringify(config)).run();
  await audit(c,'whatsapp.otp_provider_added','whatsapp_otp_provider',id,{provider:type,name});
  return c.json({ok:true,id,message:'Provider berhasil ditambahkan. Kredensial tersimpan terenkripsi.'},201);
});
adminRoutes.patch('/providers/:id', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const id = c.req.param('id'), body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const current = await c.env.DB.prepare('SELECT id,provider_name,provider_type,api_url,method,token_encrypted,enabled,priority,config_json FROM whatsapp_otp_providers WHERE id=?').bind(id).first<Provider>();
  if (!current) return c.json({ error:'Provider tidak ditemukan.' },404);
  const token = String(body.token || '');
  if (token && (token.length < 10 || token.length > 2048)) return c.json({error:'Token tidak valid.'},400);
  const endpoint = body.api_url === undefined ? current.api_url : String(body.api_url).trim();
  const method = body.method === undefined ? current.method : String(body.method).toUpperCase();
  if (current.provider_type === 'fonnte' && (endpoint !== FONNTE_URL || method !== 'POST')) return c.json({error:'Konfigurasi Fonnte harus menggunakan endpoint resmi dan POST.'},400);
  if (current.provider_type === 'generic_http') {
    try {
      if (!isSafeProviderUrl(endpoint,c.env.WHATSAPP_OTP_ALLOWED_HOSTS || '') || !['GET','POST'].includes(method)) throw new Error();
    } catch { return c.json({error:'URL wajib HTTPS publik yang valid dan metode GET atau POST.'},400); }
  }
  let config: Record<string, any> = {};
  try { config = JSON.parse(current.config_json || '{}'); } catch { config = {}; }
  if (current.provider_type === 'generic_http' && body.headers !== undefined) {
    const customHeaders = normalizeCustomHeaders(body.headers);
    if (!customHeaders) return c.json({error:'Header tambahan tidak valid. Simpan token hanya pada kolom Token / API key.'},400);
    config.headers = customHeaders;
  }
  if (current.provider_type === 'generic_http') {
    if (body.auth_header !== undefined) config.auth_header = String(body.auth_header).slice(0,64);
    if (body.auth_prefix !== undefined) config.auth_prefix = String(body.auth_prefix).slice(0,80);
    if (body.content_type !== undefined) config.content_type = String(body.content_type).slice(0,100);
    if (body.body_template !== undefined) config.body_template = String(body.body_template).slice(0,4000);
    if (body.query_template !== undefined) config.query_template = String(body.query_template).slice(0,2000);
  }
  if (current.provider_type === 'generic_http' && method === 'GET' && !isSafeProviderQueryTemplate(String(config.query_template || ''))) {
    return c.json({error:'Metode GET tidak boleh menempatkan token/API key pada URL. Gunakan header autentikasi.'},400);
  }
  const encrypted = token ? await encryptSecret(token,c.env.SESSION_SECRET) : current.token_encrypted;
  const name = body.provider_name === undefined ? current.provider_name : String(body.provider_name).trim().slice(0,60);
  const enabled = body.enabled === undefined ? current.enabled : body.enabled === false ? 0 : 1;
  const priority = body.priority === undefined ? current.priority : Math.max(1,Math.min(999,Number(body.priority)||100));
  await c.env.DB.prepare('UPDATE whatsapp_otp_providers SET provider_name=?,api_url=?,method=?,token_encrypted=?,enabled=?,priority=?,config_json=?,updated_at=? WHERE id=?')
    .bind(name,endpoint,method,encrypted,enabled,priority,JSON.stringify(config),new Date().toISOString(),id).run();
  await audit(c,'whatsapp.otp_provider_updated','whatsapp_otp_provider',id,{tokenUpdated:Boolean(token),configurationUpdated:body.api_url!==undefined||body.method!==undefined||body.body_template!==undefined||body.query_template!==undefined});
  return c.json({ok:true,message:'Pengaturan provider diperbarui.'});
});
adminRoutes.delete('/providers/:id', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const id=c.req.param('id');
  await c.env.DB.prepare('DELETE FROM whatsapp_otp_providers WHERE id=?').bind(id).run();
  await audit(c,'whatsapp.otp_provider_deleted','whatsapp_otp_provider',id);
  return c.json({ok:true,message:'Provider dihapus.'});
});
adminRoutes.post('/test', async c => {
  if (!isSuperAdmin(c)) return c.json({error:'Hanya Super Admin.'},403);
  const body=await c.req.json().catch(()=>({})) as Record<string,unknown>;
  let target:string;
  try { target=normalizePhone(body.phone); } catch { return c.json({error:'Nomor tujuan tidak valid.'},400); }
  try {
    // This test code is not stored or accepted by any account OTP verifier.
    await sendWhatsAppOtp(c.env,target,'123456','tes koneksi provider (kode tes, bukan OTP akun)');
    const list=await providers(c.env);
    await audit(c,'whatsapp.otp_provider_test','whatsapp_otp_provider','multi-provider',{phone_last4:target.slice(-4),provider_count:list.length});
    return c.json({ok:true,message:'Tes berhasil dikirim melalui provider aktif sesuai urutan prioritas.'});
  } catch(error) {
    console.error('WHATSAPP_OTP_TEST_FAILED',error instanceof Error?error.message:'unknown');
    return c.json({error:'Tes pengiriman gagal. Periksa konfigurasi provider aktif.'},502);
  }
});

async function getActiveFonnteToken(env: Env): Promise<string> {
  const provider = await env.DB.prepare(
    "SELECT token_encrypted FROM whatsapp_otp_providers WHERE provider_type='fonnte' AND enabled=1 ORDER BY priority ASC,created_at ASC LIMIT 1"
  ).first<{token_encrypted:string}>();
  if (!provider?.token_encrypted) throw new Error('FONNTE_NOT_CONFIGURED');
  return decryptSecret(provider.token_encrypted, env.SESSION_SECRET);
}

adminRoutes.get('/device', async c => {
  if (!isSuperAdmin(c)) return c.json({error:'Hanya Super Admin.'},403);
  try {
    const token = await getActiveFonnteToken(c.env);
    const response = await fetch('https://api.fonnte.com/device', {
      method:'POST',
      headers:{Authorization:token},
      signal:AbortSignal.timeout(12000)
    });
    const data = await response.json().catch(()=>({})) as Record<string,any>;
    if (!response.ok || data.status !== true) {
      return c.json({error:'Status perangkat Fonnte belum dapat dibaca. Periksa token provider aktif.'},502);
    }
    c.header('Cache-Control','no-store, max-age=0');
    return c.json({
      connected:String(data.device_status||'').toLowerCase()==='connect',
      device:String(data.device||''),
      name:String(data.name||''),
      package:String(data.package||''),
      expired:String(data.expired||''),
      quota:String(data.quota||'')
    });
  } catch (error) {
    const message=error instanceof Error?error.message:'unknown';
    return c.json({error:message==='FONNTE_NOT_CONFIGURED'?'Provider Fonnte aktif belum dikonfigurasi.':'Gagal memeriksa perangkat Fonnte.'},message==='FONNTE_NOT_CONFIGURED'?400:502);
  }
});

adminRoutes.post('/qr', async c => {
  if (!isSuperAdmin(c)) return c.json({error:'Hanya Super Admin.'},403);
  try {
    const token = await getActiveFonnteToken(c.env);
    const form = new FormData();
    form.set('type','qr');
    const response = await fetch('https://api.fonnte.com/qr', {
      method:'POST',
      headers:{Authorization:token},
      body:form,
      redirect:'manual',
      signal:AbortSignal.timeout(15000)
    });
    const data = await response.json().catch(()=>({})) as Record<string,any>;
    c.header('Cache-Control','no-store, no-cache, max-age=0');
    if (!response.ok) return c.json({error:'Fonnte gagal membuat QR. Coba beberapa saat lagi.'},502);
    if (data.status===true && typeof data.url==='string' && data.url.length>100 && data.url.length<500000) {
      const base64=data.url.replace(/^data:image\\/png;base64,/i,'');
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return c.json({error:'Format QR dari Fonnte tidak valid.'},502);
      await audit(c,'whatsapp.otp_qr_requested','whatsapp_otp_provider','fonnte');
      return c.json({ok:true,connected:false,qr:'data:image/png;base64,'+base64});
    }
    if (String(data.reason||'').toLowerCase().includes('already connect')) {
      return c.json({ok:true,connected:true,qr:null,message:'Perangkat Fonnte sudah terhubung.'});
    }
    const reason=String(data.reason||'').toLowerCase();
    if (reason==='token invalid') return c.json({error:'Token Fonnte tidak valid. Periksa provider aktif.'},502);
    return c.json({error:'Fonnte belum dapat menyediakan QR. '+(reason==='device already connect'?'Perangkat sudah terhubung.':'Periksa status perangkat dan coba lagi.')},502);
  } catch (error) {
    const message=error instanceof Error?error.message:'unknown';
    return c.json({error:message==='FONNTE_NOT_CONFIGURED'?'Provider Fonnte aktif belum dikonfigurasi.':'Tidak dapat menghubungi layanan QR Fonnte.'},message==='FONNTE_NOT_CONFIGURED'?400:502);
  }
});

export default adminRoutes;
