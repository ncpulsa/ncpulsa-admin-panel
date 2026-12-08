import { Hono } from 'hono';
import type { Env } from './types';
import { hashPassword, verifyPassword, createSession, readSession, refreshSession, decryptSecret, hashIdentityNIK } from './security';
import { getDigiflazzCredentials, requestDigiflazzPrepaid, logDigiflazzRequest, requestDigiflazzPostpaid, parseDigiflazzInquiry, parseDigiflazzPayment, requestDigiflazzPostpaidStatus, requestDigiflazzPlnInquiry } from './digiflazz-service';
import { jakartaDayExpiry, settleTransaction } from './transaction-settlement';
import { notifyMember } from './firebase-push';
import { createMemberFirebaseCustomToken } from './firebase-push';
import { markDigiflazzProductFailure } from './product-health';
import { generateGeminiContent } from './gemini-support';

async function productionGate(db: D1Database): Promise<boolean> {
  try {
    const row = await db.prepare("SELECT production_enabled FROM provider_runtime_settings WHERE provider='digiflazz'").first<any>();
    return Number(row?.production_enabled || 0) === 1;
  } catch {
    // Fail closed if the runtime setting has not been migrated or cannot be read.
    return false;
  }
}

const routes = new Hono<{ Bindings: Env }>();
async function maybeGeminiSupportReply(env:Env,ticketId:string):Promise<void>{
 try{
  const ticketOwner=await env.DB.prepare('SELECT user_id FROM support_tickets WHERE id=?').bind(ticketId).first<{user_id:string}>();
  if(!ticketOwner?.user_id)return;
  const row=await env.DB.prepare("SELECT config_json FROM provider_settings WHERE provider='gemini-ai' AND mode='support'").first<any>();
  const config=row?.config_json?JSON.parse(row.config_json):null;
  if(!config?.enabled||!config?.api_key_encrypted)return;
  const apiKey=await decryptSecret(String(config.api_key_encrypted),env.SESSION_SECRET);
  const history=await env.DB.prepare("SELECT sender_type,message FROM support_messages WHERE ticket_id=? ORDER BY created_at DESC LIMIT 8").bind(ticketId).all<any>();
  const transcript=(history.results||[]).reverse().map((x:any)=>({role:x.sender_type==='member'?'user':'model',parts:[{text:String(x.message).replace(/[0-9]{8,}/g,'[nomor disamarkan]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi,'[email disamarkan]').slice(0,1200)}]}));
  if(!transcript.length||transcript[transcript.length-1].role!=='user')return;
  const prompt='Kamu adalah NcPulsa AI Customer Service. Jawab dalam bahasa Indonesia dengan ramah, sangat ringkas, dan langsung ke inti (maksimal 2-3 kalimat). Bantu pertanyaan umum tentang penggunaan aplikasi, deposit, produk, dan cara transaksi. Jangan pernah mengarang status transaksi, saldo, harga real-time, atau menyatakan sudah melakukan tindakan. Untuk pemeriksaan akun/transaksi, kendala pembayaran, refund, atau hal yang tidak pasti, arahkan pelanggan menunggu admin. Jangan meminta PIN, password, OTP, atau API key. Data pelanggan disamarkan. Riwayat percakapan berikut hanya konteks. Jawab pesan terakhir.';
  const result=await generateGeminiContent(apiKey,{systemInstruction:{parts:[{text:prompt}]},contents:transcript,generationConfig:{temperature:0.3,maxOutputTokens:220}});
  if(!result.ok){console.error('GEMINI_SUPPORT_ERROR',result.status);return;}
  const now=new Date().toISOString(),id=crypto.randomUUID();
  await env.DB.batch([
   env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message,created_at) VALUES(?,?,'ai','gemini',?,?)").bind(id,ticketId,result.text.slice(0,4000),now),
   env.DB.prepare("UPDATE support_tickets SET updated_at=? WHERE id=?").bind(now,ticketId)
  ]);
  await notifyMember(env,ticketOwner.user_id,'Balasan Admin NcPulsa',result.text.slice(0,180),{event:'support_reply',ticket_id:ticketId,sender_type:'ai'});
 }catch(error){console.error('GEMINI_SUPPORT_EXCEPTION',error instanceof Error?error.message:String(error));}
}

type Member = { id: string; username: string; name: string; phone: string | null; email: string | null; level: string; status: string };
async function memberAuth(c: any): Promise<Member | null> {
  const header = c.req.header('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  const id = await readSession(c.env, token, 'member');
  if (!id) return null;
  return await c.env.DB.prepare('SELECT id,username,name,phone,email,level,status FROM users WHERE id=? AND status="active"').bind(id).first() as Promise<Member | null>;
}
function safeMember(row: Member) {
  return { id: row.id, username: row.username, name: row.name, phone: row.phone, email: row.email, level: row.level };
}

routes.post('/auth/register', async c => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const username = String(body.username || '').trim();
  const name = String(body.name || '').trim();
  const phone = String(body.phone || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const referralCode = String(body.referral_code || '').trim();
  if (!/^[A-Za-z0-9_.-]{3,40}$/.test(username)) return c.json({ error: 'Username harus 3-40 karakter dan hanya berisi huruf, angka, titik, garis bawah, atau strip.' }, 400);
  if (name.length < 2 || name.length > 100) return c.json({ error: 'Nama wajib 2-100 karakter.' }, 400);
  if (phone.length < 8 || phone.length > 20 || !/^[0-9+ -]+$/.test(phone)) return c.json({ error: 'Nomor HP tidak valid.' }, 400);
  if (email && (email.length > 190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return c.json({ error: 'Email tidak valid.' }, 400);
  if (password.length < 8 || password.length > 128) return c.json({ error: 'Password minimal 8 karakter.' }, 400);
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const attempts = await c.env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND created_at>? AND success=0')
    .bind('member-register:' + ip, since).first<any>();
  if ((attempts?.n || 0) >= 5) return c.json({ error: 'Terlalu banyak pendaftaran dari jaringan ini. Coba lagi satu jam.' }, 429);
  await c.env.DB.prepare('INSERT INTO login_attempts(ip,success,created_at) VALUES(?,0,?)')
    .bind('member-register:' + ip, new Date().toISOString()).run();

  const id = crypto.randomUUID(), walletId = crypto.randomUUID(), now = new Date().toISOString();
  let uplineId: string | null = null;
  if (referralCode) {
    if (!/^\d{6}$/.test(referralCode)) return c.json({ error: 'Kode referral harus terdiri dari 6 angka.' }, 400);
    const referrer = await c.env.DB.prepare("SELECT id FROM users WHERE referral_code=? AND status='active'").bind(referralCode).first<{id:string}>();
    if (!referrer) return c.json({ error: 'Kode referral tidak ditemukan atau akun pengundang tidak aktif.' }, 400);
    uplineId = referrer.id;
  }
  try {
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO users(id,username,email,phone,name,password_hash,level,status,upline_id,created_at,updated_at) VALUES(?,?,?,?,?,?,"user","active",?,?,?)').bind(id, username, email || null, phone, name, await hashPassword(password), uplineId, now, now),
      c.env.DB.prepare('INSERT INTO wallets(id,user_id,balance,updated_at) VALUES(?,?,0,?)').bind(walletId, id, now)
    ]);
  } catch {
    return c.json({ error: 'Username, nomor HP, atau email sudah terdaftar.' }, 409);
  }
  const token = await createSession(c.env, id, 'member');
  return c.json({ token, member: { id, username, name, phone, email: email || null, level: 'user' } }, 201);
});

routes.post('/auth/login', async c => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const who = String(body.username || '').trim();
  const password = String(body.password || '');
  if (!who || !password) return c.json({ error: 'Username/nomor HP dan password wajib diisi.' }, 400);
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const attempts = await c.env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND created_at>? AND success=0').bind('member:' + ip, since).first<any>();
  if ((attempts?.n || 0) >= 8) return c.json({ error: 'Terlalu banyak percobaan. Coba lagi 15 menit.' }, 429);
  const row = await c.env.DB.prepare('SELECT id,username,name,phone,email,level,status,password_hash FROM users WHERE username=? OR phone=? OR email=?').bind(who, who, who.toLowerCase()).first<any>();
  const ok = !!row && row.status === 'active' && !!row.password_hash && await verifyPassword(password, row.password_hash);
  await c.env.DB.prepare('INSERT INTO login_attempts(ip,success,created_at) VALUES(?,?,?)').bind('member:' + ip, ok ? 1 : 0, new Date().toISOString()).run();
  if (!ok) return c.json({ error: 'Akun atau password salah.' }, 401);
  const token = await createSession(c.env, row.id, 'member');
  try {
    await notifyMember(c.env, row.id, 'Login berhasil', 'Anda berhasil masuk ke akun NcPulsa.', { event: 'login' });
  } catch (error) {
    console.error('MEMBER_LOGIN_NOTIFICATION_ERROR', error instanceof Error ? error.message : String(error));
  }
  return c.json({ token, member: safeMember(row as Member) });
});

routes.post('/auth/google', async c => {
  const apiKey = String(c.env.FIREBASE_WEB_API_KEY || '').trim();
  if (!apiKey) return c.json({ error: 'Login Google belum dikonfigurasi di server NcPulsa.' }, 503);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const idToken = String(body.id_token || '').trim();
  if (!idToken || idToken.length > 10000) return c.json({ error: 'Token Google/Firebase tidak valid.' }, 400);

  // Ask Firebase Identity Toolkit to validate the signed Firebase ID token.
  // Never trust email/name/UID values supplied separately by the Android client.
  let identity: any;
  try {
    const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    });
    const payload = await response.json().catch(() => ({})) as any;
    if (!response.ok) return c.json({ error: 'Sesi Google tidak valid atau sudah kedaluwarsa. Silakan coba lagi.' }, 401);
    identity = payload.users?.[0];
  } catch {
    return c.json({ error: 'Layanan verifikasi Google sedang tidak tersedia. Coba lagi.' }, 503);
  }

  const email = String(identity?.email || '').trim().toLowerCase();
  const firebaseUid = String(identity?.localId || '').trim();
  const emailVerified = identity?.emailVerified === true;
  const googleProvider = Array.isArray(identity?.providerUserInfo) &&
    identity.providerUserInfo.some((provider: any) => provider?.providerId === 'google.com');
  if (!firebaseUid || !email || !emailVerified || !googleProvider) {
    return c.json({ error: 'Gunakan akun Google dengan email terverifikasi.' }, 403);
  }

  let member = await c.env.DB.prepare(
    'SELECT id,username,name,phone,email,level,status FROM users WHERE email=? COLLATE NOCASE'
  ).bind(email).first<Member>();
  if (!member) {
    const id = crypto.randomUUID();
    const walletId = crypto.randomUUID();
    const now = new Date().toISOString();
    const baseUsername = ('g_' + firebaseUid.replace(/[^A-Za-z0-9_.-]/g, '')).slice(0, 40);
    const displayName = String(identity.displayName || email.split('@')[0]).trim().slice(0, 100) || email.split('@')[0];
    const phone = String(identity.phoneNumber || '').trim() || null;
    try {
      await c.env.DB.batch([
        c.env.DB.prepare('INSERT INTO users(id,username,email,phone,name,password_hash,level,status,created_at,updated_at) VALUES(?,?,?,?,?,NULL,"user","active",?,?)')
          .bind(id, baseUsername, email, phone, displayName, now, now),
        c.env.DB.prepare('INSERT INTO wallets(id,user_id,balance,updated_at) VALUES(?,?,0,?)').bind(walletId, id, now)
      ]);
    } catch {
      // A concurrent Google sign-up or existing unique username may have won.
      member = await c.env.DB.prepare(
        'SELECT id,username,name,phone,email,level,status FROM users WHERE email=? COLLATE NOCASE'
      ).bind(email).first<Member>();
      if (!member) return c.json({ error: 'Akun Google belum dapat dibuat. Hubungi admin NcPulsa.' }, 409);
    }
    if (!member) {
      member = { id, username: baseUsername, name: displayName, phone, email, level: 'user', status: 'active' };
    }
  }

  if (member.status !== 'active') return c.json({ error: 'Akun NcPulsa tidak aktif. Hubungi admin.' }, 403);
  const token = await createSession(c.env, member.id, 'member');
  try {
    await notifyMember(c.env, member.id, 'Login berhasil', 'Anda berhasil masuk ke akun NcPulsa dengan Google.', { event: 'login', provider: 'google' });
  } catch (error) {
    console.error('MEMBER_GOOGLE_LOGIN_NOTIFICATION_ERROR', error instanceof Error ? error.message : String(error));
  }
  return c.json({ token, member: safeMember(member) });
});

routes.post('/auth/refresh', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Sesi member tidak valid atau kedaluwarsa.' }, 401);
  const header = c.req.header('Authorization') || '';
  const currentToken = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const token = await refreshSession(c.env, currentToken, 'member');
  if (!token) return c.json({ error: 'Sesi member tidak valid atau kedaluwarsa.' }, 401);
  return c.json({ token, member: safeMember(member) });
});

routes.get('/auth/me', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Sesi member tidak valid atau kedaluwarsa.' }, 401);
  return c.json({ member: safeMember(member) });
});


/**
 * Exchange an authenticated NcPulsa session for a 10-minute Firebase custom token.
 * The UID is always taken from memberAuth(), never from request data.
 */
routes.post('/identity-verification/storage-token', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  try {
    const customToken = await createMemberFirebaseCustomToken(c.env, member.id);
    return c.json({ custom_token: customToken, expires_in: 600 });
  } catch (error) {
    console.error('IDENTITY_STORAGE_TOKEN_ERROR', error instanceof Error ? error.message : 'unknown');
    return c.json({ error: 'Layanan penyimpanan verifikasi belum dikonfigurasi.' }, 503);
  }
});

// Submit a KTP + selfie capture. Raw NIK is HMACed immediately and never persisted.
routes.post('/identity-verification', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ error: 'Data pengajuan tidak valid.' }, 400); }
  const ktpKey = String(body?.ktp_object_key || '');
  const selfieKey = String(body?.selfie_object_key || '');
  const expectedPrefix = `identity-verifications/${member.id}/`;
  const validKey = (key: string) => key.startsWith(expectedPrefix)
    && key.length <= expectedPrefix.length + 40
    && new RegExp('^' + expectedPrefix.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\// Status verifikasi identitas terpisah dari level reseller/agen.
routes.get('/identity-verification', async c => {') + '[a-f0-9-]{36}\\\\.jpg
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const row = await c.env.DB.prepare('SELECT status,nik_last4,submitted_at,reviewed_at,review_note FROM member_identity_verifications WHERE user_id=?')
    .bind(member.id).first<any>();
  return c.json({ status: row?.status || 'not_submitted', premium: row?.status === 'approved',
    nik_last4: row?.nik_last4 || null, submitted_at: row?.submitted_at || null,
    reviewed_at: row?.reviewed_at || null, review_note: row?.review_note || null });
});

async function memberReferralCode(db: D1Database, memberId: string): Promise<string> {
  const current = await db.prepare('SELECT referral_code FROM users WHERE id=?').bind(memberId).first<{ referral_code: string | null }>();
  if (current?.referral_code) return current.referral_code;
  for (let attempt = 0; attempt < 100; attempt++) {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    const candidate = String(100000 + (bytes[0] % 900000));
    try {
      await db.prepare('UPDATE users SET referral_code=? WHERE id=? AND referral_code IS NULL AND NOT EXISTS(SELECT 1 FROM users WHERE referral_code=?)')
        .bind(candidate, memberId, candidate).run();
    } catch {
      // A concurrent request may have claimed this unique code; try another.
      continue;
    }
    const assigned = await db.prepare('SELECT referral_code FROM users WHERE id=?').bind(memberId).first<{ referral_code: string | null }>();
    if (assigned?.referral_code) return assigned.referral_code;
  }
  throw new Error('Kode referral belum dapat dibuat. Silakan coba kembali.');
}

routes.get('/referral', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const [downlines, totals, withdrawals, commissionRows] = await Promise.all([
    c.env.DB.prepare('SELECT id,username,name,level,created_at FROM users WHERE upline_id=? ORDER BY created_at DESC LIMIT 100').bind(member.id).all<any>(),
    c.env.DB.prepare('SELECT (SELECT COUNT(*) FROM users WHERE upline_id=?) downline_count,(SELECT COALESCE(SUM(amount),0) FROM commissions WHERE user_id=? AND status="approved") commission_total,(SELECT COALESCE(SUM(amount),0) FROM commission_withdrawals WHERE user_id=? AND status<>"rejected") withdrawal_total').bind(member.id,member.id,member.id).first<any>(),
    c.env.DB.prepare('SELECT id,amount,status,admin_note,created_at,reviewed_at FROM commission_withdrawals WHERE user_id=? ORDER BY created_at DESC LIMIT 30').bind(member.id).all<any>(),
    c.env.DB.prepare('SELECT cm.id,cm.amount,cm.status,cm.created_at,t.destination,p.name product_name FROM commissions cm LEFT JOIN transactions t ON t.id=cm.transaction_id LEFT JOIN products p ON p.id=t.product_id WHERE cm.user_id=? ORDER BY cm.created_at DESC LIMIT 30').bind(member.id).all<any>()
  ]);
  const commissionTotal = Number(totals?.commission_total || 0);
  const withdrawalTotal = Number(totals?.withdrawal_total || 0);
  return c.json({
    code: await memberReferralCode(c.env.DB, member.id),
    downline_count: Number(totals?.downline_count || 0),
    commission_total: commissionTotal,
    withdrawal_total: withdrawalTotal,
    available_commission: Math.max(0, commissionTotal - withdrawalTotal),
    downlines: downlines.results || [],
    commissions: commissionRows.results || [],
    withdrawals: withdrawals.results || []
  });
});

routes.post('/referral/withdrawals', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = await c.req.json<any>().catch(() => ({}));
  const amount = Math.trunc(Number(body.amount));
  if (!Number.isSafeInteger(amount) || amount < 10000) return c.json({ error: 'Minimal penarikan komisi Rp10.000.' }, 400);
  const id = crypto.randomUUID(), now = new Date().toISOString();
  const created = await c.env.DB.prepare('INSERT INTO commission_withdrawals(id,user_id,amount,status,created_at) SELECT ?,?,?,"pending",? WHERE ? <= (SELECT COALESCE(SUM(amount),0) FROM commissions WHERE user_id=? AND status="approved") - (SELECT COALESCE(SUM(amount),0) FROM commission_withdrawals WHERE user_id=? AND status<>"rejected")')
    .bind(id, member.id, amount, now, amount, member.id, member.id).run();
  if (!created.meta.changes) return c.json({ error: 'Saldo komisi tidak mencukupi atau permintaan tidak dapat dibuat.' }, 409);
  return c.json({ id, status: 'pending' }, 201);
});

