import { Hono } from 'hono';
import type { Env } from './types';
import { hashPassword, verifyPassword, createSession, readSession } from './security';
import { getDigiflazzCredentials, requestDigiflazzPrepaid, logDigiflazzRequest, requestDigiflazzPostpaid, parseDigiflazzInquiry, parseDigiflazzPayment, requestDigiflazzPostpaidStatus } from './digiflazz-service';
import { jakartaDayExpiry, settleTransaction } from './transaction-settlement';

function productionGate(env: Env): boolean { return env.DIGIFLAZZ_PRODUCTION_ENABLED === 'true'; }

const routes = new Hono<{ Bindings: Env }>();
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

routes.post('/voice/transcribe', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  if (!c.env.OPENAI_API_KEY) return c.json({ error: 'Layanan suara online belum dikonfigurasi di server.' }, 503);
  const voiceRateKey = 'member-voice:' + member.id;
  const voiceWindow = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const voiceUsage = await c.env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND created_at>?')
    .bind(voiceRateKey, voiceWindow).first<any>();
  if (Number(voiceUsage?.n || 0) >= 20) return c.json({ error: 'Batas input suara tercapai. Coba lagi satu jam berikutnya.' }, 429);
  await c.env.DB.prepare('INSERT INTO login_attempts(ip,success,created_at) VALUES(?,1,?)')
    .bind(voiceRateKey, new Date().toISOString()).run();
  let form: FormData;
  try { form = await c.req.formData(); } catch { return c.json({ error: 'Format rekaman tidak valid.' }, 400); }
  const audio = form.get('audio');
  if (!(audio instanceof File)) return c.json({ error: 'File rekaman wajib dikirim.' }, 400);
  if (audio.size < 1000 || audio.size > 2 * 1024 * 1024) return c.json({ error: 'Ukuran rekaman harus antara 1 KB dan 2 MB.' }, 413);
  const allowed = ['audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/mpeg', 'audio/wav', 'audio/webm', 'application/octet-stream'];
  if (audio.type && !allowed.includes(audio.type)) return c.json({ error: 'Format rekaman tidak didukung.' }, 415);
  const upstream = new FormData();
  upstream.append('file', audio, 'voice.m4a');
  upstream.append('model', 'gpt-transcribe');
  upstream.append('languages[]', 'id');
  upstream.append('prompt', 'Transkripsikan ucapan Bahasa Indonesia berupa nomor telepon, nomor pelanggan, atau Player ID. Ubah angka yang diucapkan menjadi digit 0-9, pertahankan huruf dan urutan ID. Jangan menambahkan kata lain.');
  let response: Response;
  try {
    response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + c.env.OPENAI_API_KEY },
      body: upstream
    });
  } catch {
    return c.json({ error: 'Tidak dapat menghubungi layanan pengenalan suara online.' }, 502);
  }
  const result = await response.json().catch(() => ({})) as { text?: string; error?: { message?: string } };
  if (!response.ok) {
    console.error('VOICE_TRANSCRIPTION_FAILED', { status: response.status, member_id: member.id });
    return c.json({ error: 'Layanan suara menolak rekaman. Silakan coba lagi.' }, 502);
  }
  const text = String(result.text || '').trim().slice(0, 160);
  if (!text) return c.json({ error: 'Suara tidak menghasilkan teks.' }, 422);
  return c.json({ text });
});

routes.post('/auth/register', async c => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const username = String(body.username || '').trim();
  const name = String(body.name || '').trim();
  const phone = String(body.phone || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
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
  try {
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO users(id,username,email,phone,name,password_hash,level,status,created_at,updated_at) VALUES(?,?,?,?,?,?,"user","active",?,?)').bind(id, username, email || null, phone, name, await hashPassword(password), now, now),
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
  return c.json({ token, member: safeMember(row as Member) });
});

routes.get('/auth/me', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Sesi member tidak valid atau kedaluwarsa.' }, 401);
  return c.json({ member: safeMember(member) });
});

