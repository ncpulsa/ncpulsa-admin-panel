import { Hono } from 'hono';
import type { Env } from './types';
import { auth, audit, decryptSecret, encryptSecret } from './security';

const adminRoutes = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
adminRoutes.use('*', auth);
const isSuperAdmin = (c: any) => c.get('admin')?.role === 'Super Admin';
const FONNTE_URL = 'https://api.fonnte.com/send';

type Provider = { id:string; provider_name:string; provider_type:string; api_url:string; method:string; token_encrypted:string; enabled:number; priority:number };
function normalizePhone(value: unknown): string {
  const digits = String(value || '').replace(/\\D/g, '');
  const normalized = digits.startsWith('0') ? '62' + digits.slice(1) : digits;
  if (!/^628[1-9]\\d{7,10}$/.test(normalized)) throw new Error('Nomor WhatsApp Indonesia tidak valid.');
  return normalized;
}
async function providers(env: Env): Promise<Provider[]> {
  const rows = await env.DB.prepare('SELECT id,provider_name,provider_type,api_url,method,token_encrypted,enabled,priority FROM whatsapp_otp_providers WHERE enabled=1 ORDER BY priority ASC,created_at ASC').all<Provider>();
  return rows.results || [];
}
export async function sendWhatsAppOtp(env: Env, phone: string, otp: string, purpose = 'verifikasi akun'): Promise<void> {
  if (!/^\\d{6}$/.test(otp)) throw new Error('OTP tidak valid.');
  const target = normalizePhone(phone);
  const list = await providers(env);
  if (!list.length) throw new Error('WHATSAPP_OTP_NOT_CONFIGURED');
  let lastError = 'Tidak ada provider OTP yang berhasil.';
  for (const provider of list) {
    try {
      // Fonnte endpoint is fixed to prevent server-side request forgery.
      if (provider.provider_type !== 'fonnte' || provider.api_url !== FONNTE_URL || provider.method !== 'POST') continue;
      const token = await decryptSecret(provider.token_encrypted, env.SESSION_SECRET);
      const response = await fetch(FONNTE_URL, {
        method: 'POST',
        headers: { Authorization: token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, message: 'Kode OTP NcPulsa Anda: ' + otp + '. Berlaku 10 menit. Gunakan hanya untuk ' + purpose + '. Jangan berikan kode ini kepada siapa pun.' }),
        redirect: 'manual',
        signal: AbortSignal.timeout(12000)
      });
      const data = await response.json().catch(() => ({})) as Record<string, any>;
      if (!response.ok || data.status === false) throw new Error('FONNTE_HTTP_' + response.status);
      return;
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'provider_error';
      // Fallback only after a provider failure; OTP remains identical.
    }
  }
  console.error('WHATSAPP_OTP_DELIVERY_FAILED', lastError);
  throw new Error('WHATSAPP_OTP_DELIVERY_FAILED');
}

adminRoutes.get('/providers', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const rows = await c.env.DB.prepare('SELECT id,provider_name,provider_type,api_url,method,enabled,priority,1 AS token_saved FROM whatsapp_otp_providers ORDER BY priority ASC,created_at ASC').all();
  return c.json({ items: rows.results || [] });
});
adminRoutes.post('/providers', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const name = String(body.provider_name || 'Fonnte').trim().slice(0,60);
  const token = String(body.token || '');
  if (!token || token.length < 10 || token.length > 512) return c.json({ error: 'Token Fonnte wajib diisi.' }, 400);
  const id = crypto.randomUUID(), now = new Date().toISOString();
  const encrypted = await encryptSecret(token, c.env.SESSION_SECRET);
  await c.env.DB.prepare('INSERT INTO whatsapp_otp_providers(id,provider_name,provider_type,api_url,method,token_encrypted,enabled,priority,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(id,name,'fonnte',FONNTE_URL,'POST',encrypted,body.enabled === false ? 0 : 1,Math.max(1,Math.min(999,Number(body.priority)||100)),now,now).run();
  await audit(c,'whatsapp.otp_provider_added','whatsapp_otp_provider',id,{provider:'fonnte',name});
  return c.json({ ok:true,id,message:'Provider Fonnte berhasil ditambahkan. Token tersimpan terenkripsi.' },201);
});
adminRoutes.patch('/providers/:id', async c => {
  if (!isSuperAdmin(c)) return c.json({ error: 'Hanya Super Admin.' }, 403);
  const id = c.req.param('id'), body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const current = await c.env.DB.prepare('SELECT id,token_encrypted FROM whatsapp_otp_providers WHERE id=?').bind(id).first<any>();
  if (!current) return c.json({ error:'Provider tidak ditemukan.' },404);
  const token = String(body.token || '');
  const encrypted = token ? await encryptSecret(token,c.env.SESSION_SECRET) : current.token_encrypted;
  if (token && (token.length < 10 || token.length > 512)) return c.json({error:'Token tidak valid.'},400);
  await c.env.DB.prepare('UPDATE whatsapp_otp_providers SET provider_name=?,token_encrypted=?,enabled=?,priority=?,updated_at=? WHERE id=?')
    .bind(String(body.provider_name || 'Fonnte').trim().slice(0,60),encrypted,body.enabled === false ? 0 : 1,Math.max(1,Math.min(999,Number(body.priority)||100)),new Date().toISOString(),id).run();
  await audit(c,'whatsapp.otp_provider_updated','whatsapp_otp_provider',id,{tokenUpdated:Boolean(token)});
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
  const otp='123456';
  try {
    const list=await providers(c.env);
    if (!list.length) return c.json({error:'Tambahkan dan aktifkan provider terlebih dahulu.'},400);
    const provider=list.find(p=>p.provider_type==='fonnte');
    if(!provider)return c.json({error:'Provider Fonnte aktif tidak ditemukan.'},400);
    const token=await decryptSecret(provider.token_encrypted,c.env.SESSION_SECRET);
    const response=await fetch(FONNTE_URL,{method:'POST',headers:{Authorization:token,'Content-Type':'application/json'},body:JSON.stringify({target,message:'Tes WhatsApp NcPulsa berhasil. Ini bukan kode OTP untuk transaksi.'}),redirect:'manual',signal:AbortSignal.timeout(12000)});
    const data=await response.json().catch(()=>({})) as Record<string,any>;
    if(!response.ok||data.status===false)return c.json({error:'Fonnte menolak pengiriman tes. Periksa token dan perangkat.'},502);
    await audit(c,'whatsapp.otp_provider_test','whatsapp_otp_provider',provider.id,{phone_last4:target.slice(-4)});
    return c.json({ok:true,message:'Permintaan tes berhasil diteruskan ke Fonnte.'});
  } catch(error) {
    console.error('WHATSAPP_OTP_TEST_FAILED',error instanceof Error?error.message:'unknown');
    return c.json({error:'Tes pengiriman gagal. Periksa token dan koneksi provider.'},502);
  }
});
export default adminRoutes;