routes.get('/pricing-settings', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const row = await c.env.DB.prepare('SELECT prepaid_profit,postpaid_profit,updated_at FROM member_pricing_settings WHERE user_id=?')
    .bind(member.id).first<any>();
  return c.json({
    prepaid_profit: row?.prepaid_profit == null ? null : Number(row.prepaid_profit),
    postpaid_profit: row?.postpaid_profit == null ? null : Number(row.postpaid_profit),
    updated_at: row?.updated_at || null
  });
});

routes.put('/pricing-settings', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const prepaidProfit = Number(body.prepaid_profit);
  const postpaidProfit = Number(body.postpaid_profit);
  if (!Number.isSafeInteger(prepaidProfit) || prepaidProfit < 0 || prepaidProfit > 10000000 ||
      !Number.isSafeInteger(postpaidProfit) || postpaidProfit < 0 || postpaidProfit > 10000000) {
    return c.json({ error: 'Keuntungan prabayar dan pascabayar harus berupa angka Rp0 sampai Rp10.000.000.' }, 400);
  }
  const now = new Date().toISOString();
  await c.env.DB.prepare(`INSERT INTO member_pricing_settings(user_id,prepaid_profit,postpaid_profit,updated_at)
    VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET
    prepaid_profit=excluded.prepaid_profit,postpaid_profit=excluded.postpaid_profit,updated_at=excluded.updated_at`)
    .bind(member.id, prepaidProfit, postpaidProfit, now).run();
  return c.json({ ok: true, prepaid_profit: prepaidProfit, postpaid_profit: postpaidProfit, updated_at: now });
});

routes.get('/dashboard', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const wallet = await c.env.DB.prepare('SELECT balance,updated_at FROM wallets WHERE user_id=?').bind(member.id).first<any>();
  const recent = await c.env.DB.prepare('SELECT t.id,t.destination,t.selling_price,t.status,t.serial_number,t.created_at,p.name product_name,p.product_type FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.user_id=? ORDER BY t.created_at DESC LIMIT 5').bind(member.id).all();
  return c.json({ member: safeMember(member), balance: Number(wallet?.balance || 0), balance_updated_at: wallet?.updated_at || null, recent_transactions: recent.results });
});



routes.post('/omni/code-status', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const status = String(body.status || '');
  if (!['success', 'failed'].includes(status)) return c.json({ error: 'Status kode Omni tidak valid.' }, 400);
  const title = status === 'success'
    ? 'Kode Telkomsel Omni berhasil terbaca'
    : 'Gagal mengambil kode Telkomsel Omni';
  const message = status === 'success'
    ? 'Kode pembayaran berhasil terbaca. NcPulsa sedang menyiapkan review pembayaran.'
    : 'Kode pembayaran tidak berhasil diambil. Pembayaran Omni tidak dapat dilanjutkan melalui NcPulsa.';
  const pushSent = await notifyMember(c.env, member.id, title, message, { event: 'omni_code_status', status });
  return c.json({ ok: true, push_sent: pushSent });
});

routes.post('/push-token', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const token = String(body.token || '').trim();
  const platform = String(body.platform || 'android');
  if (token.length < 20 || token.length > 4096 || !['android'].includes(platform))
    return c.json({ error: 'Token perangkat tidak valid.' }, 400);
  const now = new Date().toISOString();
  await c.env.DB.prepare(`INSERT INTO member_push_tokens(id,user_id,token,platform,created_at,updated_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id,platform=excluded.platform,updated_at=excluded.updated_at`)
    .bind(crypto.randomUUID(), member.id, token, platform, now, now).run();
  return c.json({ ok: true });
});

routes.delete('/push-token', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const token = String(body.token || '').trim();
  if (!token) return c.json({ error: 'Token perangkat wajib diisi.' }, 400);
  await c.env.DB.prepare('DELETE FROM member_push_tokens WHERE user_id=? AND token=?').bind(member.id, token).run();
  return c.json({ ok: true });
});

routes.get('/notifications', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare('SELECT id,title,message,channel,status,created_at,read_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50')
    .bind(member.id).all();
  return c.json({ items: rows.results });
});

// Broadcast announcements are separate from personal inbox notifications.
routes.get('/announcements', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare("SELECT id,title,message,created_at FROM notifications WHERE user_id IS NULL AND channel='push_broadcast' AND status='sent' ORDER BY created_at DESC LIMIT 3").all<any>();
  return c.json({ items: rows.results || [] });
});

routes.post('/notifications/:id/read', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const now = new Date().toISOString();
  const result = await c.env.DB.prepare('UPDATE notifications SET read_at=? WHERE id=? AND user_id=? AND read_at IS NULL')
    .bind(now, c.req.param('id'), member.id).run();
  return c.json({ ok: true, updated: Number(result.meta.changes || 0) === 1 });
});

routes.post('/pln/inquiry', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const customerNo = String(body.customer_no || '').replace(/\D/g, '');
  if (!/^\d{10,13}$/.test(customerNo)) return c.json({ error: 'Nomor meter/ID pelanggan PLN harus 10–13 angka.' }, 400);
  if (!(await productionGate(c.env.DB))) return c.json({ error: 'Inquiry PLN Production belum dibuka. Koneksi Digiflazz API Production harus siap terlebih dahulu.' }, 503);
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured) return c.json({ error: 'Koneksi Digiflazz belum dikonfigurasi.' }, 503);
  const started = Date.now();
  const ref = 'PLNCHK_' + crypto.randomUUID().replace(/-/g, '').slice(0, 24);
  try {
    const result = await requestDigiflazzPlnInquiry(credentials, customerNo, c.env);
    await logDigiflazzRequest(c.env.DB, ref, result.httpStatus, result.raw, Date.now() - started);
    if (result.parsed.status !== 'success' || !result.parsed.customerName || !result.parsed.segmentPower) {
      const message = result.parsed.message || 'Data pelanggan PLN tidak ditemukan.';
      return c.json({ error: result.parsed.status === 'failed' ? message : 'Data pelanggan belum dapat dipastikan. ' + message }, result.parsed.status === 'failed' ? 400 : 502);
    }
    return c.json({
      status: 'success',
      customer_no: result.parsed.customerNo,
      meter_no: result.parsed.meterNo,
      subscriber_id: result.parsed.subscriberId,
      customer_name: result.parsed.customerName,
      segment_power: result.parsed.segmentPower
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Inquiry PLN gagal.';
    await logDigiflazzRequest(c.env.DB, ref, 0, 'NETWORK_OR_TIMEOUT: ' + message, Date.now() - started);
    return c.json({ error: message }, 502);
  }
});

routes.get('/products/version', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);

  // Version is member-scoped because effective catalog prices can differ by
  // reseller level, member overrides, and personal profit settings. It contains
  // no prices or product data and is safe to poll before downloading the catalog.
  const state = await c.env.DB.prepare(`
    SELECT
      (SELECT COUNT(*) FROM products p JOIN categories cat ON cat.id=p.category_id
        WHERE p.status='active' AND p.provider_sku IS NOT NULL AND cat.status='active'
          AND (p.provider_active=1 OR EXISTS(SELECT 1 FROM provider_product_health h WHERE h.provider_sku=p.provider_sku))) AS product_count,
      (SELECT COUNT(*) FROM categories WHERE status='active') AS category_count,
      (SELECT COUNT(*) FROM price_rules) AS rule_count,
      COALESCE((SELECT MAX(updated_at) FROM products), '') AS products_updated,
      COALESCE((SELECT MAX(checked_at) FROM provider_product_health), '') AS health_updated,
      COALESCE((SELECT MAX(updated_at) FROM categories), '') AS categories_updated,
      COALESCE((SELECT MAX(updated_at) FROM price_rules), '') AS rules_updated,
      (SELECT COUNT(*) FROM user_prices WHERE user_id=?) AS member_price_count,
      COALESCE((SELECT MAX(updated_at) FROM user_prices WHERE user_id=?), '') AS member_prices_updated,
      COALESCE((SELECT updated_at FROM member_pricing_settings WHERE user_id=?), '') AS member_settings_updated,
      COALESCE((SELECT level FROM users WHERE id=?), '') AS member_level
  `).bind(member.id, member.id, member.id, member.id).first<any>();

  const version = [
    state?.product_count || 0,
    state?.category_count || 0,
    state?.rule_count || 0,
    state?.products_updated || '',
    state?.health_updated || '',
    state?.categories_updated || '',
    state?.rules_updated || '',
    state?.member_price_count || 0,
    state?.member_prices_updated || '',
    state?.member_settings_updated || '',
    state?.member_level || ''
  ].join('|');

  c.header('Cache-Control', 'private, no-store, max-age=0');
  c.header('Vary', 'Authorization');
  return c.json({ version });
});

routes.get('/products', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  // The member catalog must show the same effective selling price used by memberQuote
  // at checkout: per-member override first, then the highest-priority matching rule,
  // and finally the product's configured selling_price. Provider cost is never exposed
  // as the member-facing price.
  const rows = await c.env.DB.prepare(`SELECT p.id,p.name,p.brand,p.provider_sku AS code,p.provider_description AS description,
    COALESCE(
      (SELECT up.selling_price FROM user_prices up WHERE up.user_id=u.id AND up.product_id=p.id AND up.selling_price>=p.cost_price LIMIT 1),
      MAX(p.cost_price, CASE
        WHEN (SELECT pr.markup_type FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1) = 'fixed'
        THEN p.cost_price + COALESCE((SELECT pr.markup_value FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1),0)
        WHEN (SELECT pr.markup_type FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1) = 'percent'
        THEN CAST(p.cost_price * (1 + COALESCE((SELECT pr.markup_value FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1),0) / 100.0) AS INTEGER)
          + CASE WHEN p.cost_price * (1 + COALESCE((SELECT pr.markup_value FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN pr.scope='product' THEN 2 WHEN pr.scope='category' THEN 3 WHEN pr.scope='brand' THEN 4 ELSE 5 END
          LIMIT 1),0) / 100.0) > CAST(p.cost_price * (1 + COALESCE((SELECT pr.markup_value FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN pr.scope='product' THEN 2 WHEN pr.scope='category' THEN 3 WHEN pr.scope='brand' THEN 4 ELSE 5 END
          LIMIT 1),0) / 100.0) AS INTEGER) THEN 1 ELSE 0 END
        WHEN (SELECT pr.markup_type FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1) = 'manual'
        THEN (SELECT pr.markup_value FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1)
        ELSE p.selling_price
      END)
    ) AS selling_price,
    p.product_type,p.requires_identity_verification,c.name category,c.slug category_slug,p.provider_active,
    CASE
      WHEN p.provider_active=0 AND (h.status IS NULL OR h.status='normal') THEN 'gangguan'
      WHEN h.status IS NOT NULL THEN h.status
      ELSE 'tidak_diketahui'
    END AS availability_status,
    CASE
      WHEN p.provider_active=0 AND (h.status IS NULL OR h.status='normal') THEN 'Produk dinonaktifkan dari katalog Digiflazz.'
      WHEN h.status IS NOT NULL THEN h.message
      ELSE 'Status produk belum diperbarui. Periksa kembali sebelum membeli.'
    END AS availability_message,
    h.checked_at AS health_checked_at
    FROM products p
    JOIN categories c ON c.id=p.category_id
    JOIN users u ON u.id=?
    LEFT JOIN provider_product_health h ON h.provider_sku=p.provider_sku
    WHERE p.status='active' AND c.status='active' AND p.provider_sku IS NOT NULL
      AND (p.provider_active=1 OR h.provider_sku IS NOT NULL)
    ORDER BY c.sort_order,p.name`).bind(member.id).all();
  c.header('Cache-Control', 'private, no-store, max-age=0');
  c.header('Vary', 'Authorization');
  return c.json({ items: rows.results });
});

function digiflazzPostpaidCustomerName(raw: string): string | null {
  try {
    const json = JSON.parse(raw);
    const data = json?.data || json;
    const candidates = [
      data?.customer_name, data?.customerName,
      data?.desc?.customer_name, data?.desc?.customerName,
      json?.customer_name, json?.customerName
    ];
    for (const value of candidates) {
      if (typeof value === 'string') {
        const name = value.trim().slice(0, 200);
        // Keep the full name already stored from a successful payment; never replace it with a masked inquiry/status name.
        if (name && !/[*•]/.test(name) && !/x{2,}/i.test(name) && !/^\.+$/.test(name)) return name;
      }
    }
  } catch {}
  return null;
}

function postpaidReceiptFields(raw: unknown): Array<{ key: string; label: string; value: string }> {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  let parsed: any;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (Array.isArray(parsed?.receipt_fields)) {
    const normalized: Array<{key:string;label:string;value:string}> = [];
    for (const item of parsed.receipt_fields) {
      if (!item || typeof item.key !== 'string' || typeof item.label !== 'string' ||
          typeof item.value !== 'string' || !item.value.trim()) continue;
      if (item.label.trim().toUpperCase() !== 'RINCIAN TAGIHAN') {
        normalized.push({key:item.key,label:item.label,value:item.value.trim()});
        continue;
      }
      // Older saved responses combined several values into one string. Split
      // those legacy entries back into independent receipt rows.
      for (const segment of item.value.split(';')) {
        for (const part of segment.split('|')) {
          const match = part.trim().match(/^(Periode|Tagihan|Denda|Meter Awal|Meter Akhir|Meter|Pemakaian)\s*:?\s*(.+)$/i);
          if (!match || !match[2].trim()) continue;
          const label = match[1].toUpperCase();
          normalized.push({
            key: 'detail_' + label.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
            label,
            value: match[2].trim().slice(0,300)
          });
        }
      }
    }
    return normalized.slice(0, 32);
  }
  const roots: any[] = [];
  const addTree = (value: any, depth = 0) => {
    if (!value || typeof value !== 'object' || depth > 4) return;
    if (Array.isArray(value)) { for (const item of value) addTree(item, depth + 1); return; }
    roots.push(value);
    for (const [key, child] of Object.entries(value)) {
      if (['detail','details','data','desc','inquiry','payment'].includes(key)) addTree(child, depth + 1);
    }
  };
  addTree(parsed);
  const definitions: Array<[string, string, string[]]> = [
    ['reference_number','REFERENSI',['pln_ref','pln_reff','pln_reference','reference_number','reference_no','no_referensi']],
    ['meter_start','METER AWAL',['first_meter','meter_awal','meter_start','stand_meter_awal']],
    ['meter_end','METER AKHIR',['last_meter','meter_akhir','meter_end','stand_meter_akhir']],
    ['usage','PEMAKAIAN',['usage','pemakaian','pemakaian_kwh','jumlah_pemakaian']],
    ['penalty','DENDA',['penalty','denda','nilai_denda']],
    ['address','ALAMAT',['address','alamat']],
    ['due_date','JATUH TEMPO',['due_date','jatuh_tempo','tanggal_jatuh_tempo']],
    ['participant_count','JUMLAH PESERTA',['jumlah_peserta','participant_count']],
    ['tax_year','TAHUN PAJAK',['tahun_pajak','tax_year']],
    ['village','KELURAHAN',['kelurahan','village']],
    ['district','KECAMATAN',['kecamatan','district']],
    ['city','KAB/KOTA',['kab_kota','kabupaten_kota','city']],
    ['province','PROVINSI',['provinsi','province']],
    ['contribution_code','KODE IURAN',['kode_iuran','contribution_code']],
    ['program','PROGRAM',['kode_program','program','program_code']],
    ['branch','KANTOR CABANG',['kantor_cabang','branch_name']],
    ['effective_date','TGL EFEKTIF',['tgl_efektif','effective_date']],
    ['expiry_date','TGL EXPIRED',['tgl_expired','expiry_date']],
    ['registration_number','NO REGISTRASI',['no_registrasi','registration_number']],
    ['registration_date','TGL REGISTRASI',['tanggal_registrasi','registration_date']]
  ];
  const fields: Array<{key:string;label:string;value:string}> = [];
  for (const [key,label,aliases] of definitions) {
    for (const root of roots) {
      const alias = aliases.find(name => root[name] !== undefined && root[name] !== null && String(root[name]).trim() !== '');
      if (!alias) continue;
      const value = String(root[alias]).trim().slice(0,300);
      if (value && value !== '0' && value.toLowerCase() !== 'null') fields.push({key,label,value});
      break;
    }
  }
  const addDetailField = (key: string, label: string, value: unknown) => {
    if (value === undefined || value === null || String(value).trim() === '') return;
    const text = String(value).trim().slice(0,300);
    if (text && text !== '0' && text.toLowerCase() !== 'null' &&
        !fields.some(field => field.label === label && field.value === text)) {
      fields.push({key,label,value:text});
    }
  };
  for (const root of roots) {
    const rows = Array.isArray(root.detail) ? root.detail : Array.isArray(root.details) ? root.details : [];
    for (const item of rows) {
      if (!item || typeof item !== 'object') continue;
      addDetailField('detail_period', 'PERIODE', item.periode ?? item.period ?? item.bill_period);
      addDetailField('detail_bill_amount', 'TAGIHAN', item.nilai_tagihan ?? item.bill_amount ?? item.amount);
      addDetailField('detail_penalty', 'DENDA', item.denda ?? item.penalty);
      const meter = item.meter ?? item.meter_reading ?? item.std_mtr ?? item.nomor_meter;
      if (meter !== undefined && meter !== null) {
        addDetailField('detail_meter', 'METER', meter);
      } else {
        addDetailField('detail_meter_start', 'METER AWAL', item.meter_awal ?? item.first_meter);
        addDetailField('detail_meter_end', 'METER AKHIR', item.meter_akhir ?? item.last_meter);
      }
      addDetailField('detail_usage', 'PEMAKAIAN', item.usage ?? item.pemakaian);
    }
  }
  return fields;
}

