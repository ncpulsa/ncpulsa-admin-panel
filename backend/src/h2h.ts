import { Hono } from 'hono';
import type { Env } from './types';
import { audit, encryptSecret } from './security';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
const now = () => new Date().toISOString();
const hash = async (value: string) => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
};

// Admin-only management routes. The global /api middleware authenticates admins before these handlers.
router.get('/resellers', async c => {
  const rows = await c.env.DB.prepare(`
    SELECT u.id,u.username,u.name,u.phone,u.email,u.status,u.level,COALESCE(w.balance,0) balance,
      h.id credential_id,h.api_key_prefix,h.status api_status,h.webhook_url,h.created_at api_created_at,h.last_used_at
    FROM users u LEFT JOIN wallets w ON w.user_id=u.id
    LEFT JOIN h2h_api_credentials h ON h.user_id=u.id
    WHERE u.level='reseller'
    ORDER BY u.created_at DESC LIMIT 300
  `).all<any>();
  return c.json({ items: rows.results || [] });
});

router.post('/resellers/:userId/credentials', async c => {
  const userId = c.req.param('userId');
  const user = await c.env.DB.prepare("SELECT id,username FROM users WHERE id=? AND level='reseller'").bind(userId).first<any>();
  if (!user) return c.json({ error: 'Akun reseller tidak ditemukan.' }, 404);
  const apiKey = 'ncp_' + crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().slice(0, 8).replaceAll('-', '');
  const apiSecret = 'ncs_' + crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
  const keyHash = await hash(apiKey);
  const encryptedSecret = await encryptSecret(apiSecret, c.env.SESSION_SECRET);
  const id = crypto.randomUUID(), timestamp = now(), prefix = apiKey.slice(0, 12);
  try {
    await c.env.DB.prepare(`
      INSERT INTO h2h_api_credentials(id,user_id,api_key_prefix,api_key_hash,api_secret_encrypted,status,created_at,updated_at)
      VALUES(?,?,?,?,?,'active',?,?)
      ON CONFLICT(user_id) DO UPDATE SET api_key_prefix=excluded.api_key_prefix,api_key_hash=excluded.api_key_hash,
      api_secret_encrypted=excluded.api_secret_encrypted,status='active',updated_at=excluded.updated_at,last_used_at=NULL
    `).bind(id,userId,prefix,keyHash,encryptedSecret,timestamp,timestamp).run();
  } catch {
    return c.json({ error: 'Gagal membuat kredensial H2H.' }, 500);
  }
  await audit(c, 'h2h.credentials.rotate', 'h2h_reseller', userId, { username: user.username, prefix });
  // Secret is returned once. It is never included in list/read endpoints.
  return c.json({ ok: true, api_key: apiKey, api_secret: apiSecret, warning: 'Simpan API Key dan Secret sekarang. Secret tidak dapat ditampilkan kembali.' }, 201);
});

router.patch('/resellers/:userId/status', async c => {
  const userId = c.req.param('userId');
  const body = await c.req.json<any>().catch(() => ({}));
  const status = String(body.status || '');
  if (!['active','inactive','revoked'].includes(status)) return c.json({ error: 'Status kredensial tidak valid.' }, 400);
  const result = await c.env.DB.prepare('UPDATE h2h_api_credentials SET status=?,updated_at=? WHERE user_id=?')
    .bind(status,now(),userId).run();
  if (!Number(result.meta?.changes || 0)) return c.json({ error: 'Kredensial H2H belum dibuat.' }, 404);
  await audit(c, 'h2h.credentials.status', 'h2h_reseller', userId, { status });
  return c.json({ ok: true });
});

router.put('/resellers/:userId/prices/:productId', async c => {
  const userId = c.req.param('userId'), productId = c.req.param('productId');
  const body = await c.req.json<any>().catch(() => ({}));
  const price = Number(body.selling_price);
  if (!Number.isSafeInteger(price) || price < 0) return c.json({ error: 'Harga harus berupa bilangan bulat rupiah yang valid.' }, 400);
  const [user,product,existing] = await Promise.all([
    c.env.DB.prepare("SELECT id FROM users WHERE id=? AND level='reseller' AND status='active'").bind(userId).first<any>(),
    c.env.DB.prepare("SELECT id,cost_price,status FROM products WHERE id=?").bind(productId).first<any>(),
    c.env.DB.prepare('SELECT selling_price FROM h2h_reseller_prices WHERE user_id=? AND product_id=?').bind(userId,productId).first<any>()
  ]);
  if (!user) return c.json({ error: 'Reseller tidak ditemukan atau tidak aktif.' }, 404);
  if (!product || product.status !== 'active') return c.json({ error: 'Produk tidak ditemukan atau tidak aktif.' }, 404);
  if (price < Number(product.cost_price)) return c.json({ error: 'Harga reseller tidak boleh di bawah modal produk.' }, 400);
  const timestamp=now(), id=crypto.randomUUID();
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO h2h_reseller_prices(id,user_id,product_id,selling_price,created_at,updated_at) VALUES(?,?,?,?,?,?)
      ON CONFLICT(user_id,product_id) DO UPDATE SET selling_price=excluded.selling_price,updated_at=excluded.updated_at`)
      .bind(id,userId,productId,price,timestamp,timestamp),
    c.env.DB.prepare('INSERT INTO price_history(id,product_id,user_id,old_price,new_price,source,changed_by,created_at,price_kind) VALUES(?,?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(),productId,userId,existing?.selling_price ?? null,price,'h2h_reseller_admin',c.get('admin')?.id || null,timestamp,'selling')
  ]);
  await audit(c, 'h2h.reseller.price.update', 'user_price', userId, { product_id: productId, selling_price: price });
  return c.json({ ok: true, selling_price: price });
});

router.get('/resellers/:userId/prices', async c => {
  const userId=c.req.param('userId');
  const rows=await c.env.DB.prepare(`
    SELECT p.id product_id,p.provider_sku,p.name,p.cost_price,
      COALESCE(up.selling_price,p.selling_price) selling_price,
      CASE WHEN up.id IS NULL THEN 0 ELSE 1 END is_custom
    FROM products p LEFT JOIN h2h_reseller_prices up ON up.product_id=p.id AND up.user_id=?
    WHERE p.status='active' ORDER BY p.name COLLATE NOCASE LIMIT 500
  `).bind(userId).all<any>();
  return c.json({ items: rows.results || [] });
});

router.patch('/resellers/:userId/webhook', async c => {
  const userId=c.req.param('userId');
  const body=await c.req.json<any>().catch(()=>({}));
  const url=String(body.webhook_url || '').trim();
  if (url) {
    try { const parsed=new URL(url); if(parsed.protocol!=='https:' || parsed.username || parsed.password) throw new Error(); }
    catch { return c.json({ error: 'Webhook harus berupa URL HTTPS yang valid.' },400); }
  }
  const result=await c.env.DB.prepare('UPDATE h2h_api_credentials SET webhook_url=?,updated_at=? WHERE user_id=?')
    .bind(url || null,now(),userId).run();
  if(!Number(result.meta?.changes || 0))return c.json({error:'Kredensial H2H belum dibuat.'},404);
  await audit(c,'h2h.webhook.update','h2h_reseller',userId,{configured:!!url});
  return c.json({ok:true});
});

export default router;