routes.get('/dashboard', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const wallet = await c.env.DB.prepare('SELECT balance,updated_at FROM wallets WHERE user_id=?').bind(member.id).first<any>();
  const recent = await c.env.DB.prepare('SELECT t.id,t.destination,t.selling_price,t.status,t.serial_number,t.created_at,p.name product_name,p.product_type FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.user_id=? ORDER BY t.created_at DESC LIMIT 5').bind(member.id).all();
  return c.json({ member: safeMember(member), balance: Number(wallet?.balance || 0), balance_updated_at: wallet?.updated_at || null, recent_transactions: recent.results });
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

routes.post('/notifications/:id/read', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const now = new Date().toISOString();
  const result = await c.env.DB.prepare('UPDATE notifications SET read_at=? WHERE id=? AND user_id=? AND read_at IS NULL')
    .bind(now, c.req.param('id'), member.id).run();
  return c.json({ ok: true, updated: Number(result.meta.changes || 0) === 1 });
});

routes.get('/products', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare(`SELECT p.id,p.name,p.brand,p.provider_description AS description,
    COALESCE(up.selling_price,
      CASE pr.markup_type
        WHEN 'fixed' THEN p.cost_price + pr.markup_value
        WHEN 'percent' THEN CAST((p.cost_price * (100 + pr.markup_value) + 99) / 100 AS INTEGER)
        WHEN 'manual' THEN pr.markup_value
        ELSE p.selling_price
      END
    ) AS selling_price,
    p.product_type,c.name category,c.slug category_slug
    FROM products p
    JOIN categories c ON c.id=p.category_id
    JOIN users u ON u.id=?
    LEFT JOIN user_prices up ON up.user_id=u.id AND up.product_id=p.id
    LEFT JOIN price_rules pr ON pr.id=(
      SELECT rule.id FROM price_rules rule
      WHERE (rule.scope='level' AND rule.level=u.level)
        OR (rule.scope='product' AND rule.scope_id=p.id)
        OR (rule.scope='category' AND rule.scope_id=p.category_id)
        OR (rule.scope='brand' AND rule.scope_id=p.brand)
        OR rule.scope='default'
      ORDER BY CASE rule.scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END
      LIMIT 1
    )
    WHERE p.status='active' AND c.status='active' AND p.provider_active=1 AND p.provider_sku IS NOT NULL
    ORDER BY c.sort_order,p.name LIMIT 500`).bind(member.id).all();
  return c.json({ items: rows.results });
});

routes.get('/transactions', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare('SELECT t.id,t.provider_ref,t.destination,t.cost_price,t.selling_price,t.profit,t.status,t.serial_number,t.provider_message,t.created_at,p.name product_name,p.product_type FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.user_id=? ORDER BY t.created_at DESC LIMIT 100').bind(member.id).all();
  return c.json({ items: rows.results });
});