function memberSafeTransaction(row: any) {
  if (!row) return row;
  const safe = { ...row };
  if (safe.postpaid_raw_response) safe.provider_receipt = { fields: postpaidReceiptFields(safe.postpaid_raw_response) };
  delete safe.postpaid_raw_response;
  if (String(safe.status || '').toLowerCase() === 'pending') {
    safe.provider_message = 'Transaksi sedang diproses. Mohon tunggu konfirmasi.';
  } else if (typeof safe.provider_message === 'string') {
    safe.provider_message = safe.provider_message
      .replace(/digiflazz/gi, 'penyedia layanan')
      .replace(/buyer\s*api/gi, 'layanan transaksi');
  }
  delete safe.provider_status;
  return safe;
}

routes.get('/transactions', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare('SELECT t.id,t.provider_ref,t.destination,t.selling_price,t.status,t.serial_number,t.provider_message,t.created_at,t.product_id,p.name product_name,p.product_type,pi.customer_name,pi.bill_amount,pi.admin_fee,pi.total_amount,pi.customer_amount,pi.bill_period,pi.tariff,pi.inquiry_ref,pi.raw_response postpaid_raw_response FROM transactions t JOIN products p ON p.id=t.product_id LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id WHERE t.user_id=? ORDER BY t.created_at DESC LIMIT 100').bind(member.id).all();
  return c.json({ items: (rows.results || []).map((row: any) => memberSafeTransaction(row)) });
});

routes.get('/wallet/ledger', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(`SELECT wl.id,wl.amount,wl.direction,wl.reference_type,wl.reference_id,wl.description,wl.created_at,t.destination,t.selling_price transaction_selling_price,p.name product_name,p.product_type FROM wallet_ledger wl LEFT JOIN transactions t ON t.id=wl.reference_id LEFT JOIN products p ON p.id=t.product_id WHERE wl.user_id=? ORDER BY wl.created_at DESC LIMIT 100`).bind(member.id).all();
  return c.json({ items: rows.results });
});


function newDepositCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(100 + (bytes[0] % 900));
}


routes.get('/bank-accounts', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(
    'SELECT id,bank_name,account_number,account_name FROM bank_accounts WHERE is_active=1 ORDER BY bank_name ASC'
  ).all();
  return c.json({ items: rows.results });
});

routes.post('/deposits', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const baseAmount = Number(body.amount);
  if (!Number.isSafeInteger(baseAmount) || baseAmount < 1000 || baseAmount > 100000000) {
    return c.json({ error: 'Nominal deposit minimal Rp1.000 dan maksimal Rp100.000.000.' }, 400);
  }

  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  for (let attempt = 0; attempt < 20; attempt++) {
    const code = newDepositCode();
    const id = crypto.randomUUID();
    const referenceCode = `DEP-${now.getTime()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const transferAmount = baseAmount + Number(code);
    const result = await c.env.DB.prepare(
      'INSERT INTO deposits(id,user_id,amount,method,reference_code,status,created_at,updated_at,base_amount,unique_code,expires_at) SELECT ?,?,?,\'bank_transfer\',?,\'pending\',?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM deposits WHERE unique_code=? AND status=\'pending\' AND expires_at>?) AND NOT EXISTS(SELECT 1 FROM deposits WHERE user_id=? AND status=\'pending\')'
    ).bind(id, member.id, transferAmount, referenceCode, createdAt, createdAt, baseAmount, code, expiresAt, code, createdAt, member.id).run();

    if (result.meta.changes === 1) {
      try {
        await notifyMember(c.env, member.id, 'Permintaan deposit dibuat',
          `Permintaan deposit ${new Intl.NumberFormat('id-ID').format(transferAmount)} berhasil dibuat. Silakan selesaikan transfer sesuai instruksi.`,
          { event: 'deposit_requested', deposit_id: id, status: 'pending' });
      } catch (error) {
        console.error('DEPOSIT_REQUEST_NOTIFICATION_ERROR', error instanceof Error ? error.message : String(error));
      }
      return c.json({
        id,
        reference_code: referenceCode,
        base_amount: baseAmount,
        unique_code: code,
        transfer_amount: transferAmount,
        status: 'pending',
        expires_at: expiresAt
      }, 201);
    }
  }

  const pending = await c.env.DB.prepare(
    "SELECT id,reference_code,base_amount,unique_code,amount transfer_amount,status,expires_at FROM deposits WHERE user_id=? AND status='pending' ORDER BY created_at DESC LIMIT 1"
  ).bind(member.id).first();
  if (pending) {
    return c.json({
      error: 'Masih ada deposit yang menunggu pembayaran. Batalkan deposit sebelumnya terlebih dahulu.',
      pending_deposit: pending
    }, 409);
  }

  return c.json({ error: 'Belum dapat membuat kode unik. Silakan coba lagi.' }, 503);
});

routes.get('/deposits', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(
    'SELECT id,reference_code,base_amount,unique_code,amount transfer_amount,status,admin_note,created_at,updated_at,expires_at FROM deposits WHERE user_id=? ORDER BY created_at DESC LIMIT 50'
  ).bind(member.id).all();
  return c.json({ items: rows.results });
});

routes.post('/deposits/:id/cancel', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);

  const id = c.req.param('id');
  const now = new Date().toISOString();
  const result = await c.env.DB.prepare(
    "UPDATE deposits SET status='cancelled',updated_at=?,admin_note=CASE WHEN admin_note IS NULL OR admin_note='' THEN 'Dibatalkan oleh member.' ELSE admin_note || ' | Dibatalkan oleh member.' END WHERE id=? AND user_id=? AND status='pending'"
  ).bind(now, id, member.id).run();

  if (result.meta.changes !== 1) {
    const existing = await c.env.DB.prepare(
      'SELECT status FROM deposits WHERE id=? AND user_id=?'
    ).bind(id, member.id).first<{ status: string }>();
    if (!existing) return c.json({ error: 'Permintaan deposit tidak ditemukan.' }, 404);
    return c.json({ error: 'Deposit tidak dapat dibatalkan karena statusnya sudah ' + existing.status + '.' }, 409);
  }

  return c.json({ ok: true, id, status: 'cancelled' });
});



function confirmedDigiflazzInquiry(httpStatus: number, raw: string): ReturnType<typeof parseDigiflazzInquiry> {
  if (httpStatus >= 200 && httpStatus < 300) return parseDigiflazzInquiry(httpStatus, raw);
  return { status: 'unknown', customerName: null, billAmount: null, adminFee: null, totalAmount: null,
    providerCost: null, billPeriod: null, tariff: null, serialNumber: null, message: 'HTTP provider ' + httpStatus + ': ' + String(raw || '').slice(0, 900), data: null };
}
function confirmedDigiflazzPayment(httpStatus: number, raw: string): ReturnType<typeof parseDigiflazzPayment> {
  if (httpStatus >= 200 && httpStatus < 300) return parseDigiflazzPayment(httpStatus, raw);
  return { status: 'unknown', serialNumber: null, message: 'HTTP provider ' + httpStatus + ': ' + String(raw || '').slice(0, 900), data: null };
}

function safeIdempotencyKey(value: unknown): string {
  const key = String(value || '').trim();
  return /^[A-Za-z0-9_-]{8,80}$/.test(key) ? key : '';
}

export async function memberQuote(db: D1Database, userId: string, productId: string) {
  const row = await db.prepare(`SELECT p.*,u.level FROM products p JOIN users u ON u.id=? JOIN categories c ON c.id=p.category_id WHERE p.id=? AND p.status='active' AND c.status='active' AND p.provider_active=1 AND u.status='active'
      AND NOT EXISTS(SELECT 1 FROM provider_product_health h WHERE h.provider_sku=p.provider_sku AND h.status IN ('gangguan','stok_habis'))`)
    .bind(userId, productId).first<any>();
  if (!row || !row.provider_sku) throw new Error('Produk tidak tersedia untuk transaksi Digiflazz API.');
  if (Number(row.requires_identity_verification || 0) === 1) {
    const verification = await db.prepare('SELECT status FROM member_identity_verifications WHERE user_id=?').bind(userId).first<{status:string}>();
    if (verification?.status !== 'approved') throw new Error('Produk e-wallet ini hanya dapat dibeli oleh member Premium. Silakan verifikasi identitas terlebih dahulu.');
  }
  const custom = await db.prepare('SELECT selling_price FROM user_prices WHERE user_id=? AND product_id=?')
    .bind(userId, productId).first<any>();
  if (custom) {
    const price = Number(custom.selling_price);
    if (!Number.isSafeInteger(price) || price < Number(row.cost_price)) throw new Error('Harga khusus produk tidak valid.');
    return { product: row, cost: Number(row.cost_price), selling: price };
  }
  const rule = await db.prepare(`SELECT * FROM price_rules WHERE (scope='level' AND level=?) OR (scope='product' AND scope_id=?) OR (scope='category' AND scope_id=?) OR (scope='brand' AND scope_id=?) OR scope='default' ORDER BY CASE scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END LIMIT 1`)
    .bind(row.level, productId, row.category_id, row.brand || '').first<any>();
  let price = Number(row.selling_price);
  if (rule) {
    if (rule.markup_type === 'fixed') price = Number(row.cost_price) + Number(rule.markup_value);
    else if (rule.markup_type === 'percent') price = Math.ceil(Number(row.cost_price) * (1 + Number(rule.markup_value) / 100));
    else if (rule.markup_type === 'manual') price = Number(rule.markup_value);
  }
  if (!Number.isSafeInteger(price) || price < Number(row.cost_price)) throw new Error('Aturan harga menghasilkan harga tidak valid.');
  return { product: row, cost: Number(row.cost_price), selling: price };
}

routes.post('/transactions', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  if (!(await productionGate(c.env.DB))) return c.json({ error: 'Pembelian Production belum dibuka. Koneksi Digiflazz API Production harus siap terlebih dahulu.' }, 503);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const productId = String(body.product_id || '').trim();
  const destination = String(body.destination || '').trim();
  const idempotencyKey = safeIdempotencyKey(body.idempotency_key);
  if (!productId || destination.length < 5 || destination.length > 40 || !/^[0-9A-Za-z.+-]+$/.test(destination) || !idempotencyKey)
    return c.json({ error: 'Produk, nomor tujuan, dan idempotency_key yang valid wajib diisi.' }, 400);

  const old = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE user_id=? AND idempotency_key=?')
    .bind(member.id, idempotencyKey).first<any>();
  if (old) return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(old) });

  let quote: any;
  try { quote = await memberQuote(c.env.DB, member.id, productId); }
  catch (e) { return c.json({ error: e instanceof Error ? e.message : 'Harga produk tidak valid.' }, 400); }
  if (String(quote.product.product_type || 'prepaid') !== 'prepaid')
    return c.json({ error: 'Produk pascabayar harus melalui alur inquiry dan pembayaran. Endpoint ini hanya untuk prabayar.' }, 400);

  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);

  const transactionId = crypto.randomUUID();
  const now = new Date().toISOString();
  const debitId = crypto.randomUUID();
  let reserved: any[];
  try {
    reserved = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE wallets SET balance=balance-?,updated_at=? WHERE user_id=? AND balance>=? AND NOT EXISTS(SELECT 1 FROM transactions WHERE user_id=? AND idempotency_key=?)')
        .bind(quote.selling, now, member.id, quote.selling, member.id, idempotencyKey),
      c.env.DB.prepare('UPDATE transaction_sequences SET next_value=next_value+1 WHERE id=1 AND changes()=1'),
      c.env.DB.prepare('INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at,idempotency_key,provider_mode) SELECT ?,?,?,(SELECT CAST(next_value-1 AS TEXT) FROM transaction_sequences WHERE id=1),?,?,?,?,\'pending\',?,?,?,\'production\' WHERE changes()=1')
        .bind(transactionId, member.id, productId, destination, quote.cost, quote.selling, quote.selling - quote.cost, now, now, idempotencyKey),
      c.env.DB.prepare('INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) SELECT ?,?,?,\"debit\",\"transaction_purchase\",?,\"Pembelian produk melalui Digiflazz API\",? WHERE changes()=1')
        .bind(debitId, member.id, -quote.selling, transactionId, now)
    ]);
  } catch {
    const duplicate = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE user_id=? AND idempotency_key=?')
      .bind(member.id, idempotencyKey).first<any>();
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(duplicate) });
    return c.json({ error: 'Transaksi tidak dapat dibuat. Silakan coba kembali.' }, 409);
  }
  if (reserved.length !== 4 || reserved.some(r => Number(r?.meta?.changes || 0) !== 1)) {
    const duplicate = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE user_id=? AND idempotency_key=?')
      .bind(member.id, idempotencyKey).first<any>();
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(duplicate) });
    return c.json({ error: 'Saldo tidak mencukupi atau wallet tidak tersedia.' }, 409);
  }

  const allocatedRef = await c.env.DB.prepare('SELECT provider_ref FROM transactions WHERE id=?').bind(transactionId).first<any>();
  const idtrx = String(allocatedRef?.provider_ref || '');
  if (!idtrx) return c.json({ error: 'Nomor transaksi gagal dibuat. Hubungi admin sebelum mencoba ulang.' }, 503);

  const started = Date.now();
  let outcome: any = null;
  try {
    outcome = await requestDigiflazzPrepaid(credentials, String(quote.product.provider_sku), destination, idtrx, c.env);
    await logDigiflazzRequest(c.env.DB, idtrx, outcome.httpStatus, outcome.raw, Date.now() - started);
    if (outcome.parsed.status === 'success' || outcome.parsed.status === 'failed') {
      await settleTransaction(c.env.DB, transactionId, outcome.parsed.status, outcome.parsed.serialNumber, outcome.parsed.message, 'digiflazz_response', c.env);
      if (outcome.parsed.status === 'failed') {
        try {
          await markDigiflazzProductFailure(c.env.DB, String(quote.product.provider_sku), outcome.parsed.data?.rc);
        } catch (healthError) {
          console.error('DIGIFLAZZ_PRODUCT_HEALTH_RECORD_ERROR', healthError instanceof Error ? healthError.message : String(healthError));
        }
      }
    } else {
      // Keep the wallet reserved, but expose the actual provider response instead of implying acceptance.
      await c.env.DB.prepare('UPDATE transactions SET provider_message=?,updated_at=? WHERE id=? AND status="pending"')
        .bind(('Respons Digiflazz belum terminal: ' + outcome.parsed.message).slice(0, 1000), new Date().toISOString(), transactionId).run();
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Network error';
    await logDigiflazzRequest(c.env.DB, idtrx, 0, 'NETWORK_OR_TIMEOUT: ' + message, Date.now() - started);
    await c.env.DB.prepare('UPDATE transactions SET provider_message=?,updated_at=? WHERE id=? AND status="pending"')
      .bind(('Request ke Digiflazz tidak terkonfirmasi: ' + message).slice(0, 1000), new Date().toISOString(), transactionId).run();
  }
  const saved = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,serial_number,provider_message,created_at FROM transactions WHERE id=?')
    .bind(transactionId).first<any>();
  return c.json({
    ok: true,
    transaction: memberSafeTransaction(saved),
    message: saved?.status === 'success' ? 'Transaksi berhasil.' :
      saved?.status === 'failed' ? 'Transaksi gagal; saldo telah dikembalikan.' :
      'Transaksi sedang diproses atau menunggu konfirmasi. Jangan membuat transaksi baru untuk pesanan yang sama.'
  }, 201);
});

routes.post('/transactions/:id/check', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const tx = await c.env.DB.prepare('SELECT t.*,p.provider_sku FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.id=? AND t.user_id=?')
    .bind(c.req.param('id'), member.id).first<any>();
  if (!tx) return c.json({ error: 'Transaksi tidak ditemukan.' }, 404);
  if (tx.status !== 'pending') return c.json({ ok: true, status: tx.status, transaction: memberSafeTransaction(tx) });
  const age = Date.now() - Date.parse(tx.created_at);
  if (!Number.isFinite(age) || age > 90 * 86400000)
    return c.json({ error: 'Pengecekan transaksi lebih dari 90 hari dibatalkan untuk mencegah transaksi baru.' }, 410);
  const previous = await c.env.DB.prepare('SELECT created_at FROM provider_request_logs WHERE provider IN (?,?) AND request_ref=? ORDER BY created_at DESC LIMIT 1')
    .bind('digiflazz-api', 'digiflazz-api', tx.provider_ref).first<any>();
  if (previous && Date.now() - Date.parse(previous.created_at) < 60000)
    return c.json({ error: 'Tunggu minimal 1 menit sebelum mengecek status transaksi yang sama.' }, 429);
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);
  const started = Date.now();
  try {
    const outcome = await requestDigiflazzPrepaid(credentials, String(tx.provider_sku || ''), String(tx.destination), String(tx.provider_ref), c.env);
    await logDigiflazzRequest(c.env.DB, String(tx.provider_ref), outcome.httpStatus, outcome.raw, Date.now() - started);
    if (outcome.parsed.status === 'success' || outcome.parsed.status === 'failed')
      await settleTransaction(c.env.DB, tx.id, outcome.parsed.status, outcome.parsed.serialNumber, outcome.parsed.message, 'digiflazz_response', c.env);
  } catch (e) {
    await logDigiflazzRequest(c.env.DB, String(tx.provider_ref), 0, 'STATUS_CHECK_NETWORK_ERROR', Date.now() - started);
    return c.json({ ok: false, status: 'pending', message: 'Pengecekan API gagal dijangkau. Saldo tetap ditahan sampai status terverifikasi.' }, 502);
  }
  const latest = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,serial_number,provider_message,created_at FROM transactions WHERE id=?')
    .bind(tx.id).first<any>();
  return c.json({ ok: true, transaction: memberSafeTransaction(latest) });
});




routes.post('/postpaid/inquiry', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  if (!(await productionGate(c.env.DB))) return c.json({ error: 'Inquiry Production belum dibuka. Koneksi Digiflazz API Production harus siap terlebih dahulu.' }, 503);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const productId = String(body.product_id || '').trim();
  const destination = String(body.destination || '').trim();
  const idempotencyKey = safeIdempotencyKey(body.idempotency_key);
  if (!productId || destination.length < 5 || destination.length > 80 ||
      !/^[0-9A-Za-z,.-]+$/.test(destination) || !idempotencyKey)
    return c.json({ error: 'Produk, nomor pelanggan, dan idempotency_key valid wajib diisi.' }, 400);

  const existing = await c.env.DB.prepare('SELECT id,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,member_profit,provider_message,bill_period,tariff,expires_at,created_at FROM postpaid_inquiries WHERE user_id=? AND idempotency_key=?')
    .bind(member.id, idempotencyKey).first<any>();
  if (existing) return c.json({ ok: true, duplicate: true, inquiry: existing });

  let quote: any;
  try { quote = await memberQuote(c.env.DB, member.id, productId); }
  catch (e) { return c.json({ error: e instanceof Error ? e.message : 'Produk tidak tersedia.' }, 400); }
  if (String(quote.product.product_type || '').toLowerCase() !== 'postpaid')
    return c.json({ error: 'Produk ini bukan produk pascabayar.' }, 400);

  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);

  const inquiryId = crypto.randomUUID();
  const inquiryRef = 'NCI' + crypto.randomUUID().replaceAll('-', '').toUpperCase();
  const nowDate = new Date(), now = nowDate.toISOString(), expiresAt = jakartaDayExpiry(nowDate);
  const started = Date.now();
  let raw = '', parsed: ReturnType<typeof parseDigiflazzInquiry>;
  let httpStatus = 0;
  try {
    const response = await requestDigiflazzPostpaid(credentials, String(quote.product.provider_sku), destination, inquiryRef, 'inq-pasca', c.env);
    raw = response.raw; httpStatus = response.httpStatus;
    parsed = confirmedDigiflazzInquiry(httpStatus, raw);
  } catch (e) {
    raw = 'NETWORK_OR_TIMEOUT: ' + (e instanceof Error ? e.message : 'Network error');
    parsed = { status: 'unknown', customerName: null, billAmount: null, adminFee: null, totalAmount: null, providerCost: null, billPeriod: null, tariff: null, serialNumber: null, message: raw, data: null };
  }
  await logDigiflazzRequest(c.env.DB, inquiryRef, httpStatus, raw, Date.now() - started);
  const markup = Math.max(0, Number(quote.selling) - Number(quote.cost));
  const customerAmount = parsed.status === 'success' && parsed.providerCost !== null && parsed.totalAmount !== null
    ? parsed.totalAmount + markup : null;
  const result = await c.env.DB.prepare(`INSERT INTO postpaid_inquiries(
    id,user_id,product_id,provider_sku,destination,idempotency_key,inquiry_ref,status,customer_name,
    bill_amount,admin_fee,total_amount,provider_cost,customer_amount,member_profit,provider_message,
    bill_period,tariff,raw_response,expires_at,created_at,updated_at
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
    inquiryId, member.id, productId, String(quote.product.provider_sku), destination, idempotencyKey,
    inquiryRef, parsed.status, parsed.customerName, parsed.billAmount, parsed.adminFee,
    parsed.totalAmount, parsed.providerCost, customerAmount, markup, parsed.message,
    parsed.billPeriod, parsed.tariff, raw.slice(0,4000),
    parsed.status === 'success' ? expiresAt : null, now, now
  ).run();
  if (!result.meta.changes) return c.json({ error: 'Hasil inquiry tidak dapat disimpan.' }, 503);
  const inquiry = await c.env.DB.prepare('SELECT id,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,member_profit,provider_message,bill_period,tariff,expires_at,created_at FROM postpaid_inquiries WHERE id=?')
    .bind(inquiryId).first<any>();
  return c.json({
    ok: parsed.status === 'success',
    inquiry,
    message: parsed.status === 'success' ? 'Tagihan ditemukan. Periksa rincian sebelum membayar.' :
      parsed.status === 'failed' ? 'Tagihan tidak ditemukan atau ditolak provider.' :
      'Inquiry belum terkonfirmasi. Jangan lakukan pembayaran sebelum status tagihan sukses.'
  }, 200);
});

routes.get('/postpaid/inquiries/:id', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const inquiry = await c.env.DB.prepare('SELECT id,product_id,destination,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,member_profit,provider_message,bill_period,tariff,expires_at,paid_transaction_id,created_at FROM postpaid_inquiries WHERE id=? AND user_id=?')
    .bind(c.req.param('id'), member.id).first<any>();
  if (!inquiry) return c.json({ error: 'Data inquiry tidak ditemukan.' }, 404);
  return c.json({ inquiry });
});


routes.post('/postpaid/inquiries/:id/check', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const inquiry = await c.env.DB.prepare('SELECT * FROM postpaid_inquiries WHERE id=? AND user_id=?')
    .bind(c.req.param('id'), member.id).first<any>();
  if (!inquiry) return c.json({ error: 'Data inquiry tidak ditemukan.' }, 404);
  if (inquiry.status === 'success' || inquiry.status === 'paid' || inquiry.status === 'failed')
    return c.json({ ok: true, inquiry: {
      id: inquiry.id, status: inquiry.status, customer_name: inquiry.customer_name,
      bill_amount: inquiry.bill_amount, admin_fee: inquiry.admin_fee, total_amount: inquiry.total_amount,
      customer_amount: inquiry.customer_amount, member_profit: inquiry.member_profit,
      provider_message: inquiry.provider_message, bill_period: inquiry.bill_period, tariff: inquiry.tariff,
      expires_at: inquiry.expires_at
    }});
  const age = Date.now() - Date.parse(inquiry.created_at);
  if (!Number.isFinite(age) || age > 90 * 86400000)
    return c.json({ error: 'Pengecekan inquiry lebih dari 90 hari dibatalkan.' }, 410);
  const previous = await c.env.DB.prepare('SELECT created_at FROM provider_request_logs WHERE provider IN (?,?) AND request_ref=? ORDER BY created_at DESC LIMIT 1')
    .bind('digiflazz-api', 'digiflazz-api', inquiry.inquiry_ref).first<any>();
  if (previous && Date.now() - Date.parse(previous.created_at) < 60000)
    return c.json({ error: 'Tunggu minimal 1 menit sebelum mengecek ulang tagihan.' }, 429);
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);
  const started = Date.now();
  let raw = '', httpStatus = 0;
  let parsed: ReturnType<typeof parseDigiflazzInquiry>;
  try {
    const response = await requestDigiflazzPostpaid(credentials, String(inquiry.provider_sku), String(inquiry.destination), String(inquiry.inquiry_ref), 'inq-pasca', c.env);
    raw = response.raw; httpStatus = response.httpStatus; parsed = confirmedDigiflazzInquiry(httpStatus, raw);
  } catch (e) {
    raw = 'INQUIRY_CHECK_NETWORK_ERROR: ' + (e instanceof Error ? e.message : 'Network error');
    parsed = { status: 'unknown', customerName: null, billAmount: null, adminFee: null, totalAmount: null, providerCost: null, billPeriod: null, tariff: null, serialNumber: null, message: raw, data: null };
  }
  await logDigiflazzRequest(c.env.DB, String(inquiry.inquiry_ref), httpStatus, raw, Date.now() - started);
  let markup: number;
  if (inquiry.member_profit !== null && inquiry.member_profit !== undefined) {
    markup = Number(inquiry.member_profit);
  } else if (inquiry.customer_amount !== null && inquiry.customer_amount !== undefined &&
             inquiry.total_amount !== null && inquiry.total_amount !== undefined) {
    markup = Math.max(0, Number(inquiry.customer_amount) - Number(inquiry.total_amount));
  } else {
    const quote = await memberQuote(c.env.DB, member.id, String(inquiry.product_id));
    markup = Math.max(0, Number(quote.selling) - Number(quote.cost));
  }
  if (!Number.isSafeInteger(markup) || markup < 0)
    return c.json({ error: 'Snapshot keuntungan inquiry tidak valid. Silakan buat inquiry baru.' }, 409);
  const customerAmount = parsed.status === 'success' && parsed.totalAmount !== null
    ? parsed.totalAmount + markup : null;
  const expiresAt = parsed.status === 'success' ? jakartaDayExpiry(new Date()) : null;
  await c.env.DB.prepare(`UPDATE postpaid_inquiries SET status=?,customer_name=?,bill_amount=?,admin_fee=?,total_amount=?,provider_cost=?,customer_amount=?,provider_message=?,bill_period=?,tariff=?,raw_response=?,expires_at=?,updated_at=?
    WHERE id=? AND user_id=? AND status IN ('pending','unknown') AND paid_transaction_id IS NULL`)
    .bind(parsed.status, parsed.customerName, parsed.billAmount, parsed.adminFee, parsed.totalAmount,
      parsed.providerCost, customerAmount, parsed.message, parsed.billPeriod, parsed.tariff,
      raw.slice(0,4000), expiresAt, new Date().toISOString(), inquiry.id, member.id).run();
  const latest = await c.env.DB.prepare('SELECT id,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,member_profit,provider_message,bill_period,tariff,expires_at,created_at FROM postpaid_inquiries WHERE id=?')
    .bind(inquiry.id).first<any>();
  return c.json({ ok: latest?.status === 'success', inquiry: latest });
});