routes.get('/wallet/ledger', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const rows = await c.env.DB.prepare('SELECT id,amount,direction,reference_type,description,created_at FROM wallet_ledger WHERE user_id=? ORDER BY created_at DESC LIMIT 100').bind(member.id).all();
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
      'INSERT INTO deposits(id,user_id,amount,method,reference_code,status,created_at,updated_at,base_amount,unique_code,expires_at) SELECT ?,?,?,\'bank_transfer\',?,\'pending\',?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM deposits WHERE unique_code=? AND status=\'pending\' AND expires_at>?)'
    ).bind(id, member.id, transferAmount, referenceCode, createdAt, createdAt, baseAmount, code, expiresAt, code, createdAt).run();

    if (result.meta.changes === 1) {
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



function confirmedDigiflazzInquiry(httpStatus: number, raw: string): ReturnType<typeof parseDigiflazzInquiry> {
  if (httpStatus >= 200 && httpStatus < 300) return parseDigiflazzInquiry(httpStatus, raw);
  return { status: 'unknown', customerName: null, billAmount: null, adminFee: null, totalAmount: null,
    providerCost: null, serialNumber: null, message: 'HTTP provider ' + httpStatus + ': ' + String(raw || '').slice(0, 900), data: null };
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
  const row = await db.prepare(`SELECT p.*,u.level FROM products p JOIN users u ON u.id=? JOIN categories c ON c.id=p.category_id WHERE p.id=? AND p.status='active' AND c.status='active' AND p.provider_active=1 AND u.status='active'`)
    .bind(userId, productId).first<any>();
  if (!row || !row.provider_sku) throw new Error('Produk tidak tersedia untuk transaksi Digiflazz API.');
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
  if (!productionGate(c.env)) return c.json({ error: 'Pembelian Production belum dibuka. Koneksi Digiflazz API Production harus siap terlebih dahulu.' }, 503);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const productId = String(body.product_id || '').trim();
  const destination = String(body.destination || '').trim();
  const idempotencyKey = safeIdempotencyKey(body.idempotency_key);
  if (!productId || destination.length < 5 || destination.length > 40 || !/^[0-9A-Za-z.+-]+$/.test(destination) || !idempotencyKey)
    return c.json({ error: 'Produk, nomor tujuan, dan idempotency_key yang valid wajib diisi.' }, 400);

  const old = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE user_id=? AND idempotency_key=?')
    .bind(member.id, idempotencyKey).first<any>();
  if (old) return c.json({ ok: true, duplicate: true, transaction: old });

  let quote: any;
  try { quote = await memberQuote(c.env.DB, member.id, productId); }
  catch (e) { return c.json({ error: e instanceof Error ? e.message : 'Harga produk tidak valid.' }, 400); }
  if (String(quote.product.product_type || 'prepaid') !== 'prepaid')
    return c.json({ error: 'Produk pascabayar harus melalui alur inquiry dan pembayaran. Endpoint ini hanya untuk prabayar.' }, 400);

  // Harga jual khusus hanya berlaku pada transaksi ini; tidak disimpan ke user_prices atau katalog.
  const requestedSelling = body.selling_price;
  let transactionSelling = Number(quote.selling);
  if (requestedSelling !== undefined && requestedSelling !== null && String(requestedSelling).trim() !== '') {
    const parsedSelling = Number(requestedSelling);
    if (!Number.isSafeInteger(parsedSelling) || parsedSelling < Number(quote.cost) || parsedSelling > 1000000000)
      return c.json({ error: 'Harga jual harus berupa angka bulat, minimal sama dengan harga modal, dan maksimal Rp1.000.000.000.' }, 400);
    transactionSelling = parsedSelling;
  }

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
        .bind(transactionSelling, now, member.id, transactionSelling, member.id, idempotencyKey),
      c.env.DB.prepare('UPDATE transaction_sequences SET next_value=next_value+1 WHERE id=1 AND changes()=1'),
      c.env.DB.prepare('INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at,idempotency_key,provider_mode) SELECT ?,?,?,(SELECT CAST(next_value-1 AS TEXT) FROM transaction_sequences WHERE id=1),?,?,?,?,\'pending\',?,?,?,\'production\' WHERE changes()=1')
        .bind(transactionId, member.id, productId, destination, quote.cost, transactionSelling, transactionSelling - quote.cost, now, now, idempotencyKey),
      c.env.DB.prepare('INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) SELECT ?,?,?,\"debit\",\"transaction_purchase\",?,\"Pembelian produk melalui Digiflazz API\",? WHERE changes()=1')
        .bind(debitId, member.id, -transactionSelling, transactionId, now)
    ]);
  } catch {
    const duplicate = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE user_id=? AND idempotency_key=?')
      .bind(member.id, idempotencyKey).first<any>();
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: duplicate });
    return c.json({ error: 'Transaksi tidak dapat dibuat. Silakan coba kembali.' }, 409);
  }
  if (reserved.length !== 4 || reserved.some(r => Number(r?.meta?.changes || 0) !== 1)) {
    const duplicate = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE user_id=? AND idempotency_key=?')
      .bind(member.id, idempotencyKey).first<any>();
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: duplicate });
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
    transaction: saved,
    provider_status: outcome?.parsed?.status || 'unknown',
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
  if (tx.status !== 'pending') return c.json({ ok: true, status: tx.status, transaction: tx });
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
  return c.json({ ok: true, transaction: latest });
});