routes.post('/postpaid/inquiries/:id/pay', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  if (!(await productionGate(c.env.DB))) return c.json({ error: 'Pembayaran Production belum dibuka. Koneksi Digiflazz API Production harus siap terlebih dahulu.' }, 503);
  const inquiry = await c.env.DB.prepare('SELECT * FROM postpaid_inquiries WHERE id=? AND user_id=?')
    .bind(c.req.param('id'), member.id).first<any>();
  if (!inquiry) return c.json({ error: 'Data inquiry tidak ditemukan.' }, 404);
  if (inquiry.paid_transaction_id) {
    const old = await c.env.DB.prepare('SELECT t.id,t.status,t.provider_ref,t.selling_price,t.serial_number,t.provider_message,t.created_at,pi.customer_name,pi.bill_amount,pi.admin_fee,pi.total_amount,pi.customer_amount,pi.bill_period,pi.tariff,pi.inquiry_ref,pi.raw_response postpaid_raw_response FROM transactions t LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id WHERE t.id=? AND t.user_id=?')
      .bind(inquiry.paid_transaction_id, member.id).first<any>();
    return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(old) });
  }
  const gatedProduct = await c.env.DB.prepare('SELECT requires_identity_verification FROM products WHERE id=?').bind(inquiry.product_id).first<any>();
  if (Number(gatedProduct?.requires_identity_verification || 0) === 1) {
    const verification = await c.env.DB.prepare('SELECT status FROM member_identity_verifications WHERE user_id=?').bind(member.id).first<{status:string}>();
    if (verification?.status !== 'approved') return c.json({ error: 'Produk e-wallet ini hanya dapat dibeli oleh member Premium. Silakan verifikasi identitas terlebih dahulu.' }, 403);
  }
  if (inquiry.status !== 'success' || !inquiry.expires_at || Date.parse(inquiry.expires_at) <= Date.now())
    return c.json({ error: 'Tagihan belum valid atau sudah kedaluwarsa. Silakan lakukan inquiry ulang.' }, 409);
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);

  const txId = crypto.randomUUID();
  const idempotencyKey = 'POSTPAID_' + inquiry.id.replaceAll('-', '');
  const now = new Date().toISOString(), amount = Number(inquiry.customer_amount), cost = Number(inquiry.provider_cost);
  if (!Number.isSafeInteger(amount) || amount < Number(inquiry.total_amount) || !Number.isSafeInteger(cost) || cost < 0)
    return c.json({ error: 'Nominal tagihan tersimpan tidak valid. Pembayaran dibatalkan.' }, 409);

  let reserved: any[];
  try {
    reserved = await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE wallets SET balance=balance-?,updated_at=? WHERE user_id=? AND balance>=?
        AND EXISTS(SELECT 1 FROM postpaid_inquiries WHERE id=? AND user_id=? AND status='success' AND paid_transaction_id IS NULL AND expires_at>?)
        AND NOT EXISTS(SELECT 1 FROM transactions WHERE idempotency_key=?)`)
        .bind(amount, now, member.id, amount, inquiry.id, member.id, now, idempotencyKey),
      c.env.DB.prepare('UPDATE transaction_sequences SET next_value=next_value+1 WHERE id=1 AND changes()=1'),
      c.env.DB.prepare(`INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at,idempotency_key,provider_mode)
        SELECT ?,?,?,(SELECT CAST(next_value-1 AS TEXT) FROM transaction_sequences WHERE id=1),?,?,?,?, 'pending',?,?,?,'production' WHERE changes()=1`)
        .bind(txId, member.id, inquiry.product_id, inquiry.destination, cost, amount, amount - cost, now, now, idempotencyKey),
      c.env.DB.prepare(`INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at)
        SELECT ?,?,?,'debit','transaction_purchase',?,'Pembayaran tagihan pascabayar melalui Digiflazz API',? WHERE changes()=1`)
        .bind(crypto.randomUUID(), member.id, -amount, txId, now),
      c.env.DB.prepare(`UPDATE postpaid_inquiries SET status='paid',paid_transaction_id=?,updated_at=?
        WHERE id=? AND user_id=? AND status='success' AND paid_transaction_id IS NULL AND expires_at>? AND changes()=1`)
        .bind(txId, now, inquiry.id, member.id, now)
    ]);
  } catch {
    const duplicate = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE idempotency_key=?')
      .bind(idempotencyKey).first<any>();
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(duplicate) });
    return c.json({ error: 'Pembayaran tidak dapat dibuat. Coba periksa saldo atau status tagihan.' }, 409);
  }
  if (reserved.length !== 5 || reserved.some(r => Number(r?.meta?.changes || 0) !== 1)) {
    const duplicate = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE idempotency_key=?')
      .bind(idempotencyKey).first<any>();
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(duplicate) });
    return c.json({ error: 'Saldo tidak cukup atau tagihan sudah digunakan/kedaluwarsa.' }, 409);
  }

  const allocatedPayRef = await c.env.DB.prepare('SELECT provider_ref FROM transactions WHERE id=?').bind(txId).first<any>();
  const payRef = String(allocatedPayRef?.provider_ref || '');
  if (!payRef) return c.json({ error: 'Nomor transaksi pembayaran gagal dibuat. Hubungi admin.' }, 503);

  const started = Date.now();
  let raw = '', httpStatus = 0;
  let payment: ReturnType<typeof parseDigiflazzPayment> = { status: 'unknown', serialNumber: null, message: 'Pembayaran belum terkonfirmasi.', data: null };
  try {
    const response = await requestDigiflazzPostpaid(credentials, String(inquiry.provider_sku), String(inquiry.destination), String(inquiry.inquiry_ref), 'pay-pasca', c.env);
    raw = response.raw; httpStatus = response.httpStatus;
    payment = confirmedDigiflazzPayment(httpStatus, raw);
  } catch (e) {
    raw = 'NETWORK_OR_TIMEOUT: ' + (e instanceof Error ? e.message : 'Network error');
    payment = { status: 'unknown', serialNumber: null, message: raw, data: null };
  }
  await logDigiflazzRequest(c.env.DB, String(inquiry.inquiry_ref), httpStatus, raw, Date.now() - started);
  const confirmedCustomerName = digiflazzPostpaidCustomerName(raw);
  if (confirmedCustomerName) {
    await c.env.DB.prepare('UPDATE postpaid_inquiries SET customer_name=?,updated_at=? WHERE id=? AND user_id=? AND paid_transaction_id=?')
      .bind(confirmedCustomerName, new Date().toISOString(), inquiry.id, member.id, txId).run();
  }
  if (payment.status === 'success' || payment.status === 'failed')
    await settleTransaction(c.env.DB, txId, payment.status, payment.serialNumber, payment.message, 'digiflazz_response', c.env);
  const priorReceipt = postpaidReceiptFields(inquiry.raw_response);
  const latestReceipt = postpaidReceiptFields(raw);
  const mergedReceipt = [...priorReceipt];
  for (const item of latestReceipt) {
    const at = mergedReceipt.findIndex(old => old.key === item.key);
    if (at >= 0) mergedReceipt[at] = item;
    else mergedReceipt.push(item);
  }
  await c.env.DB.prepare('UPDATE postpaid_inquiries SET raw_response=?,updated_at=? WHERE id=? AND user_id=? AND paid_transaction_id=?')
    .bind(JSON.stringify({ receipt_fields: mergedReceipt }), new Date().toISOString(), inquiry.id, member.id, txId).run();
  const saved = await c.env.DB.prepare('SELECT t.id,t.status,t.provider_ref,t.selling_price,t.serial_number,t.provider_message,t.created_at,pi.customer_name,pi.bill_amount,pi.admin_fee,pi.total_amount,pi.customer_amount,pi.bill_period,pi.tariff,pi.inquiry_ref,pi.raw_response postpaid_raw_response FROM transactions t LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id WHERE t.id=?')
    .bind(txId).first<any>();
  return c.json({
    ok: true, transaction: memberSafeTransaction(saved),
    message: saved?.status === 'success' ? 'Pembayaran tagihan berhasil.' :
      saved?.status === 'failed' ? 'Pembayaran gagal; saldo dikembalikan.' :
      'Pembayaran menunggu konfirmasi. Jangan mengirim pembayaran ulang dengan tagihan baru.'
  }, 201);
});

routes.post('/postpaid/transactions/:id/check', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const tx = await c.env.DB.prepare("SELECT t.*,p.provider_sku,pi.inquiry_ref,pi.customer_name,pi.bill_amount,pi.admin_fee,pi.total_amount,pi.customer_amount,pi.bill_period,pi.tariff FROM transactions t JOIN products p ON p.id=t.product_id LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id WHERE t.id=? AND t.user_id=? AND t.provider_mode=? AND lower(p.product_type)='postpaid'")
    .bind(c.req.param('id'), member.id, 'production').first<any>();
  if (!tx) return c.json({ error: 'Transaksi pascabayar tidak ditemukan.' }, 404);
  if (tx.status !== 'pending') return c.json({ ok: true, transaction: memberSafeTransaction(tx) });
  const age = Date.now() - Date.parse(tx.created_at);
  if (!Number.isFinite(age) || age > 90 * 86400000) return c.json({ error: 'Cek status lebih dari 90 hari dibatalkan.' }, 410);
  const previous = await c.env.DB.prepare('SELECT created_at FROM provider_request_logs WHERE provider IN (?,?) AND request_ref=? ORDER BY created_at DESC LIMIT 1')
    .bind('digiflazz-api', 'digiflazz-api', String(tx.inquiry_ref || tx.provider_ref)).first<any>();
  if (previous && Date.now() - Date.parse(previous.created_at) < 60000)
    return c.json({ error: 'Tunggu minimal 1 menit sebelum cek status pembayaran.' }, 429);
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);
  const started = Date.now();
  try {
    const response = await requestDigiflazzPostpaidStatus(credentials, String(tx.provider_sku), String(tx.destination), String(tx.inquiry_ref || tx.provider_ref), c.env);
    await logDigiflazzRequest(c.env.DB, String(tx.inquiry_ref || tx.provider_ref), response.httpStatus, response.raw, Date.now() - started);
    const parsed = confirmedDigiflazzPayment(response.httpStatus, response.raw);
    const statusReceipt = postpaidReceiptFields(response.raw);
    if (statusReceipt.length) {
      const prior = postpaidReceiptFields(tx.postpaid_raw_response);
      const merged = [...prior];
      for (const item of statusReceipt) {
        const at = merged.findIndex(old => old.key === item.key);
        if (at >= 0) merged[at] = item;
        else merged.push(item);
      }
      await c.env.DB.prepare('UPDATE postpaid_inquiries SET raw_response=?,updated_at=? WHERE paid_transaction_id=? AND user_id=?')
        .bind(JSON.stringify({ receipt_fields: merged }), new Date().toISOString(), tx.id, member.id).run();
    }
    const confirmedCustomerName = digiflazzPostpaidCustomerName(response.raw);
    if (confirmedCustomerName) {
      await c.env.DB.prepare('UPDATE postpaid_inquiries SET customer_name=?,updated_at=? WHERE paid_transaction_id=? AND user_id=?')
        .bind(confirmedCustomerName, new Date().toISOString(), tx.id, member.id).run();
    }
    if (parsed.status === 'success' || parsed.status === 'failed')
      await settleTransaction(c.env.DB, tx.id, parsed.status, parsed.serialNumber, parsed.message, 'digiflazz_response', c.env);
  } catch (e) {
    await logDigiflazzRequest(c.env.DB, String(tx.inquiry_ref || tx.provider_ref), 0, 'STATUS_CHECK_NETWORK_ERROR', Date.now() - started);
    return c.json({ ok: false, status: 'pending', message: 'Status belum dapat diverifikasi. Saldo tetap ditahan.' }, 502);
  }
  const latest = await c.env.DB.prepare('SELECT t.id,t.status,t.provider_ref,t.selling_price,t.serial_number,t.provider_message,t.created_at,pi.customer_name,pi.bill_amount,pi.admin_fee,pi.total_amount,pi.customer_amount,pi.bill_period,pi.tariff,pi.inquiry_ref,pi.raw_response postpaid_raw_response FROM transactions t LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id WHERE t.id=?')
    .bind(tx.id).first<any>();
  return c.json({ ok: true, transaction: memberSafeTransaction(latest) });
});


/** Member customer service chat. Every query is scoped to the authenticated member. */
routes.get('/support/tickets', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(`
    SELECT t.id,t.subject,t.status,t.created_at,t.updated_at,
      (SELECT m.message FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_message,
      (SELECT m.created_at FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_message_at
    FROM support_tickets t WHERE t.user_id=? ORDER BY t.updated_at DESC LIMIT 100
  `).bind(member.id).all();
  return c.json({ items: rows.results || [] });
});

routes.post('/support/tickets', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const subject = String(body.subject || 'Bantuan NcPulsa').trim().slice(0, 120);
  const message = String(body.message || '').trim();
  if (subject.length < 3 || message.length < 1 || message.length > 5000)
    return c.json({ error: 'Judul minimal 3 karakter dan pesan wajib 1-5000 karakter.' }, 400);
  const id = crypto.randomUUID(), messageId = crypto.randomUUID(), now = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO support_tickets(id,user_id,subject,status,created_at,updated_at) VALUES(?,?,?,\'new\',?,?)').bind(id, member.id, subject, now, now),
    c.env.DB.prepare('INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message,created_at) VALUES(?,?,\'member\',?,?,?)').bind(messageId, id, member.id, message, now)
  ]);
  c.executionCtx.waitUntil(maybeGeminiSupportReply(c.env,id));
  return c.json({ id, message_id: messageId }, 201);
});

routes.get('/support/tickets/:id/messages', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const ticket = await c.env.DB.prepare('SELECT id FROM support_tickets WHERE id=? AND user_id=?')
    .bind(c.req.param('id'), member.id).first();
  if (!ticket) return c.json({ error: 'Percakapan tidak ditemukan.' }, 404);
  const rows = await c.env.DB.prepare('SELECT id,sender_type,sender_id,message,attachment_key,created_at FROM support_messages WHERE ticket_id=? ORDER BY created_at ASC')
    .bind(c.req.param('id')).all();
  return c.json({ items: rows.results || [] });
});

routes.post('/support/tickets/:id/messages', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const ticketId = c.req.param('id');
  const ticket = await c.env.DB.prepare('SELECT id,status FROM support_tickets WHERE id=? AND user_id=?')
    .bind(ticketId, member.id).first<any>();
  if (!ticket) return c.json({ error: 'Percakapan tidak ditemukan.' }, 404);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const message = String(body.message || '').trim();
  if (message.length < 1 || message.length > 5000)
    return c.json({ error: 'Pesan wajib 1-5000 karakter.' }, 400);
  const id = crypto.randomUUID(), now = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message,created_at) VALUES(?,?,\'member\',?,?,?)').bind(id, ticketId, member.id, message, now),
    c.env.DB.prepare("UPDATE support_tickets SET status='new',updated_at=? WHERE id=?").bind(now, ticketId)
  ]);
  c.executionCtx.waitUntil(maybeGeminiSupportReply(c.env,ticketId));
  return c.json({ id }, 201);
});

export default routes;
).test(key);
  if (!validKey(ktpKey) || !validKey(selfieKey) || ktpKey === selfieKey) {
    return c.json({ error: 'Berkas foto verifikasi tidak valid. Silakan ambil foto kembali.' }, 400);
  }
  const existing = await c.env.DB.prepare('SELECT status FROM member_identity_verifications WHERE user_id=?')
    .bind(member.id).first<{status:string}>();
  if (existing?.status === 'pending') return c.json({ error: 'Pengajuan identitas Anda masih menunggu pemeriksaan admin.' }, 409);
  if (existing?.status === 'approved') return c.json({ error: 'Identitas akun ini sudah disetujui sebagai Premium.' }, 409);
  let hashed: {hash:string;last4:string};
  try {
    hashed = await hashIdentityNIK(body?.nik, String(c.env.IDENTITY_NIK_HMAC_SECRET || ''));
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : 'NIK tidak valid.' }, 400);
  }
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  try {
    await c.env.DB.prepare(`INSERT INTO member_identity_verifications
      (id,user_id,nik_hash,nik_last4,status,capture_object_key,selfie_object_key,submitted_at,reviewed_at,reviewed_by,review_note,created_at,updated_at)
      VALUES(?,?,?,?,'pending',?,?,?,NULL,NULL,NULL,?,?)
      ON CONFLICT(user_id) DO UPDATE SET
        nik_hash=excluded.nik_hash,nik_last4=excluded.nik_last4,status='pending',
        capture_object_key=excluded.capture_object_key,selfie_object_key=excluded.selfie_object_key,
        submitted_at=excluded.submitted_at,reviewed_at=NULL,reviewed_by=NULL,review_note=NULL,updated_at=excluded.updated_at
      WHERE member_identity_verifications.status='rejected'`)
      .bind(id, member.id, hashed.hash, hashed.last4, ktpKey, selfieKey, now, now, now).run();
  } catch (error) {
    const message = String(error instanceof Error ? error.message : error);
    if (/unique|constraint/i.test(message)) {
      return c.json({ error: 'NIK ini sudah terdaftar pada akun NcPulsa lain. Satu NIK hanya dapat digunakan untuk satu akun.' }, 409);
    }
    console.error('IDENTITY_SUBMISSION_FAILED', 'database_write_failed');
    return c.json({ error: 'Pengajuan belum dapat disimpan. Silakan coba kembali.' }, 500);
  }
  return c.json({ status: 'pending', message: 'Pengajuan identitas berhasil dikirim dan menunggu pemeriksaan admin.' });
});

// Status verifikasi identitas terpisah dari level reseller/agen.
routes.get('/identity-verification', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const row = await c.env.DB.prepare('SELECT status,nik_last4,submitted_at,reviewed_at,review_note FROM member_identity_verifications WHERE user_id=?')
    .bind(member.id).first<any>();
  return c.json({ status: row?.status || 'not_submitted', premium: row?.status === 'approved',
    nik_last4: row?.nik_last4 || null, submitted_at: row?.submitted_at || null,
    reviewed_at: row?.reviewed_at || null, review_note: row?.review_note || null });
});

async function memberReferralCode(db: D1Database, memberId: string): Promise<string> {
  const current = await db.prepare('SELECT referral_code FROM users WHERE id=?').bind(memberId).first<{ referral_code: string | null }>();
  if (current?.referral_code) return current.referral_code;
  for (let attempt = 0; attempt < 100; attempt++) {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    const candidate = String(100000 + (bytes[0] % 900000));
    try {
      await db.prepare('UPDATE users SET referral_code=? WHERE id=? AND referral_code IS NULL AND NOT EXISTS(SELECT 1 FROM users WHERE referral_code=?)')
        .bind(candidate, memberId, candidate).run();
    } catch {
      // A concurrent request may have claimed this unique code; try another.
      continue;
    }
    const assigned = await db.prepare('SELECT referral_code FROM users WHERE id=?').bind(memberId).first<{ referral_code: string | null }>();
    if (assigned?.referral_code) return assigned.referral_code;
  }
  throw new Error('Kode referral belum dapat dibuat. Silakan coba kembali.');
}

routes.get('/referral', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const [downlines, totals, withdrawals, commissionRows] = await Promise.all([
    c.env.DB.prepare('SELECT id,username,name,level,created_at FROM users WHERE upline_id=? ORDER BY created_at DESC LIMIT 100').bind(member.id).all<any>(),
    c.env.DB.prepare('SELECT (SELECT COUNT(*) FROM users WHERE upline_id=?) downline_count,(SELECT COALESCE(SUM(amount),0) FROM commissions WHERE user_id=? AND status="approved") commission_total,(SELECT COALESCE(SUM(amount),0) FROM commission_withdrawals WHERE user_id=? AND status<>"rejected") withdrawal_total').bind(member.id,member.id,member.id).first<any>(),
    c.env.DB.prepare('SELECT id,amount,status,admin_note,created_at,reviewed_at FROM commission_withdrawals WHERE user_id=? ORDER BY created_at DESC LIMIT 30').bind(member.id).all<any>(),
    c.env.DB.prepare('SELECT cm.id,cm.amount,cm.status,cm.created_at,t.destination,p.name product_name FROM commissions cm LEFT JOIN transactions t ON t.id=cm.transaction_id LEFT JOIN products p ON p.id=t.product_id WHERE cm.user_id=? ORDER BY cm.created_at DESC LIMIT 30').bind(member.id).all<any>()
  ]);
  const commissionTotal = Number(totals?.commission_total || 0);
  const withdrawalTotal = Number(totals?.withdrawal_total || 0);
  return c.json({
    code: await memberReferralCode(c.env.DB, member.id),
    downline_count: Number(totals?.downline_count || 0),
    commission_total: commissionTotal,
    withdrawal_total: withdrawalTotal,
    available_commission: Math.max(0, commissionTotal - withdrawalTotal),
    downlines: downlines.results || [],
    commissions: commissionRows.results || [],
    withdrawals: withdrawals.results || []
  });
});

routes.post('/referral/withdrawals', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = await c.req.json<any>().catch(() => ({}));
  const amount = Math.trunc(Number(body.amount));
  if (!Number.isSafeInteger(amount) || amount < 10000) return c.json({ error: 'Minimal penarikan komisi Rp10.000.' }, 400);
  const id = crypto.randomUUID(), now = new Date().toISOString();
  const created = await c.env.DB.prepare('INSERT INTO commission_withdrawals(id,user_id,amount,status,created_at) SELECT ?,?,?,"pending",? WHERE ? <= (SELECT COALESCE(SUM(amount),0) FROM commissions WHERE user_id=? AND status="approved") - (SELECT COALESCE(SUM(amount),0) FROM commission_withdrawals WHERE user_id=? AND status<>"rejected")')
    .bind(id, member.id, amount, now, amount, member.id, member.id).run();
  if (!created.meta.changes) return c.json({ error: 'Saldo komisi tidak mencukupi atau permintaan tidak dapat dibuat.' }, 409);
  return c.json({ id, status: 'pending' }, 201);
});

routes.get('/pricing-settings', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const row = await c.env.DB.prepare('SELECT prepaid_profit,postpaid_profit,updated_at FROM member_pricing_settings WHERE user_id=?')
    .bind(member.id).first<any>();
  return c.json({
    prepaid_profit: row?.prepaid_profit == null ? null : Number(row.prepaid_profit),
    postpaid_profit: row?.postpaid_profit == null ? null : Number(row.postpaid_profit),
    updated_at: row?.updated_at || null
  });
});

routes.put('/pricing-settings', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const prepaidProfit = Number(body.prepaid_profit);
  const postpaidProfit = Number(body.postpaid_profit);
  if (!Number.isSafeInteger(prepaidProfit) || prepaidProfit < 0 || prepaidProfit > 10000000 ||
      !Number.isSafeInteger(postpaidProfit) || postpaidProfit < 0 || postpaidProfit > 10000000) {
    return c.json({ error: 'Keuntungan prabayar dan pascabayar harus berupa angka Rp0 sampai Rp10.000.000.' }, 400);
  }
  const now = new Date().toISOString();
  await c.env.DB.prepare(`INSERT INTO member_pricing_settings(user_id,prepaid_profit,postpaid_profit,updated_at)
    VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET
    prepaid_profit=excluded.prepaid_profit,postpaid_profit=excluded.postpaid_profit,updated_at=excluded.updated_at`)
    .bind(member.id, prepaidProfit, postpaidProfit, now).run();
  return c.json({ ok: true, prepaid_profit: prepaidProfit, postpaid_profit: postpaidProfit, updated_at: now });
});

routes.get('/dashboard', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const wallet = await c.env.DB.prepare('SELECT balance,updated_at FROM wallets WHERE user_id=?').bind(member.id).first<any>();
  const recent = await c.env.DB.prepare('SELECT t.id,t.destination,t.selling_price,t.status,t.serial_number,t.created_at,p.name product_name,p.product_type FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.user_id=? ORDER BY t.created_at DESC LIMIT 5').bind(member.id).all();
  return c.json({ member: safeMember(member), balance: Number(wallet?.balance || 0), balance_updated_at: wallet?.updated_at || null, recent_transactions: recent.results });
});



routes.post('/omni/code-status', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const status = String(body.status || '');
  if (!['success', 'failed'].includes(status)) return c.json({ error: 'Status kode Omni tidak valid.' }, 400);
  const title = status === 'success'
    ? 'Kode Telkomsel Omni berhasil terbaca'
    : 'Gagal mengambil kode Telkomsel Omni';
  const message = status === 'success'
    ? 'Kode pembayaran berhasil terbaca. NcPulsa sedang menyiapkan review pembayaran.'
    : 'Kode pembayaran tidak berhasil diambil. Pembayaran Omni tidak dapat dilanjutkan melalui NcPulsa.';
  const pushSent = await notifyMember(c.env, member.id, title, message, { event: 'omni_code_status', status });
  return c.json({ ok: true, push_sent: pushSent });
});

routes.post('/push-token', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const token = String(body.token || '').trim();
  const platform = String(body.platform || 'android');
  if (token.length < 20 || token.length > 4096 || !['android'].includes(platform))
    return c.json({ error: 'Token perangkat tidak valid.' }, 400);
  const now = new Date().toISOString();
  await c.env.DB.prepare(`INSERT INTO member_push_tokens(id,user_id,token,platform,created_at,updated_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id,platform=excluded.platform,updated_at=excluded.updated_at`)
    .bind(crypto.randomUUID(), member.id, token, platform, now, now).run();
  return c.json({ ok: true });
});

routes.delete('/push-token', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const token = String(body.token || '').trim();
  if (!token) return c.json({ error: 'Token perangkat wajib diisi.' }, 400);
  await c.env.DB.prepare('DELETE FROM member_push_tokens WHERE user_id=? AND token=?').bind(member.id, token).run();
  return c.json({ ok: true });
});

routes.get('/notifications', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare('SELECT id,title,message,channel,status,created_at,read_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50')
    .bind(member.id).all();
  return c.json({ items: rows.results });
});

// Broadcast announcements are separate from personal inbox notifications.
routes.get('/announcements', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare("SELECT id,title,message,created_at FROM notifications WHERE user_id IS NULL AND channel='push_broadcast' AND status='sent' ORDER BY created_at DESC LIMIT 3").all<any>();
  return c.json({ items: rows.results || [] });
});

routes.post('/notifications/:id/read', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const now = new Date().toISOString();
  const result = await c.env.DB.prepare('UPDATE notifications SET read_at=? WHERE id=? AND user_id=? AND read_at IS NULL')
    .bind(now, c.req.param('id'), member.id).run();
  return c.json({ ok: true, updated: Number(result.meta.changes || 0) === 1 });
});

routes.post('/pln/inquiry', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const customerNo = String(body.customer_no || '').replace(/\D/g, '');
  if (!/^\d{10,13}$/.test(customerNo)) return c.json({ error: 'Nomor meter/ID pelanggan PLN harus 10–13 angka.' }, 400);
  if (!(await productionGate(c.env.DB))) return c.json({ error: 'Inquiry PLN Production belum dibuka. Koneksi Digiflazz API Production harus siap terlebih dahulu.' }, 503);
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured) return c.json({ error: 'Koneksi Digiflazz belum dikonfigurasi.' }, 503);
  const started = Date.now();
  const ref = 'PLNCHK_' + crypto.randomUUID().replace(/-/g, '').slice(0, 24);
  try {
    const result = await requestDigiflazzPlnInquiry(credentials, customerNo, c.env);
    await logDigiflazzRequest(c.env.DB, ref, result.httpStatus, result.raw, Date.now() - started);
    if (result.parsed.status !== 'success' || !result.parsed.customerName || !result.parsed.segmentPower) {
      const message = result.parsed.message || 'Data pelanggan PLN tidak ditemukan.';
      return c.json({ error: result.parsed.status === 'failed' ? message : 'Data pelanggan belum dapat dipastikan. ' + message }, result.parsed.status === 'failed' ? 400 : 502);
    }
    return c.json({
      status: 'success',
      customer_no: result.parsed.customerNo,
      meter_no: result.parsed.meterNo,
      subscriber_id: result.parsed.subscriberId,
      customer_name: result.parsed.customerName,
      segment_power: result.parsed.segmentPower
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Inquiry PLN gagal.';
    await logDigiflazzRequest(c.env.DB, ref, 0, 'NETWORK_OR_TIMEOUT: ' + message, Date.now() - started);
    return c.json({ error: message }, 502);
  }
});

routes.get('/products/version', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);

  // Version is member-scoped because effective catalog prices can differ by
  // reseller level, member overrides, and personal profit settings. It contains
  // no prices or product data and is safe to poll before downloading the catalog.
  const state = await c.env.DB.prepare(`
    SELECT
      (SELECT COUNT(*) FROM products p JOIN categories cat ON cat.id=p.category_id
        WHERE p.status='active' AND p.provider_sku IS NOT NULL AND cat.status='active'
          AND (p.provider_active=1 OR EXISTS(SELECT 1 FROM provider_product_health h WHERE h.provider_sku=p.provider_sku))) AS product_count,
      (SELECT COUNT(*) FROM categories WHERE status='active') AS category_count,
      (SELECT COUNT(*) FROM price_rules) AS rule_count,
      COALESCE((SELECT MAX(updated_at) FROM products), '') AS products_updated,
      COALESCE((SELECT MAX(checked_at) FROM provider_product_health), '') AS health_updated,
      COALESCE((SELECT MAX(updated_at) FROM categories), '') AS categories_updated,
      COALESCE((SELECT MAX(updated_at) FROM price_rules), '') AS rules_updated,
      (SELECT COUNT(*) FROM user_prices WHERE user_id=?) AS member_price_count,
      COALESCE((SELECT MAX(updated_at) FROM user_prices WHERE user_id=?), '') AS member_prices_updated,
      COALESCE((SELECT updated_at FROM member_pricing_settings WHERE user_id=?), '') AS member_settings_updated,
      COALESCE((SELECT level FROM users WHERE id=?), '') AS member_level
  `).bind(member.id, member.id, member.id, member.id).first<any>();

  const version = [
    state?.product_count || 0,
    state?.category_count || 0,
    state?.rule_count || 0,
    state?.products_updated || '',
    state?.health_updated || '',
    state?.categories_updated || '',
    state?.rules_updated || '',
    state?.member_price_count || 0,
    state?.member_prices_updated || '',
    state?.member_settings_updated || '',
    state?.member_level || ''
  ].join('|');

  c.header('Cache-Control', 'private, no-store, max-age=0');
  c.header('Vary', 'Authorization');
  return c.json({ version });
});

routes.get('/products', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  // The member catalog must show the same effective selling price used by memberQuote
  // at checkout: per-member override first, then the highest-priority matching rule,
  // and finally the product's configured selling_price. Provider cost is never exposed
  // as the member-facing price.
  const rows = await c.env.DB.prepare(`SELECT p.id,p.name,p.brand,p.provider_sku AS code,p.provider_description AS description,
    COALESCE(
      (SELECT up.selling_price FROM user_prices up WHERE up.user_id=u.id AND up.product_id=p.id AND up.selling_price>=p.cost_price LIMIT 1),
      MAX(p.cost_price, CASE
        WHEN (SELECT pr.markup_type FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1) = 'fixed'
        THEN p.cost_price + COALESCE((SELECT pr.markup_value FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1),0)
        WHEN (SELECT pr.markup_type FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1) = 'percent'
        THEN CAST(p.cost_price * (1 + COALESCE((SELECT pr.markup_value FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1),0) / 100.0) AS INTEGER)
          + CASE WHEN p.cost_price * (1 + COALESCE((SELECT pr.markup_value FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN pr.scope='product' THEN 2 WHEN pr.scope='category' THEN 3 WHEN pr.scope='brand' THEN 4 ELSE 5 END
          LIMIT 1),0) / 100.0) > CAST(p.cost_price * (1 + COALESCE((SELECT pr.markup_value FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN pr.scope='product' THEN 2 WHEN pr.scope='category' THEN 3 WHEN pr.scope='brand' THEN 4 ELSE 5 END
          LIMIT 1),0) / 100.0) AS INTEGER) THEN 1 ELSE 0 END
        WHEN (SELECT pr.markup_type FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1) = 'manual'
        THEN (SELECT pr.markup_value FROM price_rules pr
          WHERE (pr.scope='level' AND pr.level=u.level)
             OR (pr.scope='product' AND pr.scope_id=p.id)
             OR (pr.scope='category' AND pr.scope_id=p.category_id)
             OR (pr.scope='brand' AND pr.scope_id=p.brand)
             OR pr.scope='default'
          ORDER BY CASE pr.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
          LIMIT 1)
        ELSE p.selling_price
      END)
    ) AS selling_price,
    p.product_type,p.requires_identity_verification,c.name category,c.slug category_slug,p.provider_active,
    CASE
      WHEN p.provider_active=0 AND (h.status IS NULL OR h.status='normal') THEN 'gangguan'
      WHEN h.status IS NOT NULL THEN h.status
      ELSE 'tidak_diketahui'
    END AS availability_status,
    CASE
      WHEN p.provider_active=0 AND (h.status IS NULL OR h.status='normal') THEN 'Produk dinonaktifkan dari katalog Digiflazz.'
      WHEN h.status IS NOT NULL THEN h.message
      ELSE 'Status produk belum diperbarui. Periksa kembali sebelum membeli.'
    END AS availability_message,
    h.checked_at AS health_checked_at
    FROM products p
    JOIN categories c ON c.id=p.category_id
    JOIN users u ON u.id=?
    LEFT JOIN provider_product_health h ON h.provider_sku=p.provider_sku
    WHERE p.status='active' AND c.status='active' AND p.provider_sku IS NOT NULL
      AND (p.provider_active=1 OR h.provider_sku IS NOT NULL)
    ORDER BY c.sort_order,p.name`).bind(member.id).all();
  c.header('Cache-Control', 'private, no-store, max-age=0');
  c.header('Vary', 'Authorization');
  return c.json({ items: rows.results });
});

function digiflazzPostpaidCustomerName(raw: string): string | null {
  try {
    const json = JSON.parse(raw);
    const data = json?.data || json;
    const candidates = [
      data?.customer_name, data?.customerName,
      data?.desc?.customer_name, data?.desc?.customerName,
      json?.customer_name, json?.customerName
    ];
    for (const value of candidates) {
      if (typeof value === 'string') {
        const name = value.trim().slice(0, 200);
        // Keep the full name already stored from a successful payment; never replace it with a masked inquiry/status name.
        if (name && !/[*•]/.test(name) && !/x{2,}/i.test(name) && !/^\.+$/.test(name)) return name;
      }
    }
  } catch {}
  return null;
}

function postpaidReceiptFields(raw: unknown): Array<{ key: string; label: string; value: string }> {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  let parsed: any;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (Array.isArray(parsed?.receipt_fields)) {
    const normalized: Array<{key:string;label:string;value:string}> = [];
    for (const item of parsed.receipt_fields) {
      if (!item || typeof item.key !== 'string' || typeof item.label !== 'string' ||
          typeof item.value !== 'string' || !item.value.trim()) continue;
      if (item.label.trim().toUpperCase() !== 'RINCIAN TAGIHAN') {
        normalized.push({key:item.key,label:item.label,value:item.value.trim()});
        continue;
      }
      // Older saved responses combined several values into one string. Split
      // those legacy entries back into independent receipt rows.
      for (const segment of item.value.split(';')) {
        for (const part of segment.split('|')) {
          const match = part.trim().match(/^(Periode|Tagihan|Denda|Meter Awal|Meter Akhir|Meter|Pemakaian)\s*:?\s*(.+)$/i);
          if (!match || !match[2].trim()) continue;
          const label = match[1].toUpperCase();
          normalized.push({
            key: 'detail_' + label.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
            label,
            value: match[2].trim().slice(0,300)
          });
        }
      }
    }
    return normalized.slice(0, 32);
  }
  const roots: any[] = [];
  const addTree = (value: any, depth = 0) => {
    if (!value || typeof value !== 'object' || depth > 4) return;
    if (Array.isArray(value)) { for (const item of value) addTree(item, depth + 1); return; }
    roots.push(value);
    for (const [key, child] of Object.entries(value)) {
      if (['detail','details','data','desc','inquiry','payment'].includes(key)) addTree(child, depth + 1);
    }
  };
  addTree(parsed);
  const definitions: Array<[string, string, string[]]> = [
    ['reference_number','REFERENSI',['pln_ref','pln_reff','pln_reference','reference_number','reference_no','no_referensi']],
    ['meter_start','METER AWAL',['first_meter','meter_awal','meter_start','stand_meter_awal']],
    ['meter_end','METER AKHIR',['last_meter','meter_akhir','meter_end','stand_meter_akhir']],
    ['usage','PEMAKAIAN',['usage','pemakaian','pemakaian_kwh','jumlah_pemakaian']],
    ['penalty','DENDA',['penalty','denda','nilai_denda']],
    ['address','ALAMAT',['address','alamat']],
    ['due_date','JATUH TEMPO',['due_date','jatuh_tempo','tanggal_jatuh_tempo']],
    ['participant_count','JUMLAH PESERTA',['jumlah_peserta','participant_count']],
    ['tax_year','TAHUN PAJAK',['tahun_pajak','tax_year']],
    ['village','KELURAHAN',['kelurahan','village']],
    ['district','KECAMATAN',['kecamatan','district']],
    ['city','KAB/KOTA',['kab_kota','kabupaten_kota','city']],
    ['province','PROVINSI',['provinsi','province']],
    ['contribution_code','KODE IURAN',['kode_iuran','contribution_code']],
    ['program','PROGRAM',['kode_program','program','program_code']],
    ['branch','KANTOR CABANG',['kantor_cabang','branch_name']],
    ['effective_date','TGL EFEKTIF',['tgl_efektif','effective_date']],
    ['expiry_date','TGL EXPIRED',['tgl_expired','expiry_date']],
    ['registration_number','NO REGISTRASI',['no_registrasi','registration_number']],
    ['registration_date','TGL REGISTRASI',['tanggal_registrasi','registration_date']]
  ];
  const fields: Array<{key:string;label:string;value:string}> = [];
  for (const [key,label,aliases] of definitions) {
    for (const root of roots) {
      const alias = aliases.find(name => root[name] !== undefined && root[name] !== null && String(root[name]).trim() !== '');
      if (!alias) continue;
      const value = String(root[alias]).trim().slice(0,300);
      if (value && value !== '0' && value.toLowerCase() !== 'null') fields.push({key,label,value});
      break;
    }
  }
  const addDetailField = (key: string, label: string, value: unknown) => {
    if (value === undefined || value === null || String(value).trim() === '') return;
    const text = String(value).trim().slice(0,300);
    if (text && text !== '0' && text.toLowerCase() !== 'null' &&
        !fields.some(field => field.label === label && field.value === text)) {
      fields.push({key,label,value:text});
    }
  };
  for (const root of roots) {
    const rows = Array.isArray(root.detail) ? root.detail : Array.isArray(root.details) ? root.details : [];
    for (const item of rows) {
      if (!item || typeof item !== 'object') continue;
      addDetailField('detail_period', 'PERIODE', item.periode ?? item.period ?? item.bill_period);
      addDetailField('detail_bill_amount', 'TAGIHAN', item.nilai_tagihan ?? item.bill_amount ?? item.amount);
      addDetailField('detail_penalty', 'DENDA', item.denda ?? item.penalty);
      const meter = item.meter ?? item.meter_reading ?? item.std_mtr ?? item.nomor_meter;
      if (meter !== undefined && meter !== null) {
        addDetailField('detail_meter', 'METER', meter);
      } else {
        addDetailField('detail_meter_start', 'METER AWAL', item.meter_awal ?? item.first_meter);
        addDetailField('detail_meter_end', 'METER AKHIR', item.meter_akhir ?? item.last_meter);
      }
      addDetailField('detail_usage', 'PEMAKAIAN', item.usage ?? item.pemakaian);
    }
  }
  return fields;
}

function memberSafeTransaction(row: any) {
  if (!row) return row;
  const safe = { ...row };
  if (safe.postpaid_raw_response) safe.provider_receipt = { fields: postpaidReceiptFields(safe.postpaid_raw_response) };
  delete safe.postpaid_raw_response;
  if (String(safe.status || '').toLowerCase() === 'pending') {
    safe.provider_message = 'Transaksi sedang diproses. Mohon tunggu konfirmasi.';
  } else if (typeof safe.provider_message === 'string') {
    safe.provider_message = safe.provider_message
      .replace(/digiflazz/gi, 'penyedia layanan')
      .replace(/buyer\s*api/gi, 'layanan transaksi');
  }
  delete safe.provider_status;
  return safe;
}

routes.get('/transactions', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare('SELECT t.id,t.provider_ref,t.destination,t.selling_price,t.status,t.serial_number,t.provider_message,t.created_at,t.product_id,p.name product_name,p.product_type,pi.customer_name,pi.bill_amount,pi.admin_fee,pi.total_amount,pi.customer_amount,pi.bill_period,pi.tariff,pi.inquiry_ref,pi.raw_response postpaid_raw_response FROM transactions t JOIN products p ON p.id=t.product_id LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id WHERE t.user_id=? ORDER BY t.created_at DESC LIMIT 100').bind(member.id).all();
  return c.json({ items: (rows.results || []).map((row: any) => memberSafeTransaction(row)) });
});

routes.get('/wallet/ledger', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(`SELECT wl.id,wl.amount,wl.direction,wl.reference_type,wl.reference_id,wl.description,wl.created_at,t.destination,t.selling_price transaction_selling_price,p.name product_name,p.product_type FROM wallet_ledger wl LEFT JOIN transactions t ON t.id=wl.reference_id LEFT JOIN products p ON p.id=t.product_id WHERE wl.user_id=? ORDER BY wl.created_at DESC LIMIT 100`).bind(member.id).all();
  return c.json({ items: rows.results });
});


function newDepositCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(100 + (bytes[0] % 900));
}


routes.get('/bank-accounts', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(
    'SELECT id,bank_name,account_number,account_name FROM bank_accounts WHERE is_active=1 ORDER BY bank_name ASC'
  ).all();
  return c.json({ items: rows.results });
});

routes.post('/deposits', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const baseAmount = Number(body.amount);
  if (!Number.isSafeInteger(baseAmount) || baseAmount < 1000 || baseAmount > 100000000) {
    return c.json({ error: 'Nominal deposit minimal Rp1.000 dan maksimal Rp100.000.000.' }, 400);
  }

  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  for (let attempt = 0; attempt < 20; attempt++) {
    const code = newDepositCode();
    const id = crypto.randomUUID();
    const referenceCode = `DEP-${now.getTime()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const transferAmount = baseAmount + Number(code);
    const result = await c.env.DB.prepare(
      'INSERT INTO deposits(id,user_id,amount,method,reference_code,status,created_at,updated_at,base_amount,unique_code,expires_at) SELECT ?,?,?,\'bank_transfer\',?,\'pending\',?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM deposits WHERE unique_code=? AND status=\'pending\' AND expires_at>?) AND NOT EXISTS(SELECT 1 FROM deposits WHERE user_id=? AND status=\'pending\')'
    ).bind(id, member.id, transferAmount, referenceCode, createdAt, createdAt, baseAmount, code, expiresAt, code, createdAt, member.id).run();

    if (result.meta.changes === 1) {
      try {
        await notifyMember(c.env, member.id, 'Permintaan deposit dibuat',
          `Permintaan deposit ${new Intl.NumberFormat('id-ID').format(transferAmount)} berhasil dibuat. Silakan selesaikan transfer sesuai instruksi.`,
          { event: 'deposit_requested', deposit_id: id, status: 'pending' });
      } catch (error) {
        console.error('DEPOSIT_REQUEST_NOTIFICATION_ERROR', error instanceof Error ? error.message : String(error));
      }
      return c.json({
        id,
        reference_code: referenceCode,
        base_amount: baseAmount,
        unique_code: code,
        transfer_amount: transferAmount,
        status: 'pending',
        expires_at: expiresAt
      }, 201);
    }
  }

  const pending = await c.env.DB.prepare(
    "SELECT id,reference_code,base_amount,unique_code,amount transfer_amount,status,expires_at FROM deposits WHERE user_id=? AND status='pending' ORDER BY created_at DESC LIMIT 1"
  ).bind(member.id).first();
  if (pending) {
    return c.json({
      error: 'Masih ada deposit yang menunggu pembayaran. Batalkan deposit sebelumnya terlebih dahulu.',
      pending_deposit: pending
    }, 409);
  }

  return c.json({ error: 'Belum dapat membuat kode unik. Silakan coba lagi.' }, 503);
});

routes.get('/deposits', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(
    'SELECT id,reference_code,base_amount,unique_code,amount transfer_amount,status,admin_note,created_at,updated_at,expires_at FROM deposits WHERE user_id=? ORDER BY created_at DESC LIMIT 50'
  ).bind(member.id).all();
  return c.json({ items: rows.results });
});

routes.post('/deposits/:id/cancel', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);

  const id = c.req.param('id');
  const now = new Date().toISOString();
  const result = await c.env.DB.prepare(
    "UPDATE deposits SET status='cancelled',updated_at=?,admin_note=CASE WHEN admin_note IS NULL OR admin_note='' THEN 'Dibatalkan oleh member.' ELSE admin_note || ' | Dibatalkan oleh member.' END WHERE id=? AND user_id=? AND status='pending'"
  ).bind(now, id, member.id).run();

  if (result.meta.changes !== 1) {
    const existing = await c.env.DB.prepare(
      'SELECT status FROM deposits WHERE id=? AND user_id=?'
    ).bind(id, member.id).first<{ status: string }>();
    if (!existing) return c.json({ error: 'Permintaan deposit tidak ditemukan.' }, 404);
    return c.json({ error: 'Deposit tidak dapat dibatalkan karena statusnya sudah ' + existing.status + '.' }, 409);
  }

  return c.json({ ok: true, id, status: 'cancelled' });
});



function confirmedDigiflazzInquiry(httpStatus: number, raw: string): ReturnType<typeof parseDigiflazzInquiry> {
  if (httpStatus >= 200 && httpStatus < 300) return parseDigiflazzInquiry(httpStatus, raw);
  return { status: 'unknown', customerName: null, billAmount: null, adminFee: null, totalAmount: null,
    providerCost: null, billPeriod: null, tariff: null, serialNumber: null, message: 'HTTP provider ' + httpStatus + ': ' + String(raw || '').slice(0, 900), data: null };
}
function confirmedDigiflazzPayment(httpStatus: number, raw: string): ReturnType<typeof parseDigiflazzPayment> {
  if (httpStatus >= 200 && httpStatus < 300) return parseDigiflazzPayment(httpStatus, raw);
  return { status: 'unknown', serialNumber: null, message: 'HTTP provider ' + httpStatus + ': ' + String(raw || '').slice(0, 900), data: null };
}