routes.post('/postpaid/inquiry', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  if (!productionGate(c.env)) return c.json({ error: 'Inquiry Production belum dibuka. Koneksi Digiflazz API Production harus siap terlebih dahulu.' }, 503);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const productId = String(body.product_id || '').trim();
  const destination = String(body.destination || '').trim();
  const idempotencyKey = safeIdempotencyKey(body.idempotency_key);
  if (!productId || destination.length < 5 || destination.length > 80 ||
      !/^[0-9A-Za-z,.-]+$/.test(destination) || !idempotencyKey)
    return c.json({ error: 'Produk, nomor pelanggan, dan idempotency_key valid wajib diisi.' }, 400);

  const existing = await c.env.DB.prepare('SELECT id,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,expires_at,created_at FROM postpaid_inquiries WHERE user_id=? AND idempotency_key=?')
    .bind(member.id, idempotencyKey).first<any>();
  if (existing) return c.json({ ok: true, duplicate: true, inquiry: existing });

  let quote: any;
  try { quote = await memberQuote(c.env.DB, member.id, productId); }
  catch (e) { return c.json({ error: e instanceof Error ? e.message : 'Produk tidak tersedia.' }, 400); }
  if (String(quote.product.product_type || '') !== 'postpaid')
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
    parsed = { status: 'unknown', customerName: null, billAmount: null, adminFee: null, totalAmount: null, providerCost: null, serialNumber: null, message: raw, data: null };
  }
  await logDigiflazzRequest(c.env.DB, inquiryRef, httpStatus, raw, Date.now() - started);
  const markup = Math.max(0, Number(quote.selling) - Number(quote.cost));
  const customerAmount = parsed.status === 'success' && parsed.providerCost !== null && parsed.totalAmount !== null
    ? parsed.totalAmount + markup : null;
  const result = await c.env.DB.prepare(`INSERT INTO postpaid_inquiries(
    id,user_id,product_id,provider_sku,destination,idempotency_key,inquiry_ref,status,customer_name,
    bill_amount,admin_fee,total_amount,provider_cost,customer_amount,raw_response,expires_at,created_at,updated_at
  ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
    inquiryId, member.id, productId, String(quote.product.provider_sku), destination, idempotencyKey,
    inquiryRef, parsed.status, parsed.customerName, parsed.billAmount, parsed.adminFee,
    parsed.totalAmount, parsed.providerCost, customerAmount, raw.slice(0,4000),
    parsed.status === 'success' ? expiresAt : null, now, now
  ).run();
  if (!result.meta.changes) return c.json({ error: 'Hasil inquiry tidak dapat disimpan.' }, 503);
  const inquiry = await c.env.DB.prepare('SELECT id,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,expires_at,created_at FROM postpaid_inquiries WHERE id=?')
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
  const inquiry = await c.env.DB.prepare('SELECT id,product_id,destination,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,expires_at,paid_transaction_id,created_at FROM postpaid_inquiries WHERE id=? AND user_id=?')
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
      customer_amount: inquiry.customer_amount, expires_at: inquiry.expires_at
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
    parsed = { status: 'unknown', customerName: null, billAmount: null, adminFee: null, totalAmount: null, providerCost: null, serialNumber: null, message: raw, data: null };
  }
  await logDigiflazzRequest(c.env.DB, String(inquiry.inquiry_ref), httpStatus, raw, Date.now() - started);
  let markup = 0;
  try { const quote = await memberQuote(c.env.DB, member.id, String(inquiry.product_id)); markup = Math.max(0, Number(quote.selling) - Number(quote.cost)); } catch {}
  const customerAmount = parsed.status === 'success' && parsed.totalAmount !== null
    ? parsed.totalAmount + markup : null;
  const expiresAt = parsed.status === 'success' ? jakartaDayExpiry(new Date()) : null;
  await c.env.DB.prepare(`UPDATE postpaid_inquiries SET status=?,customer_name=?,bill_amount=?,admin_fee=?,total_amount=?,provider_cost=?,customer_amount=?,raw_response=?,expires_at=?,updated_at=?
    WHERE id=? AND user_id=? AND status IN ('pending','unknown') AND paid_transaction_id IS NULL`)
    .bind(parsed.status, parsed.customerName, parsed.billAmount, parsed.adminFee, parsed.totalAmount,
      parsed.providerCost, customerAmount, raw.slice(0,4000), expiresAt, new Date().toISOString(), inquiry.id, member.id).run();
  const latest = await c.env.DB.prepare('SELECT id,status,customer_name,bill_amount,admin_fee,total_amount,customer_amount,expires_at,created_at FROM postpaid_inquiries WHERE id=?')
    .bind(inquiry.id).first<any>();
  return c.json({ ok: latest?.status === 'success', inquiry: latest });
});

routes.post('/postpaid/inquiries/:id/pay', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  if (!productionGate(c.env)) return c.json({ error: 'Pembayaran Production belum dibuka. Koneksi Digiflazz API Production harus siap terlebih dahulu.' }, 503);
  const inquiry = await c.env.DB.prepare('SELECT * FROM postpaid_inquiries WHERE id=? AND user_id=?')
    .bind(c.req.param('id'), member.id).first<any>();
  if (!inquiry) return c.json({ error: 'Data inquiry tidak ditemukan.' }, 404);
  if (inquiry.paid_transaction_id) {
    const old = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,serial_number,provider_message,created_at FROM transactions WHERE id=? AND user_id=?')
      .bind(inquiry.paid_transaction_id, member.id).first<any>();
    return c.json({ ok: true, duplicate: true, transaction: old });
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
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: duplicate });
    return c.json({ error: 'Pembayaran tidak dapat dibuat. Coba periksa saldo atau status tagihan.' }, 409);
  }
  if (reserved.length !== 5 || reserved.some(r => Number(r?.meta?.changes || 0) !== 1)) {
    const duplicate = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,created_at FROM transactions WHERE idempotency_key=?')
      .bind(idempotencyKey).first<any>();
    if (duplicate) return c.json({ ok: true, duplicate: true, transaction: duplicate });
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
  if (payment.status === 'success' || payment.status === 'failed')
    await settleTransaction(c.env.DB, txId, payment.status, payment.serialNumber, payment.message, 'digiflazz_response', c.env);
  const saved = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,serial_number,provider_message,created_at FROM transactions WHERE id=?')
    .bind(txId).first<any>();
  return c.json({
    ok: true, transaction: saved,
    message: saved?.status === 'success' ? 'Pembayaran tagihan berhasil.' :
      saved?.status === 'failed' ? 'Pembayaran gagal; saldo dikembalikan.' :
      'Pembayaran menunggu konfirmasi. Jangan mengirim pembayaran ulang dengan tagihan baru.'
  }, 201);
});

routes.post('/postpaid/transactions/:id/check', async c => {
  const member = await memberAuth(c);
  if (!member) return c.json({ error: 'Autentikasi member diperlukan.' }, 401);
  const tx = await c.env.DB.prepare("SELECT t.*,p.provider_sku,pi.inquiry_ref FROM transactions t JOIN products p ON p.id=t.product_id LEFT JOIN postpaid_inquiries pi ON pi.paid_transaction_id=t.id WHERE t.id=? AND t.user_id=? AND t.provider_mode=? AND p.product_type='postpaid'")
    .bind(c.req.param('id'), member.id, 'production').first<any>();
  if (!tx) return c.json({ error: 'Transaksi pascabayar tidak ditemukan.' }, 404);
  if (tx.status !== 'pending') return c.json({ ok: true, transaction: tx });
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
    if (parsed.status === 'success' || parsed.status === 'failed')
      await settleTransaction(c.env.DB, tx.id, parsed.status, parsed.serialNumber, parsed.message, 'digiflazz_response', c.env);
  } catch (e) {
    await logDigiflazzRequest(c.env.DB, String(tx.inquiry_ref || tx.provider_ref), 0, 'STATUS_CHECK_NETWORK_ERROR', Date.now() - started);
    return c.json({ ok: false, status: 'pending', message: 'Status belum dapat diverifikasi. Saldo tetap ditahan.' }, 502);
  }
  const latest = await c.env.DB.prepare('SELECT id,status,provider_ref,selling_price,serial_number,provider_message,created_at FROM transactions WHERE id=?')
    .bind(tx.id).first<any>();
  return c.json({ ok: true, transaction: latest });
});

export default routes;