function safeIdempotencyKey(value: unknown): string {
  const key = String(value || '').trim();
  return /^[A-Za-z0-9_-]{8,80}$/.test(key) ? key : '';
}

export async function memberQuote(db: D1Database, userId: string, productId: string) {
  const row = await db.prepare(`SELECT p.*,u.level FROM products p JOIN users u ON u.id=? JOIN categories c ON c.id=p.category_id WHERE p.id=? AND p.status='active' AND c.status='active' AND p.provider_active=1 AND u.status='active'
      AND NOT EXISTS(SELECT 1 FROM provider_product_health h WHERE h.provider_sku=p.provider_sku AND h.status IN ('gangguan','stok_habis'))`)
    .bind(userId, productId).first<any>();
  if (!row || !row.provider_sku) throw new Error('Produk tidak tersedia untuk transaksi Digiflazz API.');
  if (Number(row.requires_identity_verification || 0) === 1) {
    const verification = await db.prepare('SELECT status FROM member_identity_verifications WHERE user_id=?').bind(userId).first<{status:string}>();
    if (verification?.status !== 'approved') throw new Error('Produk e-wallet ini hanya dapat dibeli oleh member Premium. Silakan verifikasi identitas terlebih dahulu.');
  }
  const custom = await db.prepare('SELECT selling_price FROM user_prices WHERE user_id=? AND product_id=?')
    .bind(userId, productId).first<any>();
  if (custom) {
    const price = Number(custom.selling_price);
    if (!Number.isSafeInteger(price) || price < Number(row.cost_price)) throw new Error('Harga khusus produk tidak valid.');
    return { product: row, cost: Number(row.cost_price), selling: price };
  }
  const rule = await db.prepare(`SELECT * FROM price_rules WHERE (scope='level' AND level=?) OR (scope='product' AND scope_id=?) OR (scope='category' AND scope_id=?) OR (scope='brand' AND scope_id=?) OR scope='default' ORDER BY CASE scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END LIMIT 1`)
    .bind(row.level, productId, row.category_id, row.brand || '').first<any>();
  let price = Number(row.selling_price);
  if (rule) {
    if (rule.markup_type === 'fixed') price = Number(row.cost_price) + Number(rule.markup_value);
    else if (rule.markup_type === 'percent') price = Math.ceil(Number(row.cost_price) * (1 + Number(rule.markup_value) / 100));
    else if (rule.markup_type === 'manual') price = Number(rule.markup_value);
  }
  if (!Number.isSafeInteger(price) || price < Number(row.cost_price)) throw new Error('Aturan harga menghasilkan harga tidak valid.');
  return { product: row, cost: Number(row.cost_price), selling: price };
}

routes.post('/transactions', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  if (!(await productionGate(c.env.DB))) return c.json({ error: 'Pembelian Production belum dibuka. Koneksi Digiflazz API Production harus siap terlebih dahulu.' }, 503);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const productId = String(body.product_id || '').trim();
  const destination = String(body.destination || '').trim();
  const idempotencyKey = safeIdempotencyKey(body.idempotency_key);
  if (!productId || destination.length < 5 || destination.length > 40 || !/^[0-9A-Za-z.+-]+$/.test(destination) || !idempotencyKey)
    return c.json({ error: 'Produk, nomor tujuan, dan idempotency_key yang valid wajib diisi.' }, 400);

  const old = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE user_id=? AND idempotency_key=?')
    .bind(member.id, idempotencyKey).first<any>();
  if (old) return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(old) });

  let quote: any;
  try { quote = await memberQuote(c.env.DB, member.id, productId); }
  catch (e) { return c.json({ error: e instanceof Error ? e.message : 'Harga produk tidak valid.' }, 400); }
  if (String(quote.product.product_type || 'prepaid') !== 'prepaid')
    return c.json({ error: 'Produk pascabayar harus melalui alur inquiry dan pembayaran. Endpoint ini hanya untuk prabayar.' }, 400);

  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);

  const transactionId = crypto.randomUUID();
  const now = new Date().toISOString();
  const debitId = crypto.randomUUID();
  let reserved: any[];
  try {
    reserved = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE wallets SET balance=balance-?,updated_at=? WHERE user_id=? AND balance>=? AND NOT EXISTS(SELECT 1 FROM transactions WHERE user_id=? AND idempotency_key=?)')
        .bind(quote.selling, now, member.id, quote.selling, member.id, idempotencyKey),
      c.env.DB.prepare('UPDATE transaction_sequences SET next_value=next_value+1 WHERE id=1 AND changes()=1'),
      c.env.DB.prepare('INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at,idempotency_key,provider_mode) SELECT ?,?,?,(SELECT CAST(next_value-1 AS TEXT) FROM transaction_sequences WHERE id=1),?,?,?,?,\'pending\',?,?,?,\'production\' WHERE changes()=1')
        .bind(transactionId, member.id, productId, destination, quote.cost, quote.selling, quote.selling - quote.cost, now, now, idempotencyKey),
      c.env.DB.prepare('INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) SELECT ?,?,?,\"debit\",\"transaction_purchase\",?,\"Pembelian produk melalui Digiflazz API\",? WHERE changes()=1')
        .bind(debitId, member.id, -quote.selling, transactionId, now)
    ]);
  } catch {
    const duplicate = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE user_id=? AND idempotency_key=?')
      .bind(member.id, idempotencyKey).first<any>();
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(duplicate) });
    return c.json({ error: 'Transaksi tidak dapat dibuat. Silakan coba kembali.' }, 409);
  }
  if (reserved.length !== 4 || reserved.some(r => Number(r?.meta?.changes || 0) !== 1)) {
    const duplicate = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE user_id=? AND idempotency_key=?')
      .bind(member.id, idempotencyKey).first<any>();
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(duplicate) });
    return c.json({ error: 'Saldo tidak mencukupi atau wallet tidak tersedia.' }, 409);
  }

  const allocatedRef = await c.env.DB.prepare('SELECT provider_ref FROM transactions WHERE id=?').bind(transactionId).first<any>();
  const idtrx = String(allocatedRef?.provider_ref || '');
  if (!idtrx) return c.json({ error: 'Nomor transaksi gagal dibuat. Hubungi admin sebelum mencoba ulang.' }, 503);

  const started = Date.now();
  let outcome: any = null;
  try {
    outcome = await requestDigiflazzPrepaid(credentials, String(quote.product.provider_sku), destination, idtrx, c.env);
    await logDigiflazzRequest(c.env.DB, idtrx, outcome.httpStatus, outcome.raw, Date.now() - started);
    if (outcome.parsed.status === 'success' || outcome.parsed.status === 'failed') {
      await settleTransaction(c.env.DB, transactionId, outcome.parsed.status, outcome.parsed.serialNumber, outcome.parsed.message, 'digiflazz_response', c.env);
      if (outcome.parsed.status === 'failed') {
        try {
          await markDigiflazzProductFailure(c.env.DB, String(quote.product.provider_sku), outcome.parsed.data?.rc);
        } catch (healthError) {
          console.error('DIGIFLAZZ_PRODUCT_HEALTH_RECORD_ERROR', healthError instanceof Error ? healthError.message : String(healthError));
        }
      }
    } else {
      // Keep the wallet reserved, but expose the actual provider response instead of implying acceptance.
      await c.env.DB.prepare('UPDATE transactions SET provider_message=?,updated_at=? WHERE id=? AND status="pending"')
        .bind(('Respons Digiflazz belum terminal: ' + outcome.parsed.message).slice(0, 1000), new Date().toISOString(), transactionId).run();
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Network error';
    await logDigiflazzRequest(c.env.DB, idtrx, 0, 'NETWORK_OR_TIMEOUT: ' + message, Date.now() - started);
    await c.env.DB.prepare('UPDATE transactions SET provider_message=?,updated_at=? WHERE id=? AND status="pending"')
      .bind(('Request ke Digiflazz tidak terkonfirmasi: ' + message).slice(0, 1000), new Date().toISOString(), transactionId).run();
  }
  const saved = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,serial_number,provider_message,created_at FROM transactions WHERE id=?')
    .bind(transactionId).first<any>();
  return c.json({
    ok: true,
    transaction: memberSafeTransaction(saved),
    message: saved?.status === 'success' ? 'Transaksi berhasil.' :
      saved?.status === 'failed' ? 'Transaksi gagal; saldo telah dikembalikan.' :
      'Transaksi sedang diproses atau menunggu konfirmasi. Jangan membuat transaksi baru untuk pesanan yang sama.'
  }, 201);
});

routes.post('/transactions/:id/check', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const tx = await c.env.DB.prepare('SELECT t.*,p.provider_sku FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.id=? AND t.user_id=?')
    .bind(c.req.param('id'), member.id).first<any>();
  if (!tx) return c.json({ error: 'Transaksi tidak ditemukan.' }, 404);
  if (tx.status !== 'pending') return c.json({ ok: true, status: tx.status, transaction: memberSafeTransaction(tx) });
  const age = Date.now() - Date.parse(tx.created_at);
  if (!Number.isFinite(age) || age > 90 * 86400000)
    return c.json({ error: 'Pengecekan transaksi lebih dari 90 hari dibatalkan untuk mencegah transaksi baru.' }, 410);
  const previous = await c.env.DB.prepare('SELECT created_at FROM provider_request_logs WHERE provider IN (?,?) AND request_ref=? ORDER BY created_at DESC LIMIT 1')
    .bind('digiflazz-api', 'digiflazz-api', tx.provider_ref).first<any>();
  if (previous && Date.now() - Date.parse(previous.created_at) < 60000)
    return c.json({ error: 'Tunggu minimal 1 menit sebelum mengecek status transaksi yang sama.' }, 429);
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);
  const started = Date.now();
  try {
    const outcome = await requestDigiflazzPrepaid(credentials, String(tx.provider_sku || ''), String(tx.destination), String(tx.provider_ref), c.env);
    await logDigiflazzRequest(c.env.DB, String(tx.provider_ref), outcome.httpStatus, outcome.raw, Date.now() - started);
    if (outcome.parsed.status === 'success' || outcome.parsed.status === 'failed')
      await settleTransaction(c.env.DB, tx.id, outcome.parsed.status, outcome.parsed.serialNumber, outcome.parsed.message, 'digiflazz_response', c.env);
  } catch (e) {
    await logDigiflazzRequest(c.env.DB, String(tx.provider_ref), 0, 'STATUS_CHECK_NETWORK_ERROR', Date.now() - started);
    return c.json({ ok: false, status: 'pending', message: 'Pengecekan API gagal dijangkau. Saldo tetap ditahan sampai status terverifikasi.' }, 502);
  }
  const latest = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,serial_number,provider_message,created_at FROM transactions WHERE id=?')
    .bind(tx.id).first<any>();
  return c.json({ ok: true, transaction: memberSafeTransaction(latest) });
});




routes.post('/postpaid/inquiry', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  if (!(await productionGate(c.env.DB))) return c.json({ error: 'Inquiry Production belum dibuka. Koneksi Digiflazz API Production harus siap terlebih dahulu.' }, 503);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const productId = String(body.product_id || '').trim();
  const destination = String(body.destination || '').trim();
  const idempotencyKey = safeIdempotencyKey(body.idempotency_key);
  if (!productId || destination.length < 5 || destination.length > 80 ||
      !/^[0-9A-Za-z,.-]+$/.test(destination) || !idempotencyKey)
    return c.json({ error: 'Produk, nomor pelanggan, dan idempotency_key valid wajib diisi.' }, 400);

  const existing = await c.env.DB.prepare('SELECT id,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,member_profit,provider_message,bill_period,tariff,expires_at,created_at FROM postpaid_inquiries WHERE user_id=? AND idempotency_key=?')
    .bind(member.id, idempotencyKey).first<any>();
  if (existing) return c.json({ ok: true, duplicate: true, inquiry: existing });

  let quote: any;
  try { quote = await memberQuote(c.env.DB, member.id, productId); }
  catch (e) { return c.json({ error: e instanceof Error ? e.message : 'Produk tidak tersedia.' }, 400); }
  if (String(quote.product.product_type || '').toLowerCase() !== 'postpaid')
    return c.json({ error: 'Produk ini bukan produk pascabayar.' }, 400);

  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);

  const inquiryId = crypto.randomUUID();
  const inquiryRef = 'NCI' + crypto.randomUUID().replaceAll('-', '').toUpperCase();
  const nowDate = new Date(), now = nowDate.toISOString(), expiresAt = jakartaDayExpiry(nowDate);
  const started = Date.now();
  let raw = '', parsed: ReturnType<typeof parseDigiflazzInquiry>;
  let httpStatus = 0;
  try {
    const response = await requestDigiflazzPostpaid(credentials, String(quote.product.provider_sku), destination, inquiryRef, 'inq-pasca', c.env);
    raw = response.raw; httpStatus = response.httpStatus;
    parsed = confirmedDigiflazzInquiry(httpStatus, raw);
  } catch (e) {
    raw = 'NETWORK_OR_TIMEOUT: ' + (e instanceof Error ? e.message : 'Network error');
    parsed = { status: 'unknown', customerName: null, billAmount: null, adminFee: null, totalAmount: null, providerCost: null, billPeriod: null, tariff: null, serialNumber: null, message: raw, data: null };
  }
  await logDigiflazzRequest(c.env.DB, inquiryRef, httpStatus, raw, Date.now() - started);
  const markup = Math.max(0, Number(quote.selling) - Number(quote.cost));
  const customerAmount = parsed.status === 'success' && parsed.providerCost !== null && parsed.totalAmount !== null
    ? parsed.totalAmount + markup : null;
  const result = await c.env.DB.prepare(`INSERT INTO postpaid_inquiries(
    id,user_id,product_id,provider_sku,destination,idempotency_key,inquiry_ref,status,customer_name,
    bill_amount,admin_fee,total_amount,provider_cost,customer_amount,member_profit,provider_message,
    bill_period,tariff,raw_response,expires_at,created_at,updated_at
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
    inquiryId, member.id, productId, String(quote.product.provider_sku), destination, idempotencyKey,
    inquiryRef, parsed.status, parsed.customerName, parsed.billAmount, parsed.adminFee,
    parsed.totalAmount, parsed.providerCost, customerAmount, markup, parsed.message,
    parsed.billPeriod, parsed.tariff, raw.slice(0,4000),
    parsed.status === 'success' ? expiresAt : null, now, now
  ).run();
  if (!result.meta.changes) return c.json({ error: 'Hasil inquiry tidak dapat disimpan.' }, 503);
  const inquiry = await c.env.DB.prepare('SELECT id,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,member_profit,provider_message,bill_period,tariff,expires_at,created_at FROM postpaid_inquiries WHERE id=?')
    .bind(inquiryId).first<any>();
  return c.json({
    ok: parsed.status === 'success',
    inquiry,
    message: parsed.status === 'success' ? 'Tagihan ditemukan. Periksa rincian sebelum membayar.' :
      parsed.status === 'failed' ? 'Tagihan tidak ditemukan atau ditolak provider.' :
      'Inquiry belum terkonfirmasi. Jangan lakukan pembayaran sebelum status tagihan sukses.'
  }, 200);
});

routes.get('/postpaid/inquiries/:id', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const inquiry = await c.env.DB.prepare('SELECT id,product_id,destination,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,member_profit,provider_message,bill_period,tariff,expires_at,paid_transaction_id,created_at FROM postpaid_inquiries WHERE id=? AND user_id=?')
    .bind(c.req.param('id'), member.id).first<any>();
  if (!inquiry) return c.json({ error: 'Data inquiry tidak ditemukan.' }, 404);
  return c.json({ inquiry });
});


routes.post('/postpaid/inquiries/:id/check', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const inquiry = await c.env.DB.prepare('SELECT * FROM postpaid_inquiries WHERE id=? AND user_id=?')
    .bind(c.req.param('id'), member.id).first<any>();
  if (!inquiry) return c.json({ error: 'Data inquiry tidak ditemukan.' }, 404);
  if (inquiry.status === 'success' || inquiry.status === 'paid' || inquiry.status === 'failed')
    return c.json({ ok: true, inquiry: {
      id: inquiry.id, status: inquiry.status, customer_name: inquiry.customer_name,
      bill_amount: inquiry.bill_amount, admin_fee: inquiry.admin_fee, total_amount: inquiry.total_amount,
      customer_amount: inquiry.customer_amount, member_profit: inquiry.member_profit,
      provider_message: inquiry.provider_message, bill_period: inquiry.bill_period, tariff: inquiry.tariff,
      expires_at: inquiry.expires_at
    }});
  const age = Date.now() - Date.parse(inquiry.created_at);
  if (!Number.isFinite(age) || age > 90 * 86400000)
    return c.json({ error: 'Pengecekan inquiry lebih dari 90 hari dibatalkan.' }, 410);
  const previous = await c.env.DB.prepare('SELECT created_at FROM provider_request_logs WHERE provider IN (?,?) AND request_ref=? ORDER BY created_at DESC LIMIT 1')
    .bind('digiflazz-api', 'digiflazz-api', inquiry.inquiry_ref).first<any>();
  if (previous && Date.now() - Date.parse(previous.created_at) < 60000)
    return c.json({ error: 'Tunggu minimal 1 menit sebelum mengecek ulang tagihan.' }, 429);
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);
  const started = Date.now();
  let raw = '', httpStatus = 0;
  let parsed: ReturnType<typeof parseDigiflazzInquiry>;
  try {
    const response = await requestDigiflazzPostpaid(credentials, String(inquiry.provider_sku), String(inquiry.destination), String(inquiry.inquiry_ref), 'inq-pasca', c.env);
    raw = response.raw; httpStatus = response.httpStatus; parsed = confirmedDigiflazzInquiry(httpStatus, raw);
  } catch (e) {
    raw = 'INQUIRY_CHECK_NETWORK_ERROR: ' + (e instanceof Error ? e.message : 'Network error');
    parsed = { status: 'unknown', customerName: null, billAmount: null, adminFee: null, totalAmount: null, providerCost: null, billPeriod: null, tariff: null, serialNumber: null, message: raw, data: null };
  }
  await logDigiflazzRequest(c.env.DB, String(inquiry.inquiry_ref), httpStatus, raw, Date.now() - started);
  let markup: number;
  if (inquiry.member_profit !== null && inquiry.member_profit !== undefined) {
    markup = Number(inquiry.member_profit);
  } else if (inquiry.customer_amount !== null && inquiry.customer_amount !== undefined &&
             inquiry.total_amount !== null && inquiry.total_amount !== undefined) {
    markup = Math.max(0, Number(inquiry.customer_amount) - Number(inquiry.total_amount));
  } else {
    const quote = await memberQuote(c.env.DB, member.id, String(inquiry.product_id));
    markup = Math.max(0, Number(quote.selling) - Number(quote.cost));
  }
  if (!Number.isSafeInteger(markup) || markup < 0)
    return c.json({ error: 'Snapshot keuntungan inquiry tidak valid. Silakan buat inquiry baru.' }, 409);
  const customerAmount = parsed.status === 'success' && parsed.totalAmount !== null
    ? parsed.totalAmount + markup : null;
  const expiresAt = parsed.status === 'success' ? jakartaDayExpiry(new Date()) : null;
  await c.env.DB.prepare(`UPDATE postpaid_inquiries SET status=?,customer_name=?,bill_amount=?,admin_fee=?,total_amount=?,provider_cost=?,customer_amount=?,provider_message=?,bill_period=?,tariff=?,raw_response=?,expires_at=?,updated_at=?
    WHERE id=? AND user_id=? AND status IN ('pending','unknown') AND paid_transaction_id IS NULL`)
    .bind(parsed.status, parsed.customerName, parsed.billAmount, parsed.adminFee, parsed.totalAmount,
      parsed.providerCost, customerAmount, parsed.message, parsed.billPeriod, parsed.tariff,
      raw.slice(0,4000), expiresAt, new Date().toISOString(), inquiry.id, member.id).run();
  const latest = await c.env.DB.prepare('SELECT id,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,member_profit,provider_message,bill_period,tariff,expires_at,created_at FROM postpaid_inquiries WHERE id=?')
    .bind(inquiry.id).first<any>();
  return c.json({ ok: latest?.status === 'success', inquiry: latest });
});

routes.post('/postpaid/inquiries/:id/pay', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  if (!(await productionGate(c.env.DB))) return c.json({ error: 'Pembayaran Production belum dibuka. Koneksi Digiflazz API Production harus siap terlebih dahulu.' }, 503);
  const inquiry = await c.env.DB.prepare('SELECT * FROM postpaid_inquiries WHERE id=? AND user_id=?')
    .bind(c.req.param('id'), member.id).first<any>();
  if (!inquiry) return c.json({ error: 'Data inquiry tidak ditemukan.' }, 404);
  if (inquiry.paid_transaction_id) {
    const old = await c.env.DB.prepare('SELECT t.id,t.status,t.provider_ref,t.selling_price,t.serial_number,t.provider_message,t.created_at,pi.customer_name,pi.bill_amount,pi.admin_fee,pi.total_amount,pi.customer_amount,pi.bill_period,pi.tariff,pi.inquiry_ref,pi.raw_response postpaid_raw_response FROM transactions t LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id WHERE t.id=? AND t.user_id=?')
      .bind(inquiry.paid_transaction_id, member.id).first<any>();
    return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(old) });
  }
  const gatedProduct = await c.env.DB.prepare('SELECT requires_identity_verification FROM products WHERE id=?').bind(inquiry.product_id).first<any>();
  if (Number(gatedProduct?.requires_identity_verification || 0) === 1) {
    const verification = await c.env.DB.prepare('SELECT status FROM member_identity_verifications WHERE user_id=?').bind(member.id).first<{status:string}>();
    if (verification?.status !== 'approved') return c.json({ error: 'Produk e-wallet ini hanya dapat dibeli oleh member Premium. Silakan verifikasi identitas terlebih dahulu.' }, 403);
  }
  if (inquiry.status !== 'success' || !inquiry.expires_at || Date.parse(inquiry.expires_at) <= Date.now())
    return c.json({ error: 'Tagihan belum valid atau sudah kedaluwarsa. Silakan lakukan inquiry ulang.' }, 409);
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);

  const txId = crypto.randomUUID();
  const idempotencyKey = 'POSTPAID_' + inquiry.id.replaceAll('-', '');
  const now = new Date().toISOString(), amount = Number(inquiry.customer_amount), cost = Number(inquiry.provider_cost);
  if (!Number.isSafeInteger(amount) || amount < Number(inquiry.total_amount) || !Number.isSafeInteger(cost) || cost < 0)
    return c.json({ error: 'Nominal tagihan tersimpan tidak valid. Pembayaran dibatalkan.' }, 409);

  let reserved: any[];
  try {
    reserved = await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE wallets SET balance=balance-?,updated_at=? WHERE user_id=? AND balance>=?
        AND EXISTS(SELECT 1 FROM postpaid_inquiries WHERE id=? AND user_id=? AND status='success' AND paid_transaction_id IS NULL AND expires_at>?)
        AND NOT EXISTS(SELECT 1 FROM transactions WHERE idempotency_key=?)`)
        .bind(amount, now, member.id, amount, inquiry.id, member.id, now, idempotencyKey),
      c.env.DB.prepare('UPDATE transaction_sequences SET next_value=next_value+1 WHERE id=1 AND changes()=1'),
      c.env.DB.prepare(`INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at,idempotency_key,provider_mode)
        SELECT ?,?,?,(SELECT CAST(next_value-1 AS TEXT) FROM transaction_sequences WHERE id=1),?,?,?,?, 'pending',?,?,?,'production' WHERE changes()=1`)
        .bind(txId, member.id, inquiry.product_id, inquiry.destination, cost, amount, amount - cost, now, now, idempotencyKey),
      c.env.DB.prepare(`INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at)
        SELECT ?,?,?,'debit','transaction_purchase',?,'Pembayaran tagihan pascabayar melalui Digiflazz API',? WHERE changes()=1`)
        .bind(crypto.randomUUID(), member.id, -amount, txId, now),
      c.env.DB.prepare(`UPDATE postpaid_inquiries SET status='paid',paid_transaction_id=?,updated_at=?
        WHERE id=? AND user_id=? AND status='success' AND paid_transaction_id IS NULL AND expires_at>? AND changes()=1`)
        .bind(txId, now, inquiry.id, member.id, now)
    ]);
  } catch {
    const duplicate = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE idempotency_key=?')
      .bind(idempotencyKey).first<any>();
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(duplicate) });
    return c.json({ error: 'Pembayaran tidak dapat dibuat. Coba periksa saldo atau status tagihan.' }, 409);
  }
  if (reserved.length !== 5 || reserved.some(r => Number(r?.meta?.changes || 0) !== 1)) {
    const duplicate = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE idempotency_key=?')
      .bind(idempotencyKey).first<any>();
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: memberSafeTransaction(duplicate) });
    return c.json({ error: 'Saldo tidak cukup atau tagihan sudah digunakan/kedaluwarsa.' }, 409);
  }

  const allocatedPayRef = await c.env.DB.prepare('SELECT provider_ref FROM transactions WHERE id=?').bind(txId).first<any>();
  const payRef = String(allocatedPayRef?.provider_ref || '');
  if (!payRef) return c.json({ error: 'Nomor transaksi pembayaran gagal dibuat. Hubungi admin.' }, 503);

  const started = Date.now();
  let raw = '', httpStatus = 0;
  let payment: ReturnType<typeof parseDigiflazzPayment> = { status: 'unknown', serialNumber: null, message: 'Pembayaran belum terkonfirmasi.', data: null };
  try {
    const response = await requestDigiflazzPostpaid(credentials, String(inquiry.provider_sku), String(inquiry.destination), String(inquiry.inquiry_ref), 'pay-pasca', c.env);
    raw = response.raw; httpStatus = response.httpStatus;
    payment = confirmedDigiflazzPayment(httpStatus, raw);
  } catch (e) {
    raw = 'NETWORK_OR_TIMEOUT: ' + (e instanceof Error ? e.message : 'Network error');
    payment = { status: 'unknown', serialNumber: null, message: raw, data: null };
  }
  await logDigiflazzRequest(c.env.DB, String(inquiry.inquiry_ref), httpStatus, raw, Date.now() - started);
  const confirmedCustomerName = digiflazzPostpaidCustomerName(raw);
  if (confirmedCustomerName) {
    await c.env.DB.prepare('UPDATE postpaid_inquiries SET customer_name=?,updated_at=? WHERE id=? AND user_id=? AND paid_transaction_id=?')
      .bind(confirmedCustomerName, new Date().toISOString(), inquiry.id, member.id, txId).run();
  }
  if (payment.status === 'success' || payment.status === 'failed')
    await settleTransaction(c.env.DB, txId, payment.status, payment.serialNumber, payment.message, 'digiflazz_response', c.env);
  const priorReceipt = postpaidReceiptFields(inquiry.raw_response);
  const latestReceipt = postpaidReceiptFields(raw);
  const mergedReceipt = [...priorReceipt];
  for (const item of latestReceipt) {
    const at = mergedReceipt.findIndex(old => old.key === item.key);
    if (at >= 0) mergedReceipt[at] = item;
    else mergedReceipt.push(item);
  }
  await c.env.DB.prepare('UPDATE postpaid_inquiries SET raw_response=?,updated_at=? WHERE id=? AND user_id=? AND paid_transaction_id=?')
    .bind(JSON.stringify({ receipt_fields: mergedReceipt }), new Date().toISOString(), inquiry.id, member.id, txId).run();
  const saved = await c.env.DB.prepare('SELECT t.id,t.status,t.provider_ref,t.selling_price,t.serial_number,t.provider_message,t.created_at,pi.customer_name,pi.bill_amount,pi.admin_fee,pi.total_amount,pi.customer_amount,pi.bill_period,pi.tariff,pi.inquiry_ref,pi.raw_response postpaid_raw_response FROM transactions t LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id WHERE t.id=?')
    .bind(txId).first<any>();
  return c.json({
    ok: true, transaction: memberSafeTransaction(saved),
    message: saved?.status === 'success' ? 'Pembayaran tagihan berhasil.' :
      saved?.status === 'failed' ? 'Pembayaran gagal; saldo dikembalikan.' :
      'Pembayaran menunggu konfirmasi. Jangan mengirim pembayaran ulang dengan tagihan baru.'
  }, 201);
});

routes.post('/postpaid/transactions/:id/check', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const tx = await c.env.DB.prepare("SELECT t.*,p.provider_sku,pi.inquiry_ref,pi.customer_name,pi.bill_amount,pi.admin_fee,pi.total_amount,pi.customer_amount,pi.bill_period,pi.tariff FROM transactions t JOIN products p ON p.id=t.product_id LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id WHERE t.id=? AND t.user_id=? AND t.provider_mode=? AND lower(p.product_type)='postpaid'")
    .bind(c.req.param('id'), member.id, 'production').first<any>();
  if (!tx) return c.json({ error: 'Transaksi pascabayar tidak ditemukan.' }, 404);
  if (tx.status !== 'pending') return c.json({ ok: true, transaction: memberSafeTransaction(tx) });
  const age = Date.now() - Date.parse(tx.created_at);
  if (!Number.isFinite(age) || age > 90 * 86400000) return c.json({ error: 'Cek status lebih dari 90 hari dibatalkan.' }, 410);
  const previous = await c.env.DB.prepare('SELECT created_at FROM provider_request_logs WHERE provider IN (?,?) AND request_ref=? ORDER BY created_at DESC LIMIT 1')
    .bind('digiflazz-api', 'digiflazz-api', String(tx.inquiry_ref || tx.provider_ref)).first<any>();
  if (previous && Date.now() - Date.parse(previous.created_at) < 60000)
    return c.json({ error: 'Tunggu minimal 1 menit sebelum cek status pembayaran.' }, 429);
  const credentials = await getDigiflazzCredentials(c.env.DB, c.env.SESSION_SECRET);
  if (!credentials.configured)
    return c.json({ error: 'Kredensial Digiflazz API Production di menu API Katalog belum lengkap.' }, 503);
  const started = Date.now();
  try {
    const response = await requestDigiflazzPostpaidStatus(credentials, String(tx.provider_sku), String(tx.destination), String(tx.inquiry_ref || tx.provider_ref), c.env);
    await logDigiflazzRequest(c.env.DB, String(tx.inquiry_ref || tx.provider_ref), response.httpStatus, response.raw, Date.now() - started);
    const parsed = confirmedDigiflazzPayment(response.httpStatus, response.raw);
    const statusReceipt = postpaidReceiptFields(response.raw);
    if (statusReceipt.length) {
      const prior = postpaidReceiptFields(tx.postpaid_raw_response);
      const merged = [...prior];
      for (const item of statusReceipt) {
        const at = merged.findIndex(old => old.key === item.key);
        if (at >= 0) merged[at] = item;
        else merged.push(item);
      }
      await c.env.DB.prepare('UPDATE postpaid_inquiries SET raw_response=?,updated_at=? WHERE paid_transaction_id=? AND user_id=?')
        .bind(JSON.stringify({ receipt_fields: merged }), new Date().toISOString(), tx.id, member.id).run();
    }
    const confirmedCustomerName = digiflazzPostpaidCustomerName(response.raw);
    if (confirmedCustomerName) {
      await c.env.DB.prepare('UPDATE postpaid_inquiries SET customer_name=?,updated_at=? WHERE paid_transaction_id=? AND user_id=?')
        .bind(confirmedCustomerName, new Date().toISOString(), tx.id, member.id).run();
    }
    if (parsed.status === 'success' || parsed.status === 'failed')
      await settleTransaction(c.env.DB, tx.id, parsed.status, parsed.serialNumber, parsed.message, 'digiflazz_response', c.env);
  } catch (e) {
    await logDigiflazzRequest(c.env.DB, String(tx.inquiry_ref || tx.provider_ref), 0, 'STATUS_CHECK_NETWORK_ERROR', Date.now() - started);
    return c.json({ ok: false, status: 'pending', message: 'Status belum dapat diverifikasi. Saldo tetap ditahan.' }, 502);
  }
  const latest = await c.env.DB.prepare('SELECT t.id,t.status,t.provider_ref,t.selling_price,t.serial_number,t.provider_message,t.created_at,pi.customer_name,pi.bill_amount,pi.admin_fee,pi.total_amount,pi.customer_amount,pi.bill_period,pi.tariff,pi.inquiry_ref,pi.raw_response postpaid_raw_response FROM transactions t LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id WHERE t.id=?')
    .bind(tx.id).first<any>();
  return c.json({ ok: true, transaction: memberSafeTransaction(latest) });
});


/** Member customer service chat. Every query is scoped to the authenticated member. */
routes.get('/support/tickets', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(`
    SELECT t.id,t.subject,t.status,t.created_at,t.updated_at,
      (SELECT m.message FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_message,
      (SELECT m.created_at FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_message_at
    FROM support_tickets t WHERE t.user_id=? ORDER BY t.updated_at DESC LIMIT 100
  `).bind(member.id).all();
  return c.json({ items: rows.results || [] });
});

routes.post('/support/tickets', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const subject = String(body.subject || 'Bantuan NcPulsa').trim().slice(0, 120);
  const message = String(body.message || '').trim();
  if (subject.length < 3 || message.length < 1 || message.length > 5000)
    return c.json({ error: 'Judul minimal 3 karakter dan pesan wajib 1-5000 karakter.' }, 400);
  const id = crypto.randomUUID(), messageId = crypto.randomUUID(), now = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO support_tickets(id,user_id,subject,status,created_at,updated_at) VALUES(?,?,?,\'new\',?,?)').bind(id, member.id, subject, now, now),
    c.env.DB.prepare('INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message,created_at) VALUES(?,?,\'member\',?,?,?)').bind(messageId, id, member.id, message, now)
  ]);
  c.executionCtx.waitUntil(maybeGeminiSupportReply(c.env,id));
  return c.json({ id, message_id: messageId }, 201);
});

routes.get('/support/tickets/:id/messages', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const ticket = await c.env.DB.prepare('SELECT id FROM support_tickets WHERE id=? AND user_id=?')
    .bind(c.req.param('id'), member.id).first();
  if (!ticket) return c.json({ error: 'Percakapan tidak ditemukan.' }, 404);
  const rows = await c.env.DB.prepare('SELECT id,sender_type,sender_id,message,attachment_key,created_at FROM support_messages WHERE ticket_id=? ORDER BY created_at ASC')
    .bind(c.req.param('id')).all();
  return c.json({ items: rows.results || [] });
});

routes.post('/support/tickets/:id/messages', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const ticketId = c.req.param('id');
  const ticket = await c.env.DB.prepare('SELECT id,status FROM support_tickets WHERE id=? AND user_id=?')
    .bind(ticketId, member.id).first<any>();
  if (!ticket) return c.json({ error: 'Percakapan tidak ditemukan.' }, 404);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const message = String(body.message || '').trim();
  if (message.length < 1 || message.length > 5000)
    return c.json({ error: 'Pesan wajib 1-5000 karakter.' }, 400);
  const id = crypto.randomUUID(), now = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message,created_at) VALUES(?,?,\'member\',?,?,?)').bind(id, ticketId, member.id, message, now),
    c.env.DB.prepare("UPDATE support_tickets SET status='new',updated_at=? WHERE id=?").bind(now, ticketId)
  ]);
  c.executionCtx.waitUntil(maybeGeminiSupportReply(c.env,ticketId));
  return c.json({ id }, 201);
});

export default routes;
