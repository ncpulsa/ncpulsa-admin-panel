import {Hono} from 'hono';import {cors} from 'hono/cors';import type {Env} from './types';import {auth,hashPassword,verifyPassword,createSession,audit,encryptSecret,decryptSecret,isAllowedAppOrigin} from './security';import memberRoutes from './member';import bankAccountsRoutes from './bank-accounts';import digiflazzAdminRoutes from './digiflazz-admin';import catalogRoutes from './catalog';import adminTestRoutes from './admin-test-transactions';import digiflazzRoutes from './digiflazz';
import digiflazzBuyerDepositRoutes from './digiflazz-buyer-deposit';import transactionAdminRoutes from './transaction-admin';import {notifyMember,sendBroadcastPush,sendAdminPush} from './firebase-push';
import {downloadPrivateDriveFile,deletePrivateDriveFile} from './google-drive';
// Automatic order retries remain disabled; scheduled status reconciliation only checks the original Digiflazz ref_id.
import {reconcilePendingDigiflazzTransactions} from './digiflazz-auto-recheck';
import {generateGeminiContent} from './gemini-support';
import emailRoutes, { memberEmailRoutes } from './email';
import identitySecurityRoutes from './identity-security';
import identityVerificationAdminRoutes from './identity-verification-admin';
import whatsappRoutes from './whatsapp';import whatsappOtpRoutes from './whatsapp-otp';import googleDriveRoutes from './google-drive';
import {refreshDigiflazzProductHealth} from './product-health';
import {cleanupExpiredTransactionHistory,cleanupExpiredMemberAuthOtpChallenges,cleanupTerminalDeposits} from './history-cleanup';
import {normalizeCustomerServiceNumber,isApkCompatibleCustomerServiceNumber} from './customer-service-number';
import {normalizeIndonesianMobilePhone} from './security';
import { publicRoutes as accountDeletionPublicRoutes, adminRoutes as accountDeletionAdminRoutes } from './account-deletion';
const app=new Hono<{Bindings:Env;Variables:{admin:any}}>();
app.use('/api/*',cors({origin:(origin,c)=>isAllowedAppOrigin(origin,c.env.APP_ORIGIN,c.env.APP_ALLOWED_ORIGINS)?origin:'',credentials:true,allowMethods:['GET','POST','PUT','PATCH','DELETE','OPTIONS'],allowHeaders:['Content-Type','X-CSRF-Token' ,'X-Callback-Secret','X-Hub-Signature']}));
app.use('/api/*',async(c,next)=>{if(['POST','PUT','PATCH','DELETE'].includes(c.req.method)){const path=new URL(c.req.url).pathname,origin=c.req.header('Origin');const externalCallback=path==='/api/auth/bootstrap'||path==='/api/provider/digiflazz/webhook';if(path.startsWith('/api/member/'))return next();if(!externalCallback&&!isAllowedAppOrigin(origin,c.env.APP_ORIGIN,c.env.APP_ALLOWED_ORIGINS))return c.json({error:'Origin tidak diizinkan atau tidak tersedia'},403);}await next();});
app.get('/health',c=>c.json({ok:true,service:'ncpulsa-api',time:new Date().toISOString()}));
app.get('/api/public/catalog',async c=>{
 const limit=Math.min(100,Math.max(1,Number(c.req.query('limit')||50)));
 const offset=Math.max(0,Number(c.req.query('offset')||0));
 const search=String(c.req.query('search')||'').trim().slice(0,80);
 const category=String(c.req.query('category')||'').trim().slice(0,80);
 const term='%'+search+'%';
 const where=["p.status='active'","(p.provider_active=1 OR p.provider_sku IS NULL)","cat.status='active'"];
 const args:any[]=[];
 if(search){where.push("(p.name LIKE ? OR p.provider_sku LIKE ? OR p.brand LIKE ?)");args.push(term,term,term);}
 if(category){where.push("cat.slug=?");args.push(category);}
 const clause=' WHERE '+where.join(' AND ');
 const [rows,total,categories]=await Promise.all([
  c.env.DB.prepare(`SELECT p.id,p.provider_sku,p.name,p.brand,
   MAX(COALESCE(p.cost_price,0),COALESCE((
     SELECT CASE
       WHEN pr.markup_type='fixed' THEN COALESCE(p.cost_price,0)+pr.markup_value
       WHEN pr.markup_type='percent' THEN -CAST(-(COALESCE(p.cost_price,0)*(1+pr.markup_value/100.0)) AS INTEGER)
       WHEN pr.markup_type='manual' THEN pr.markup_value
       ELSE p.selling_price
     END
     FROM price_rules pr
     WHERE (pr.scope='product' AND pr.scope_id=p.id)
        OR (pr.scope='category' AND pr.scope_id=p.category_id)
        OR (pr.scope='brand' AND pr.scope_id=p.brand)
        OR pr.scope='default'
     ORDER BY CASE pr.scope WHEN 'product' THEN 1 WHEN 'category' THEN 2 WHEN 'brand' THEN 3 ELSE 4 END,pr.updated_at DESC,pr.created_at DESC,pr.id DESC
     LIMIT 1
   ),p.selling_price)) AS selling_price,
   p.product_type,p.requires_identity_verification,p.provider_stock,p.provider_unlimited_stock,cat.name category_name,cat.slug category_slug
   FROM products p JOIN categories cat ON cat.id=p.category_id`+clause+` ORDER BY cat.sort_order ASC,p.name COLLATE NOCASE ASC LIMIT ? OFFSET ?`).bind(...args,limit,offset).all<any>(),
  c.env.DB.prepare("SELECT COUNT(*) total FROM products p JOIN categories cat ON cat.id=p.category_id"+clause).bind(...args).first<any>(),
  c.env.DB.prepare("SELECT DISTINCT cat.name,cat.slug,cat.sort_order FROM categories cat JOIN products p ON p.category_id=cat.id WHERE cat.status='active' AND p.status='active' AND (p.provider_active=1 OR p.provider_sku IS NULL) ORDER BY cat.sort_order ASC,cat.name COLLATE NOCASE ASC").all<any>()
 ]);
 c.header('Cache-Control','public, max-age=30, s-maxage=60');
 return c.json({items:rows.results||[],total:Number(total?.total||0),limit,offset,categories:categories.results||[],updated_at:new Date().toISOString()});
});
app.get('/api/public/whatsapp-cs',async c=>{
 const row=await c.env.DB.prepare("SELECT config_json FROM provider_settings WHERE provider='ncpulsa-customer-service' AND mode='public'").first<any>();
 let config:any={};try{config=row?.config_json?JSON.parse(row.config_json):{};}catch{}
 let phoneNumber='';
 try{phoneNumber=normalizeCustomerServiceNumber(config.whatsapp_number);}catch{phoneNumber='';}
 const configured=isApkCompatibleCustomerServiceNumber(phoneNumber);
 c.header('Cache-Control','no-store, max-age=0');
 return c.json({configured,phone_number:configured?phoneNumber:''});
});
app.post('/api/auth/bootstrap',async c=>{
 let stage='check_secret';
 try{
  const secret=c.req.header('X-Bootstrap-Secret');
  if(!c.env.BOOTSTRAP_SECRET||secret!==c.env.BOOTSTRAP_SECRET)return c.json({error:'Bootstrap tidak diizinkan'},403);

  stage='check_admin_count';
  const count=await c.env.DB.prepare('SELECT COUNT(*) n FROM admins').first<any>();
  if(count?.n)return c.json({error:'Bootstrap hanya boleh dilakukan saat belum ada admin'},409);

  stage='parse_body';
  const body=await c.req.json<any>();
  if(!/^[a-zA-Z0-9_.-]{3,40}$/.test(body.username||'')||typeof body.password!=='string'||body.password.length<12||typeof body.display_name!=='string')return c.json({error:'Username tidak valid; password minimal 12 karakter; nama wajib diisi'},400);

  stage='hash_password';
  const id=crypto.randomUUID(),hash=await hashPassword(body.password);

  stage='insert_admin_and_role';
  await c.env.DB.batch([
   c.env.DB.prepare('INSERT INTO admins(id,username,email,display_name,password_hash,status,created_at) VALUES(?,?,?,?,?,?,?)').bind(id,body.username,body.email||null,body.display_name,hash,'active',new Date().toISOString()),
   c.env.DB.prepare('INSERT INTO admin_roles(admin_id,role_id) SELECT ?,id FROM roles WHERE name="Super Admin"').bind(id)
  ]);

    return c.json({ok:true,admin_id:id},201);
 }catch(e){
  const detail=e instanceof Error?e.message:String(e);
  console.error('BOOTSTRAP_ERROR',{stage,name:e instanceof Error?e.name:'UnknownError',message:detail});
  return c.json({error:'Bootstrap gagal',stage,detail},500);
 }
});
app.post('/api/auth/login',async c=>{const b=await c.req.json<any>();const who=String(b.username||'').trim();const ip=c.req.header('CF-Connecting-IP')||'unknown';const since=new Date(Date.now()-15*60*1000).toISOString();const attempts=await c.env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND created_at>? AND success=0').bind(ip,since).first<any>();if((attempts?.n||0)>=8)return c.json({error:'Terlalu banyak percobaan. Coba lagi 15 menit.'},429);const row=await c.env.DB.prepare('SELECT id,username,email,display_name,password_hash,status FROM admins WHERE username=? OR email=?').bind(who,who).first<any>();const ok=!!row&&row.status==='active'&&await verifyPassword(String(b.password||''),row.password_hash);await c.env.DB.prepare('INSERT INTO login_attempts(ip,success,created_at) VALUES(?,?,?)').bind(ip,ok?1:0,new Date().toISOString()).run();if(!ok)return c.json({error:'Username atau password salah'},401);const token=await createSession(c.env,row.id);const role=await c.env.DB.prepare('SELECT r.name FROM admin_roles ar JOIN roles r ON r.id=ar.role_id WHERE ar.admin_id=? LIMIT 1').bind(row.id).first<any>();const loginAt=new Date().toISOString();await c.env.DB.prepare('UPDATE admins SET last_login_at=? WHERE id=?').bind(loginAt,row.id).run();await c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,ip,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),row.id,'admin.login','admin',row.id,null,ip,loginAt).run();c.header('Set-Cookie',`np_session=${token}; HttpOnly; ${new URL(c.req.url).protocol==='https:'?'Secure; SameSite=None;':'SameSite=Lax;'} Path=/; Max-Age=${Number(c.env.SESSION_TTL_SECONDS||28800)}`);return c.json({admin:{id:row.id,username:row.username,display_name:row.display_name,role:role?.name||'Admin'}});});
app.post('/api/auth/logout', async c => {
  // Always clear the cookie, including when the session has expired or is invalid.
  const protocol = new URL(c.req.url).protocol;
  c.header(
    'Set-Cookie',
    `np_session=; HttpOnly; ${protocol === 'https:' ? 'Secure; SameSite=None;' : 'SameSite=Lax;'} Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`
  );
  c.header('Cache-Control', 'no-store');
  return c.json({ ok: true });
});

app.get('/api/auth/me', auth, c => {
  c.header('Cache-Control', 'no-store');
  return c.json({ admin: c.get('admin') });
});

app.use('/api/*',async(c,next)=>{const path=new URL(c.req.url).pathname;if(path.startsWith('/api/member/'))return next();if(['/api/auth/login','/api/auth/logout','/api/auth/bootstrap','/api/provider/digiflazz/webhook','/api/public/whatsapp-cs','/api/drive/oauth/callback'].includes(path))return next();const response=await auth(c,async()=>{});if(response instanceof Response)return response;const admin=c.get('admin');if(admin?.role!=='Super Admin'){let permission='dashboard.read';if(path.startsWith('/api/products')||path.startsWith('/api/categories')||path.startsWith('/api/pricing')||path.startsWith('/api/promotions'))permission='products.manage';else if(path.startsWith('/api/users')||path.startsWith('/api/identity-verifications')||path.startsWith('/api/verification'))permission='users.manage';else if(path.startsWith('/api/transactions')||path.startsWith('/api/admin/test-transactions'))permission='transactions.manage';else if(path.startsWith('/api/deposits')||path.startsWith('/api/bank-accounts'))permission='deposits.manage';else if(path.startsWith('/api/wallet')||path.startsWith('/api/commissions'))permission='wallet.manage';else if(path.startsWith('/api/provider'))permission='provider.manage';else if(path.startsWith('/api/support'))permission='support.manage';else if(path.startsWith('/api/admin/push-token'))permission='dashboard.read';else if(path.startsWith('/api/reports')||path.startsWith('/api/audit'))permission='reports.read';if(!admin?.permissions?.includes(permission))return c.json({error:'Tidak memiliki izin untuk fitur ini'},403);}return next();});
app.get('/api/admin-management',async c=>{
 const actor=c.get('admin');
 if(actor?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat mengelola akun admin'},403);
 const [admins,roles]=await Promise.all([
  c.env.DB.prepare('SELECT a.id,a.username,a.email,a.display_name,a.status,a.last_login_at,a.created_at,r.id role_id,r.name role_name FROM admins a LEFT JOIN admin_roles ar ON ar.admin_id=a.id LEFT JOIN roles r ON r.id=ar.role_id ORDER BY a.created_at DESC').all<any>(),
  c.env.DB.prepare('SELECT id,name,description FROM roles ORDER BY name').all<any>()
 ]);
 return c.json({admins:admins.results||[],roles:roles.results||[]});
});
app.post('/api/admin-management',async c=>{
 const actor=c.get('admin');
 if(actor?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat membuat akun admin'},403);
 const body=await c.req.json<any>();
 const username=String(body.username||'').trim(),displayName=String(body.display_name||'').trim(),email=String(body.email||'').trim().toLowerCase(),password=String(body.password||''),roleId=String(body.role_id||'');
 if(!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)||displayName.length<2||displayName.length>80||password.length<12||!roleId)return c.json({error:'Username, nama, role wajib diisi dan password minimal 12 karakter'},400);
 const role=await c.env.DB.prepare('SELECT id,name FROM roles WHERE id=?').bind(roleId).first<any>();
 if(!role)return c.json({error:'Role tidak ditemukan'},400);
 const id=crypto.randomUUID(),now=new Date().toISOString(),hash=await hashPassword(password);
 try{
  await c.env.DB.batch([
   c.env.DB.prepare('INSERT INTO admins(id,username,email,display_name,password_hash,status,created_at) VALUES(?,?,?,?,?,?,?)').bind(id,username,email||null,displayName,hash,'active',now),
   c.env.DB.prepare('INSERT INTO admin_roles(admin_id,role_id) VALUES(?,?)').bind(id,roleId)
  ]);
 }catch(e){return c.json({error:'Gagal membuat admin. Pastikan username dan email belum digunakan.'},409);}
 await audit(c,'admin.created','admin',id,{username,role:role.name});
 return c.json({ok:true,id},201);
});
app.patch('/api/admin-management/:id',async c=>{
 const actor=c.get('admin'),id=c.req.param('id');
 if(actor?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat mengubah role atau status admin'},403);
 if(id===actor.id)return c.json({error:'Gunakan akun Super Admin lain untuk mengubah role atau status akun ini'},400);
 const body=await c.req.json<any>();
 const target=await c.env.DB.prepare('SELECT a.id,a.status,r.id role_id,r.name role_name FROM admins a LEFT JOIN admin_roles ar ON ar.admin_id=a.id LEFT JOIN roles r ON r.id=ar.role_id WHERE a.id=?').bind(id).first<any>();
 if(!target)return c.json({error:'Admin tidak ditemukan'},404);
 const statements:any[]=[];
 let nextRole=target.role_name,nextStatus=target.status;
 if(body.role_id!==undefined){
  const role=await c.env.DB.prepare('SELECT id,name FROM roles WHERE id=?').bind(String(body.role_id)).first<any>();
  if(!role)return c.json({error:'Role tidak ditemukan'},400);
  nextRole=role.name;
  if(target.role_name==='Super Admin'&&nextRole!=='Super Admin'&&target.status==='active'){
   const count=await c.env.DB.prepare("SELECT COUNT(*) n FROM admins a JOIN admin_roles ar ON ar.admin_id=a.id JOIN roles r ON r.id=ar.role_id WHERE a.status='active' AND r.name='Super Admin'").first<any>();
   if(Number(count?.n||0)<=1)return c.json({error:'Tidak dapat menurunkan satu-satunya Super Admin aktif'},409);
  }
  statements.push(c.env.DB.prepare('DELETE FROM admin_roles WHERE admin_id=?').bind(id));
  statements.push(c.env.DB.prepare('INSERT INTO admin_roles(admin_id,role_id) VALUES(?,?)').bind(id,String(body.role_id)));
 }
 if(body.status!==undefined){
  if(!['active','inactive','blocked'].includes(body.status))return c.json({error:'Status admin tidak valid'},400);
  nextStatus=body.status;
  if(target.role_name==='Super Admin'&&nextStatus!=='active'&&target.status==='active'){
   const count=await c.env.DB.prepare("SELECT COUNT(*) n FROM admins a JOIN admin_roles ar ON ar.admin_id=a.id JOIN roles r ON r.id=ar.role_id WHERE a.status='active' AND r.name='Super Admin'").first<any>();
   if(Number(count?.n||0)<=1)return c.json({error:'Tidak dapat menonaktifkan satu-satunya Super Admin aktif'},409);
  }
  statements.push(c.env.DB.prepare('UPDATE admins SET status=? WHERE id=?').bind(nextStatus,id));
 }
 if(!statements.length)return c.json({error:'Tidak ada perubahan yang diminta'},400);
 await c.env.DB.batch(statements);
 await audit(c,'admin.updated','admin',id,{role:nextRole,status:nextStatus});
 return c.json({ok:true});
});

app.get('/api/dashboard',async c=>{const db=c.env.DB;const [users,products,tx,deposits,balances,depositTotal,commissionTotal,activity,chart]=await Promise.all([db.prepare('SELECT COUNT(*) total,SUM(CASE WHEN status="active" THEN 1 ELSE 0 END) active,SUM(CASE WHEN level="agen" THEN 1 ELSE 0 END) agents,SUM(CASE WHEN level="reseller" THEN 1 ELSE 0 END) resellers FROM users').first<any>(),db.prepare('SELECT COUNT(*) total FROM products WHERE status="active"').first<any>(),db.prepare('SELECT COUNT(*) total,SUM(CASE WHEN status="success" THEN 1 ELSE 0 END) success,SUM(CASE WHEN status="pending" THEN 1 ELSE 0 END) pending,SUM(CASE WHEN status="failed" THEN 1 ELSE 0 END) failed,COALESCE(SUM(CASE WHEN status="success" THEN selling_price ELSE 0 END),0) revenue,COALESCE(SUM(CASE WHEN t.status="success" THEN t.profit ELSE 0 END),0)-COALESCE((SELECT SUM(cm.amount) FROM commissions cm JOIN transactions ct ON ct.id=cm.transaction_id WHERE cm.status="approved" AND ct.status="success" AND datetime(ct.created_at)>=datetime("now","+7 hours","start of day","-7 hours") AND datetime(ct.created_at)<datetime("now","+7 hours","start of day","+1 day","-7 hours")),0) profit FROM transactions t WHERE datetime(t.created_at)>=datetime("now","+7 hours","start of day","-7 hours") AND datetime(t.created_at)<datetime("now","+7 hours","start of day","+1 day","-7 hours")').first<any>(),db.prepare("SELECT COUNT(*) pending FROM deposits WHERE status='pending' AND julianday(COALESCE(expires_at,datetime(created_at,'+24 hours'))) > julianday(?)").bind(new Date().toISOString()).first<any>(),db.prepare('SELECT COALESCE(SUM(balance),0) total FROM wallets').first<any>(),db.prepare('SELECT COALESCE(SUM(amount),0) total FROM deposits WHERE status="approved"').first<any>(),db.prepare('SELECT COALESCE(SUM(amount),0) total FROM commissions WHERE status="approved"').first<any>(),db.prepare('SELECT id,action,admin_id,created_at FROM admin_logs ORDER BY created_at DESC LIMIT 8').all<any>(),db.prepare('SELECT date(created_at,"+7 hours") day,COUNT(*) total,SUM(CASE WHEN status="success" THEN 1 ELSE 0 END) success FROM transactions WHERE date(created_at,"+7 hours")>=date("now","+7 hours","-6 days") GROUP BY date(created_at,"+7 hours") ORDER BY day').all<any>()]);return c.json({users:users?.total||0,active_users:users?.active||0,agents:users?.agents||0,resellers:users?.resellers||0,products:products?.total||0,transactions_today:tx?.total||0,success_today:tx?.success||0,pending_today:tx?.pending||0,failed_today:tx?.failed||0,deposits_pending:deposits?.pending||0,total_wallet_balance:balances?.total||0,total_deposits:depositTotal?.total||0,total_commissions:commissionTotal?.total||0,revenue_today:tx?.revenue||0,profit_today:tx?.profit||0,recent_activity:activity.results,transactions_by_day:chart.results});});
const resources=['products','users','categories','deposits','transactions'];
for(const resource of resources){
 app.get('/api/'+resource,async c=>{
  const limit=Math.min(100,Math.max(1,Number(c.req.query('limit')||50)));
  const offset=Math.max(0,Number(c.req.query('offset')||0));
  if(resource==='transactions'){
   const status=String(c.req.query('status')||'').trim();
   const from=String(c.req.query('from')||'').trim();
   const to=String(c.req.query('to')||'').trim();
   if(status&&!['pending','success','failed'].includes(status))return c.json({error:'Filter status transaksi tidak valid'},400);
   if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to)))return c.json({error:'Format tanggal harus YYYY-MM-DD'},400);
   if(from&&to&&from>to)return c.json({error:'Tanggal awal tidak boleh melewati tanggal akhir'},400);
   const where:string[]=[];
   const args:any[]=[];
   if(status){where.push('t.status=?');args.push(status);}
   if(from){where.push('t.created_at>=?');args.push(from+'T00:00:00.000Z');}
   if(to){where.push('t.created_at<=?');args.push(to+'T23:59:59.999Z');}
   const clause=where.length?' WHERE '+where.join(' AND '):'';
   const [rows,total]=await Promise.all([
    c.env.DB.prepare('SELECT t.id,t.user_id,u.username,p.name product_name,p.brand,p.provider_sku,t.provider_ref,t.destination,t.cost_price,t.selling_price,t.profit,t.status,t.serial_number,t.provider_message,t.created_at,t.updated_at FROM transactions t JOIN users u ON u.id=t.user_id JOIN products p ON p.id=t.product_id'+clause+' ORDER BY t.created_at DESC LIMIT ? OFFSET ?').bind(...args,limit,offset).all(),
    c.env.DB.prepare('SELECT COUNT(*) total FROM transactions t'+clause).bind(...args).first<any>()
   ]);
   return c.json({items:rows.results,total:Number(total?.total||0),limit,offset,filters:{status,from,to}});
  }
  if(resource==='products'){
   // Include provider-inactive SKUs so admins can see why they are unavailable.
   // Health is joined by provider SKU; manual products remain visible as unknown.
   const rows=await c.env.DB.prepare(`SELECT p.*,
    MAX(COALESCE(p.cost_price,0),COALESCE((
      SELECT CASE
        WHEN pr.markup_type='fixed' THEN COALESCE(p.cost_price,0)+pr.markup_value
        WHEN pr.markup_type='percent' THEN -CAST(-(COALESCE(p.cost_price,0)*(1+pr.markup_value/100.0)) AS INTEGER)
        WHEN pr.markup_type='manual' THEN pr.markup_value
        ELSE p.selling_price
      END
      FROM price_rules pr
      WHERE (pr.scope='product' AND pr.scope_id=p.id)
         OR (pr.scope='category' AND pr.scope_id=p.category_id)
         OR (pr.scope='brand' AND lower(pr.scope_id)=lower(COALESCE(p.brand,'')))
         OR pr.scope='default'
      ORDER BY CASE pr.scope WHEN 'product' THEN 1 WHEN 'category' THEN 2 WHEN 'brand' THEN 3 ELSE 4 END,pr.updated_at DESC,pr.created_at DESC,pr.id DESC,
               pr.updated_at DESC,pr.created_at DESC,pr.id DESC
      LIMIT 1
    ),p.selling_price)) AS effective_selling_price,
    MAX(COALESCE(p.cost_price,0),COALESCE((
      SELECT CASE
        WHEN pr.markup_type='fixed' THEN COALESCE(p.cost_price,0)+pr.markup_value
        WHEN pr.markup_type='percent' THEN -CAST(-(COALESCE(p.cost_price,0)*(1+pr.markup_value/100.0)) AS INTEGER)
        WHEN pr.markup_type='manual' THEN pr.markup_value
        ELSE p.selling_price
      END
      FROM price_rules pr
      WHERE (pr.scope='product' AND pr.scope_id=p.id)
         OR (pr.scope='category' AND pr.scope_id=p.category_id)
         OR (pr.scope='brand' AND lower(pr.scope_id)=lower(COALESCE(p.brand,'')))
         OR pr.scope='default'
      ORDER BY CASE pr.scope WHEN 'product' THEN 1 WHEN 'category' THEN 2 WHEN 'brand' THEN 3 ELSE 4 END,pr.updated_at DESC,pr.created_at DESC,pr.id DESC,
               pr.updated_at DESC,pr.created_at DESC,pr.id DESC
      LIMIT 1
    ),p.selling_price))-COALESCE(p.cost_price,0) AS effective_margin,
    h.status AS availability_status,h.message AS availability_message,
    h.checked_at AS availability_checked_at,h.stock AS availability_stock
    FROM products p LEFT JOIN provider_product_health h ON h.provider_sku=p.provider_sku
    ORDER BY p.created_at DESC LIMIT ? OFFSET ?`).bind(limit,offset).all();
   return c.json({items:rows.results,limit,offset});
  }
  if(resource==='deposits'){
   const expiryNow=new Date().toISOString();
   await c.env.DB.prepare("UPDATE deposits SET status='expired',updated_at=?,admin_note=CASE WHEN admin_note IS NULL OR admin_note='' THEN 'Kode deposit kedaluwarsa otomatis setelah 24 jam.' ELSE admin_note || ' | Kode deposit kedaluwarsa otomatis setelah 24 jam.' END WHERE status='pending' AND julianday(COALESCE(expires_at,datetime(created_at,'+24 hours')))<=julianday(?)").bind(expiryNow,expiryNow).run();
   await cleanupTerminalDeposits(c.env);
   const status=String(c.req.query('status')||'all').trim().toLowerCase();
   if(!['pending','approved','rejected','cancelled','expired','all'].includes(status))return c.json({error:'Filter status deposit tidak valid'},400);
   const rawLimit=Number(c.req.query('limit')||50),rawOffset=Number(c.req.query('offset')||0);
   if(!Number.isSafeInteger(rawLimit)||rawLimit<1||!Number.isSafeInteger(rawOffset)||rawOffset<0)return c.json({error:'Pagination deposit tidak valid'},400);
   const depositLimit=Math.min(100,rawLimit),depositOffset=rawOffset;
   const where=status==='all'?'':'WHERE d.status=?';
   const args:any[]=status==='all'?[depositLimit,depositOffset]:[status,depositLimit,depositOffset];
   const [rows,summary]=await Promise.all([
    c.env.DB.prepare(`SELECT d.id,d.user_id,COALESCE(NULLIF(u.name,''),u.username) username,d.amount,d.method,d.status,d.expires_at,d.created_at,d.updated_at,d.admin_note,CASE WHEN d.proof_key IS NOT NULL AND d.proof_key<>'' THEN 1 ELSE 0 END has_proof FROM deposits d JOIN users u ON u.id=d.user_id ${where} ORDER BY CASE d.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 WHEN 'rejected' THEN 2 ELSE 3 END,d.created_at DESC LIMIT ? OFFSET ?`).bind(...args).all<any>(),
    c.env.DB.prepare("SELECT COUNT(*) total,COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) pending,COALESCE(SUM(CASE WHEN status='approved' THEN 1 ELSE 0 END),0) approved,COALESCE(SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END),0) rejected,COALESCE(SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END),0) cancelled,COALESCE(SUM(CASE WHEN status='expired' THEN 1 ELSE 0 END),0) expired FROM deposits").first<any>()
   ]);
   const settingsRow=await c.env.DB.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?').bind('member_deposit','payment_methods').first<any>();
   let paymentConfig:any={};try{paymentConfig=JSON.parse(String(settingsRow?.config_json||'{}'));}catch{paymentConfig={};}
   const bankRows=await c.env.DB.prepare('SELECT bank_name,account_number FROM bank_accounts').all<any>();
   const items=(rows.results||[]).map((row:any)=>{
    const method=String(row.method||'');let methodLabel='Metode tidak diketahui';
    if(method==='qris')methodLabel=String(paymentConfig.qris?.name||'QRIS').trim()||'QRIS';
    else if(method.startsWith('ewallet:')){const accountNumber=method.slice('ewallet:'.length);const wallet=Array.isArray(paymentConfig.ewallets)?paymentConfig.ewallets.find((item:any)=>String(item?.accountNumber||'').trim()===accountNumber):null;methodLabel=String(wallet?.name||'E-Wallet').trim()||'E-Wallet';}
    else if(method.startsWith('bank:')){const accountNumber=method.slice('bank:'.length);const bank=(bankRows.results||[]).find((item:any)=>String(item.account_number||'').trim()===accountNumber);methodLabel=bank?.bank_name?`Transfer Bank · ${bank.bank_name}`:'Transfer Bank';}
    return {...row,method_label:methodLabel};
   });
   return c.json({items,summary:{total:Number(summary?.total||0),pending:Number(summary?.pending||0),approved:Number(summary?.approved||0),rejected:Number(summary?.rejected||0),cancelled:Number(summary?.cancelled||0),expired:Number(summary?.expired||0)},status,limit:depositLimit,offset:depositOffset});
  }
  const select=resource==='users'?'u.id,u.username,u.email,u.phone,u.name,u.level,u.status,u.is_demo,u.upline_id,u.created_at,u.updated_at,COALESCE(w.balance,0) balance,CASE WHEN mps.pin_hash IS NOT NULL AND mps.pin_hash<>\'\' THEN 1 ELSE 0 END transaction_pin_configured,COALESCE(mps.pin_enabled,0) transaction_pin_enabled,COALESCE(mps.failed_attempts,0) transaction_pin_failed_attempts,mps.locked_until transaction_pin_locked_until':resource==='deposits'?'d.*,u.username':'*';
  const source=resource==='users'?'users u LEFT JOIN wallets w ON w.user_id=u.id LEFT JOIN member_transaction_security mps ON mps.user_id=u.id':resource==='deposits'?'deposits d LEFT JOIN users u ON u.id=d.user_id':resource;
  const orderBy=resource==='deposits'?'d.created_at':'created_at';
  const rows=await c.env.DB.prepare('SELECT '+select+' FROM '+source+' ORDER BY '+orderBy+' DESC LIMIT ? OFFSET ?').bind(limit,offset).all();
  return c.json({items:rows.results,limit,offset});
 });
}
app.post('/api/categories',async c=>{
 const b=await c.req.json<any>(),name=String(b.name||'').trim(),slug=String(b.slug||'').trim(),iconUrl=String(b.icon_url||'').trim(),providerKey=String(b.provider_key||'').trim().toLowerCase(),parentId=String(b.parent_id||'').trim()||null,sortOrder=Number(b.sort_order||0);
 if(!name||name.length>80)return c.json({error:'Nama kategori wajib diisi (maksimal 80 karakter)'},400);
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))return c.json({error:'Slug hanya boleh huruf kecil, angka, dan tanda hubung'},400);
 if(!Number.isSafeInteger(sortOrder)||sortOrder<0)return c.json({error:'Urutan kategori tidak valid'},400);
 if(iconUrl&&!/^https:\/\//i.test(iconUrl))return c.json({error:'URL ikon harus menggunakan HTTPS'},400);
 if(providerKey&&!/^[a-z0-9_-]{2,40}$/.test(providerKey))return c.json({error:'Kode penyedia tidak valid'},400);
 if(parentId&&!await c.env.DB.prepare('SELECT id FROM categories WHERE id=? AND parent_id IS NULL').bind(parentId).first())return c.json({error:'Kategori induk tidak ditemukan'},404);
 const id=crypto.randomUUID(),now=new Date().toISOString();
 try{await c.env.DB.prepare('INSERT INTO categories(id,name,slug,icon,sort_order,status,created_at,updated_at,icon_url,parent_id,provider_key) VALUES(?,?,?,NULL,? ,\'active\',?,?,?,?,?)').bind(id,name,slug,sortOrder,now,now,iconUrl||null,parentId,providerKey||null).run();}
 catch{return c.json({error:'Nama, slug, atau kode penyedia sudah digunakan'},409);}
 await audit(c,'category.create','category',id,{parent_id:parentId,provider_key:providerKey||null});
 return c.json({ok:true,id},201);
});
app.delete('/api/categories/:id',async c=>{
 const id=c.req.param('id');
 const row=await c.env.DB.prepare('SELECT id,name FROM categories WHERE id=?').bind(id).first<any>();
 if(!row)return c.json({error:'Kategori tidak ditemukan'},404);
 const [products,children]=await Promise.all([
  c.env.DB.prepare('SELECT COUNT(*) total FROM products WHERE category_id=?').bind(id).first<any>(),
  c.env.DB.prepare('SELECT COUNT(*) total FROM categories WHERE parent_id=?').bind(id).first<any>()
 ]);
 if(Number(products?.total||0)>0)return c.json({error:'Kategori masih digunakan produk. Nonaktifkan kategori, jangan hapus.'},409);
 if(Number(children?.total||0)>0)return c.json({error:'Kategori masih memiliki subkategori. Hapus atau pindahkan subkategori terlebih dahulu.'},409);
 await c.env.DB.prepare('DELETE FROM categories WHERE id=?').bind(id).run();
 await audit(c,'category.delete','category',id,{name:row.name});
 return c.json({ok:true});
});
app.patch('/api/categories/:id',async c=>{const id=c.req.param('id'),b=await c.req.json<any>(),allowed=['name','slug','icon','icon_url','parent_id','provider_key','sort_order','status'],sets=allowed.filter(k=>b[k]!==undefined);if(!sets.length)return c.json({error:'Tidak ada perubahan'},400);if(b.name!==undefined&&(typeof b.name!=='string'||!b.name.trim()||b.name.trim().length>80))return c.json({error:'Nama kategori wajib diisi (maksimal 80 karakter)'},400);if(b.slug!==undefined&&(typeof b.slug!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(b.slug)))return c.json({error:'Slug hanya boleh huruf kecil, angka, dan tanda hubung'},400);if(b.icon_url!==undefined&&b.icon_url&&!/^https:\/\//i.test(String(b.icon_url)))return c.json({error:'URL ikon harus menggunakan HTTPS'},400);if(b.provider_key!==undefined&&b.provider_key&&!/^[a-z0-9_-]{2,40}$/.test(String(b.provider_key).toLowerCase()))return c.json({error:'Kode penyedia tidak valid'},400);if(b.sort_order!==undefined&&(!Number.isSafeInteger(Number(b.sort_order))||Number(b.sort_order)<0))return c.json({error:'Urutan kategori tidak valid'},400);if(b.status!==undefined&&c.get('admin')?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat mengaktifkan atau menonaktifkan kategori untuk semua member'},403);if(b.status!==undefined&&!['active','inactive'].includes(b.status))return c.json({error:'Status kategori tidak valid'},400);if(b.parent_id){const parent=await c.env.DB.prepare('SELECT id FROM categories WHERE id=? AND parent_id IS NULL').bind(String(b.parent_id)).first();if(!parent||String(b.parent_id)===id)return c.json({error:'Kategori induk tidak valid'},400);}const exists=await c.env.DB.prepare('SELECT id FROM categories WHERE id=?').bind(id).first();if(!exists)return c.json({error:'Kategori tidak ditemukan'},404);try{await c.env.DB.prepare(`UPDATE categories SET ${sets.map(k=>`${k}=?`).join(',')},updated_at=? WHERE id=?`).bind(...sets.map(k=>k==='name'?String(b[k]).trim():k==='provider_key'?(String(b[k]||'').toLowerCase()||null):k==='icon'||k==='icon_url'||k==='parent_id'?(b[k]||null):k==='sort_order'?Number(b[k]):b[k]),new Date().toISOString(),id).run();}catch{return c.json({error:'Nama, slug, atau kode penyedia sudah digunakan'},409);}await audit(c,'category.update','category',id,{fields:sets,scope:b.status!==undefined?'all_members':'category_metadata'});return c.json({ok:true});});
app.get('/api/users/demo-account',async c=>{
 const admin=c.get('admin');
 if(admin?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat mengelola akun demo'},403);
 const row=await c.env.DB.prepare(`SELECT u.id,u.username,u.email,u.phone,u.name,u.status,u.is_demo,COALESCE(w.balance,0) wallet_balance,
 (SELECT COUNT(*) FROM transactions t WHERE t.user_id=u.id) transaction_count,
 (SELECT COUNT(*) FROM deposits d WHERE d.user_id=u.id)+(SELECT COUNT(*) FROM payment_transactions p WHERE p.user_id=u.id)+(SELECT COUNT(*) FROM wallet_ledger wl WHERE wl.user_id=u.id)+(SELECT COUNT(*) FROM commissions cm WHERE cm.user_id=u.id)+(SELECT COUNT(*) FROM commission_withdrawals cw WHERE cw.user_id=u.id) financial_activity_count
 FROM users u LEFT JOIN wallets w ON w.user_id=u.id
 WHERE u.username='demo' OR u.email='demo@demo.com' OR u.phone='08123456789' LIMIT 1`).first<any>();
 if(!row)return c.json({exists:false});
 if(Number(row.is_demo||0)!==1)return c.json({error:'Username, email, atau nomor demo sudah dipakai akun member lain. Data tidak diubah.'},409);
 return c.json({exists:true,...row});
});
app.post('/api/users/demo-account',async c=>{
 const admin=c.get('admin');
 if(admin?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat membuat akun demo'},403);
 const body=await c.req.json<any>().catch(()=>({}));
 const password=typeof body.password==='string'?body.password:'';
 if(password.length<8||password.length>128)return c.json({error:'Kata sandi akun demo wajib 8-128 karakter'},400);
 const username='demo',email='demo@demo.com',phone='08123456789',name='Demo NcPulsa';
 const existing=await c.env.DB.prepare('SELECT id,username,email,phone,is_demo,status FROM users WHERE username=? OR email=? OR phone=? LIMIT 1').bind(username,email,phone).first<any>();
 const now=new Date().toISOString(),passwordHash=await hashPassword(password);
 if(existing){
  const exact=existing.username===username&&existing.email===email&&existing.phone===phone&&Number(existing.is_demo||0)===1;
  if(!exact)return c.json({error:'Username, email, atau nomor demo sudah dipakai akun lain. Tidak ada data yang diubah.'},409);
  const [wallet,transactions]=await Promise.all([
   c.env.DB.prepare('SELECT balance FROM wallets WHERE user_id=?').bind(existing.id).first<any>(),
   c.env.DB.prepare('SELECT (SELECT COUNT(*) FROM transactions WHERE user_id=?)+(SELECT COUNT(*) FROM deposits WHERE user_id=?)+(SELECT COUNT(*) FROM payment_transactions WHERE user_id=?)+(SELECT COUNT(*) FROM wallet_ledger WHERE user_id=?)+(SELECT COUNT(*) FROM commissions WHERE user_id=?)+(SELECT COUNT(*) FROM commission_withdrawals WHERE user_id=?) n').bind(existing.id,existing.id,existing.id,existing.id,existing.id,existing.id).first<any>()
  ]);
  if(Number(wallet?.balance||0)!==0||Number(transactions?.n||0)>0)return c.json({error:'Akun demo memiliki saldo atau riwayat transaksi. Kata sandi tidak diubah agar data tidak terganggu.'},409);
  await c.env.DB.prepare('INSERT OR IGNORE INTO wallets(id,user_id,balance,updated_at) VALUES(?,?,0,?)').bind(crypto.randomUUID(),existing.id,now).run();
  await c.env.DB.prepare("UPDATE users SET password_hash=?,status='active',session_version=COALESCE(session_version,0)+1,updated_at=? WHERE id=? AND is_demo=1").bind(passwordHash,now,existing.id).run();
  await audit(c,'user.demo_account_password_updated','user',existing.id,{username,email,phone});
  return c.json({ok:true,created:false,exists:true,username,email,phone,name,level:'user',wallet_balance:0,message:'Kata sandi akun demo berhasil diperbarui.'});
 }
 const id=crypto.randomUUID(),walletId=crypto.randomUUID();
 try{
  await c.env.DB.batch([
   c.env.DB.prepare('INSERT INTO users(id,username,email,phone,name,password_hash,level,status,created_at,updated_at,is_demo) VALUES(?,?,?,?,?,?,\'user\',\'active\',?,?,1)').bind(id,username,email,phone,name,passwordHash,now,now),
   c.env.DB.prepare('INSERT INTO wallets(id,user_id,balance,updated_at) VALUES(?,?,0,?)').bind(walletId,id,now)
  ]);
 }catch{return c.json({error:'Akun demo gagal dibuat karena data bertabrakan atau database menolak perubahan.'},409);}
 await audit(c,'user.demo_account_created','user',id,{username,email,phone,wallet_balance:0,account_type:'read_only_demo'});
 return c.json({ok:true,created:true,username,email,phone,name,level:'user',wallet_balance:0,message:'Akun demo permanen berhasil dibuat. Akun hanya dapat melihat fitur dan tidak dapat bertransaksi.'},201);
});

app.delete('/api/users/:id/permanent',async c=>{
 const actor=c.get('admin');
 if(actor?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat menghapus akun secara permanen.'},403);
 const id=c.req.param('id');
 const member=await c.env.DB.prepare('SELECT id,username,email,phone,is_demo FROM users WHERE id=?').bind(id).first<any>();
 if(!member)return c.json({error:'Akun member tidak ditemukan.'},404);
 if(Number(member.is_demo||0)===1)return c.json({error:'Akun demo sistem dilindungi dan tidak dapat dihapus melalui menu ini.'},409);
 const [wallet,history]=await Promise.all([
  c.env.DB.prepare('SELECT COALESCE(balance,0) balance FROM wallets WHERE user_id=?').bind(id).first<any>(),
  c.env.DB.prepare(`SELECT
   (SELECT COUNT(*) FROM transactions WHERE user_id=?) transactions,
   (SELECT COUNT(*) FROM deposits WHERE user_id=?) deposits,
   (SELECT COUNT(*) FROM payment_transactions WHERE user_id=?) payments,
   (SELECT COUNT(*) FROM wallet_ledger WHERE user_id=?) wallet_ledger,
   (SELECT COUNT(*) FROM commissions WHERE user_id=?) commissions,
   (SELECT COUNT(*) FROM commission_ledger WHERE user_id=?) commission_ledger,
   (SELECT COUNT(*) FROM commission_withdrawals WHERE user_id=?) commission_withdrawals,
   (SELECT COUNT(*) FROM postpaid_inquiries WHERE user_id=?) postpaid_inquiries,
   (SELECT COUNT(*) FROM promotion_redemptions WHERE user_id=?) promotion_redemptions`).bind(id,id,id,id,id,id,id,id,id).first<any>()
 ]);
 const blockers:string[]=[];
 const balance=Number(wallet?.balance||0);
 if(balance!==0)blockers.push('Saldo wallet harus Rp0. Saldo saat ini Rp'+balance.toLocaleString('id-ID')+'.');
 const historyLabels:[string,string][]=[
  ['transactions','riwayat transaksi'],['deposits','riwayat deposit'],['payments','riwayat pembayaran'],
  ['wallet_ledger','mutasi saldo'],['commissions','riwayat komisi'],['commission_ledger','buku komisi'],
  ['commission_withdrawals','riwayat penarikan komisi'],['postpaid_inquiries','riwayat pengecekan tagihan'],
  ['promotion_redemptions','riwayat penggunaan promo']
 ];
 for(const [key,label] of historyLabels){const count=Number(history?.[key]||0);if(count>0)blockers.push('Akun masih memiliki '+count+' '+label+'.');}
 if(blockers.length)return c.json({error:'Akun tidak dapat dihapus permanen. '+blockers.join(' '),blockers},409);
 const [legacyIdentity,currentIdentity]=await Promise.all([
  c.env.DB.prepare('SELECT ktp_file_id,selfie_file_id FROM identity_verifications WHERE user_id=?').bind(id).first<any>(),
  c.env.DB.prepare('SELECT capture_object_key,selfie_object_key FROM member_identity_verifications WHERE user_id=?').bind(id).first<any>()
 ]);
 const driveFiles=[legacyIdentity?.ktp_file_id,legacyIdentity?.selfie_file_id,currentIdentity?.capture_object_key,currentIdentity?.selfie_object_key].filter((value,index,array)=>typeof value==='string'&&value.length>0&&array.indexOf(value)===index);
 try{for(const fileId of driveFiles)await deletePrivateDriveFile(c.env,String(fileId));}
 catch(e){console.error('PERMANENT_MEMBER_DELETE_DRIVE_FAILED',e instanceof Error?e.message:String(e));return c.json({error:'Dokumen identitas di Google Drive belum berhasil dihapus. Akun dan database belum dihapus; silakan coba lagi.'},503);}
 const now=new Date().toISOString();
 try{
  await c.env.DB.batch([
   c.env.DB.prepare('DELETE FROM support_messages WHERE ticket_id IN(SELECT id FROM support_tickets WHERE user_id=?)').bind(id),
   c.env.DB.prepare('DELETE FROM support_tickets WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM reseller_network WHERE upline_id=? OR downline_id=?').bind(id,id),
   c.env.DB.prepare('UPDATE users SET upline_id=NULL WHERE upline_id=? AND id<>?').bind(id,id),
   c.env.DB.prepare('DELETE FROM price_history WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM user_prices WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM member_pricing_settings WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM member_push_tokens WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM member_transaction_pin_otps WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM member_transaction_security WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM password_reset_codes WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM notifications WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM account_deletion_codes WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM account_deletion_requests WHERE user_id=?').bind(id),
   c.env.DB.prepare("DELETE FROM member_auth_otp_challenges WHERE (?<>'' AND identifier=?) OR (?<>'' AND identifier=?)").bind(String(member.email||''),String(member.email||''),String(member.phone||''),String(member.phone||'')),
   c.env.DB.prepare('DELETE FROM identity_verifications WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM member_identity_verifications WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM wallets WHERE user_id=?').bind(id),
   c.env.DB.prepare('DELETE FROM users WHERE id=?').bind(id),
   c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,ip,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,'user.permanent_delete','user',id,JSON.stringify({permanent:true,financial_history_count:0,identity_documents_deleted:driveFiles.length}),c.req.header('CF-Connecting-IP')||null,now)
  ]);
 }catch(e){
  console.error('PERMANENT_MEMBER_DELETE_DATABASE_FAILED',e instanceof Error?e.message:String(e));
  return c.json({error:'Penghapusan database gagal dan perubahan database dibatalkan. Silakan periksa relasi data akun sebelum mencoba kembali.'},409);
 }
 return c.json({ok:true,deleted:true,message:'Akun dan data terkait berhasil dihapus permanen dari database.'});
});

function duplicateMemberUpdateMessage(error: unknown): string {
 const detail = error instanceof Error ? error.message : String(error);
 if (detail.includes('DUPLICATE_USERNAME') || detail.includes('users.username')) return 'Username sudah digunakan oleh member lain. Gunakan username berbeda.';
 if (detail.includes('DUPLICATE_EMAIL') || detail.includes('users.email')) return 'Email sudah digunakan oleh member lain. Gunakan email berbeda.';
 if (detail.includes('DUPLICATE_PHONE')) return 'Nomor HP sudah digunakan oleh member lain. Gunakan nomor berbeda.';
 return 'Username, nomor HP, atau email sudah digunakan member lain. Periksa kembali data member.';
}
app.patch('/api/users/:id',async c=>{
 const id=c.req.param('id'),b=await c.req.json<any>(),allowed=['username','name','email','phone','level','status'],sets=allowed.filter(k=>b[k]!==undefined);
 if(!sets.length)return c.json({error:'Tidak ada perubahan'},400);
 if(b.username!==undefined){b.username=String(b.username).trim();if(!/^[A-Za-z0-9_.-]{3,40}$/.test(b.username))return c.json({error:'Username harus 3-40 karakter dan hanya berisi huruf, angka, titik, garis bawah, atau strip.'},400);}
 if(b.name!==undefined&&(typeof b.name!=='string'||!b.name.trim()||b.name.trim().length>100))return c.json({error:'Nama member wajib diisi (maksimal 100 karakter)'},400);
 if(b.email!==undefined&&b.email!==null&&b.email!==''){
  const currentEmail=await c.env.DB.prepare('SELECT email FROM users WHERE id=?').bind(id).first<any>();
  const emailUnchanged=String(b.email)===String(currentEmail?.email??'');
  if(!emailUnchanged&&(String(b.email).length>190||!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(String(b.email).trim())))return c.json({error:'Format email tidak valid'},400);
 }
 if(b.phone!==undefined){try{b.phone=normalizeIndonesianMobilePhone(b.phone);}catch(error){return c.json({error:error instanceof Error?error.message:'Nomor HP tidak valid'},400);}}
 if(b.email!==undefined&&b.email!==null)b.email=String(b.email).trim().toLowerCase();
 if(b.level!==undefined&&!['user','reseller','agen'].includes(b.level))return c.json({error:'Level member tidak valid'},400);
 if(b.status!==undefined&&!['active','inactive','blocked'].includes(b.status))return c.json({error:'Status member tidak valid'},400);
 const exists=await c.env.DB.prepare('SELECT id FROM users WHERE id=?').bind(id).first();
 if(!exists)return c.json({error:'Member tidak ditemukan'},404);
 try{await c.env.DB.prepare(`UPDATE users SET ${sets.map(k=>`${k}=?`).join(',')},updated_at=? WHERE id=?`).bind(...sets.map(k=>k==='name'?String(b[k]).trim():k==='email'?(b[k]||null):b[k]),new Date().toISOString(),id).run();}
 catch(error){return c.json({error:duplicateMemberUpdateMessage(error)},409);}
 await audit(c,'user.update','user',id,{fields:sets});return c.json({ok:true});
});
app.post('/api/users/:id/password',async c=>{const id=c.req.param('id'),b=await c.req.json<any>(),password=String(b.password||'');if(password.length<8||password.length>128)return c.json({error:'Password baru minimal 8 dan maksimal 128 karakter'},400);const exists=await c.env.DB.prepare('SELECT id FROM users WHERE id=?').bind(id).first();if(!exists)return c.json({error:'Member tidak ditemukan'},404);const hash=await hashPassword(password);await c.env.DB.prepare('UPDATE users SET password_hash=?,updated_at=? WHERE id=?').bind(hash,new Date().toISOString(),id).run();await audit(c,'user.password_reset','user',id);return c.json({ok:true});});
app.post('/api/users/:id/transaction-pin/unlock',async c=>{
 const actor=c.get('admin'),id=c.req.param('id');
 if(actor?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat membuka kunci PIN transaksi member'},403);
 const member=await c.env.DB.prepare('SELECT id FROM users WHERE id=?').bind(id).first();
 if(!member)return c.json({error:'Member tidak ditemukan'},404);
 const security=await c.env.DB.prepare('SELECT pin_hash,locked_until FROM member_transaction_security WHERE user_id=?').bind(id).first<any>();
 if(!security?.pin_hash)return c.json({error:'Member belum memiliki PIN transaksi'},409);
 const now=new Date().toISOString();
 await c.env.DB.prepare('UPDATE member_transaction_security SET failed_attempts=0,locked_until=NULL,updated_at=? WHERE user_id=?').bind(now,id).run();
 await audit(c,'member.transaction_pin.unlock','user',id,{had_active_lock:!!security.locked_until});
 return c.json({ok:true,message:'Kunci PIN transaksi berhasil dibuka.'});
});
app.post('/api/users/:id/transaction-pin/reset',async c=>{
 const actor=c.get('admin'),id=c.req.param('id');
 if(actor?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat mereset PIN transaksi member'},403);
 const member=await c.env.DB.prepare('SELECT id FROM users WHERE id=?').bind(id).first();
 if(!member)return c.json({error:'Member tidak ditemukan'},404);
 const security=await c.env.DB.prepare('SELECT pin_hash FROM member_transaction_security WHERE user_id=?').bind(id).first<any>();
 if(!security?.pin_hash)return c.json({error:'Member belum memiliki PIN transaksi'},409);
 const now=new Date().toISOString();
 await c.env.DB.batch([
  c.env.DB.prepare('UPDATE member_transaction_security SET pin_hash=NULL,pin_enabled=0,failed_attempts=0,locked_until=NULL,updated_at=? WHERE user_id=?').bind(now,id),
  c.env.DB.prepare('UPDATE member_transaction_pin_otps SET used_at=? WHERE user_id=? AND used_at IS NULL').bind(now,id)
 ]);
 await audit(c,'member.transaction_pin.reset','user',id,{pin_removed:true,biometric_revoked:true});
 return c.json({ok:true,configured:false,enabled:false,biometric_revoked:true,message:'PIN transaksi dan akses biometrik berhasil direset. Member dapat mengatur PIN baru melalui OTP email.'});
});
app.patch('/api/products/bulk-status',async c=>{
 const b=await c.req.json<any>(),status=String(b.status||'');
 if(!['active','inactive'].includes(status))return c.json({error:'Status massal tidak valid'},400);
 const now=new Date().toISOString();
 const result=await c.env.DB.prepare('UPDATE products SET status=?,updated_at=? WHERE provider_active=1 OR provider_sku IS NULL').bind(status,now).run();
 await audit(c,'product.bulk_status','products',status,{status,affected:Number(result.meta.changes||0)});
 return c.json({ok:true,status,affected:Number(result.meta.changes||0)});
});
app.delete('/api/products',async c=>{
 const protectedRow=await c.env.DB.prepare('SELECT COUNT(*) total FROM products p WHERE EXISTS(SELECT 1 FROM transactions t WHERE t.product_id=p.id) OR EXISTS(SELECT 1 FROM postpaid_inquiries pi WHERE pi.product_id=p.id)').first<any>();
 const totalRow=await c.env.DB.prepare('SELECT COUNT(*) total FROM products').first<any>();
 const protectedCount=Number(protectedRow?.total||0),total=Number(totalRow?.total||0);
 const eligible="product_id IN (SELECT p.id FROM products p WHERE NOT EXISTS(SELECT 1 FROM transactions t WHERE t.product_id=p.id) AND NOT EXISTS(SELECT 1 FROM postpaid_inquiries pi WHERE pi.product_id=p.id))";
 await c.env.DB.batch([
  c.env.DB.prepare('DELETE FROM user_prices WHERE '+eligible),
  c.env.DB.prepare('DELETE FROM price_history WHERE '+eligible),
  c.env.DB.prepare("DELETE FROM price_rules WHERE scope='product' AND scope_id IN (SELECT p.id FROM products p WHERE NOT EXISTS(SELECT 1 FROM transactions t WHERE t.product_id=p.id) AND NOT EXISTS(SELECT 1 FROM postpaid_inquiries pi WHERE pi.product_id=p.id))"),
  c.env.DB.prepare('DELETE FROM products WHERE NOT EXISTS(SELECT 1 FROM transactions t WHERE t.product_id=products.id) AND NOT EXISTS(SELECT 1 FROM postpaid_inquiries pi WHERE pi.product_id=products.id)')
 ]);
 const remaining=await c.env.DB.prepare('SELECT COUNT(*) total FROM products').first<any>();
 const deleted=Math.max(0,total-Number(remaining?.total||0));
 await audit(c,'product.bulk_delete','products','all',{deleted,protected:protectedCount});
 return c.json({ok:true,deleted,protected:protectedCount,total});
});
app.post('/api/products',async c=>{const b=await c.req.json<any>();const cost=Number(b.cost_price),selling=Number(b.selling_price),identityGate=b.requires_identity_verification===true||b.requires_identity_verification===1?1:0,promoFlag=b.is_promo===true||b.is_promo===1?1:0;if(!b.name||!b.category_id||!Number.isSafeInteger(cost)||!Number.isSafeInteger(selling)||cost<0||selling<cost)return c.json({error:'Nama, kategori, dan harga wajib berupa bilangan bulat; harga jual tidak boleh di bawah harga modal'},400);const id=crypto.randomUUID(),now=new Date().toISOString();await c.env.DB.prepare('INSERT INTO products(id,provider_sku,name,category_id,brand,cost_price,selling_price,pricing_mode,status,product_type,requires_identity_verification,is_promo,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,b.provider_sku||null,b.name,b.category_id,b.brand||null,cost,selling,b.pricing_mode==='manual'?'manual':'automatic',b.status==='inactive'?'inactive':'active',b.product_type||'prepaid',identityGate,promoFlag,now,now).run();await audit(c,'product.create','product',id,{requires_identity_verification:identityGate,is_promo:promoFlag});return c.json({id},201);});
app.delete('/api/products/:id',async c=>{
 const id=c.req.param('id');
 const product=await c.env.DB.prepare('SELECT id,name FROM products WHERE id=?').bind(id).first<any>();
 if(!product)return c.json({error:'Produk tidak ditemukan'},404);
 const used=await c.env.DB.prepare('SELECT COUNT(*) total FROM transactions WHERE product_id=?').bind(id).first<any>();
 const inquiries=await c.env.DB.prepare('SELECT COUNT(*) total FROM postpaid_inquiries WHERE product_id=?').bind(id).first<any>();
 if(Number(used?.total||0)>0||Number(inquiries?.total||0)>0)return c.json({error:'Produk masih memiliki riwayat transaksi atau inquiry pascabayar sehingga tidak dapat dihapus permanen. Nonaktifkan produk untuk menyembunyikannya.'},409);
 await c.env.DB.batch([
  c.env.DB.prepare('DELETE FROM user_prices WHERE product_id=?').bind(id),
  c.env.DB.prepare('DELETE FROM price_history WHERE product_id=?').bind(id),
  c.env.DB.prepare("DELETE FROM price_rules WHERE scope='product' AND scope_id=?").bind(id),
  c.env.DB.prepare('DELETE FROM products WHERE id=?').bind(id)
 ]);
 await audit(c,'product.delete','product',id,{name:String(product.name||'')});
 return c.json({ok:true});
});
app.patch('/api/products/:id',async c=>{const id=c.req.param('id'),b=await c.req.json<any>();const allowed=['name','brand','cost_price','selling_price','status','pricing_mode','category_id','requires_identity_verification','is_promo'];const sets=allowed.filter(k=>b[k]!==undefined);if(!sets.length)return c.json({error:'Tidak ada perubahan'},400);if(b.status!==undefined&&!['active','inactive'].includes(b.status))return c.json({error:'Status produk tidak valid'},400);if(b.requires_identity_verification!==undefined&&![true,false,0,1].includes(b.requires_identity_verification))return c.json({error:'Pengaturan verifikasi identitas tidak valid'},400);if(b.is_promo!==undefined&&![true,false,0,1].includes(b.is_promo))return c.json({error:'Pengaturan promo tidak valid'},400);if(sets.some(k=>['cost_price','selling_price'].includes(k)&&(!Number.isSafeInteger(Number(b[k]))||Number(b[k])<0)))return c.json({error:'Harga harus bilangan bulat non-negatif'},400);const current=await c.env.DB.prepare('SELECT cost_price,selling_price FROM products WHERE id=?').bind(id).first<any>();if(!current)return c.json({error:'Produk tidak ditemukan'},404);const nextCost=sets.includes('cost_price')?Number(b.cost_price):Number(current.cost_price),nextSelling=sets.includes('selling_price')?Number(b.selling_price):Number(current.selling_price);if(nextSelling<nextCost)return c.json({error:'Harga jual tidak boleh di bawah harga modal'},400);await c.env.DB.prepare(`UPDATE products SET ${sets.map(k=>`${k}=?`).join(',')},updated_at=? WHERE id=?`).bind(...sets.map(k=>(k==='requires_identity_verification'||k==='is_promo')?(b[k]===true||b[k]===1?1:0):b[k]),new Date().toISOString(),id).run();await audit(c,'product.update','product',id,{fields:sets});return c.json({ok:true});});
app.get('/api/identity-verifications',async c=>{
 const limit=Math.min(100,Math.max(1,Number(c.req.query('limit')||50)));
 const status=String(c.req.query('status')||'').trim();
 if(status&&!['pending','approved','rejected'].includes(status))return c.json({error:'Filter status tidak valid'},400);
 const rows=await c.env.DB.prepare(`SELECT v.id,v.user_id,v.nik_last4,v.nik_encrypted,v.ktp_name_encrypted,v.ocr_status,v.ocr_confidence,v.privacy_consent_at,v.status,v.submitted_at,v.reviewed_at,v.review_note,u.username,u.name,u.phone,u.email,a.username reviewer
  FROM member_identity_verifications v JOIN users u ON u.id=v.user_id LEFT JOIN admins a ON a.id=v.reviewed_by
  WHERE (?='' OR v.status=?) ORDER BY CASE v.status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END,v.submitted_at DESC LIMIT ?`)
  .bind(status,status,limit).all<any>();
 const items=await Promise.all((rows.results||[]).map(async(row:any)=>{
  const [nik,ktp_name]=await Promise.all([
   row.nik_encrypted?decryptSecret(String(row.nik_encrypted),c.env.SESSION_SECRET).catch(()=>null):null,
   row.ktp_name_encrypted?decryptSecret(String(row.ktp_name_encrypted),c.env.SESSION_SECRET).catch(()=>null):null
  ]);
  const item={...row,nik,ktp_name};
  delete item.nik_encrypted;delete item.ktp_name_encrypted;
  return item;
 }));
 return c.json({items});
});
app.get('/api/identity-verifications/:id/photo/:kind',async c=>{
 const id=c.req.param('id'),kind=c.req.param('kind');
 if(!['ktp','selfie'].includes(kind))return c.json({error:'Jenis foto tidak valid'},400);
 const row=await c.env.DB.prepare('SELECT user_id,capture_object_key,selfie_object_key FROM member_identity_verifications WHERE id=?').bind(id).first<any>();
 if(!row)return c.json({error:'Pengajuan verifikasi tidak ditemukan'},404);
 const fileId=kind==='ktp'?row.capture_object_key:row.selfie_object_key;
 if(typeof fileId!=='string'||!fileId)return c.json({error:'ID file Google Drive untuk foto ini belum tersedia'},404);
 try{
  // Semua foto identitas NcPulsa disimpan privat di Google Drive.
  // Tidak ada fallback atau pembacaan dari Firebase Storage.
  const photo=await downloadPrivateDriveFile(c.env,String(fileId));
  const bytes=await photo.arrayBuffer();
  if(bytes.byteLength<4||bytes.byteLength>8*1024*1024)return c.json({error:'Ukuran foto verifikasi tidak valid'},415);
  const signature=new Uint8Array(bytes.slice(0,3));
  if(signature[0]!==0xff||signature[1]!==0xd8||signature[2]!==0xff)return c.json({error:'Berkas verifikasi bukan JPEG yang valid'},415);
  await audit(c,'identity_verification.photo_view','member_identity_verification',id,{kind});
  return new Response(bytes,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
 }catch(error){
  console.error('IDENTITY_PHOTO_PROXY_FAILED',error instanceof Error?error.message:'unknown');
  return c.json({error:'Foto verifikasi belum dapat dibuka dari penyimpanan privat'},503);
 }
});
app.patch('/api/identity-verifications/:id/decision',async c=>{
 const id=c.req.param('id'),b=await c.req.json<any>().catch(()=>({}));
 const decision=String(b.decision||''),note=String(b.note||'').trim(),admin=c.get('admin');
 if(!['approved','rejected'].includes(decision))return c.json({error:'Keputusan verifikasi harus approved atau rejected'},400);
 if(note.length>500)return c.json({error:'Catatan maksimal 500 karakter'},400);if(decision==='rejected'&&!note)return c.json({error:'Alasan penolakan wajib diisi agar member dapat memperbaiki pengajuan.'},400);
 const current=await c.env.DB.prepare('SELECT id,user_id,status FROM member_identity_verifications WHERE id=?').bind(id).first<any>();
 if(!current)return c.json({error:'Pengajuan verifikasi tidak ditemukan'},404);
 if(current.status!=='pending')return c.json({error:'Pengajuan sudah ditinjau. Muat ulang daftar untuk melihat status terbaru.'},409);
 const now=new Date().toISOString();
 const updated=await c.env.DB.prepare("UPDATE member_identity_verifications SET status=?,reviewed_at=?,reviewed_by=?,review_note=?,updated_at=? WHERE id=? AND status='pending'")
  .bind(decision,now,admin.id,note||null,now,id).run();
 if(!updated.meta.changes)return c.json({error:'Pengajuan telah diproses admin lain'},409);
 await audit(c,'identity_verification.'+decision,'member_identity_verification',id,{user_id:current.user_id,nik_last4_only:true,has_note:!!note});
 return c.json({ok:true,status:decision});
});
app.get('/api/wallets',async c=>{const search=String(c.req.query('search')||'').trim().slice(0,100),limit=Math.min(100,Math.max(1,Number(c.req.query('limit')||50))),offset=Math.max(0,Number(c.req.query('offset')||0)),term='%'+search+'%';const rows=await c.env.DB.prepare('SELECT u.id,u.username,u.name,u.email,u.phone,u.level,u.status,COALESCE(w.balance,0) balance FROM users u LEFT JOIN wallets w ON w.user_id=u.id WHERE (? = \'\' OR u.username LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.name LIKE ?) ORDER BY u.created_at DESC LIMIT ? OFFSET ?').bind(search,term,term,term,term,limit,offset).all<any>();return c.json({items:rows.results||[],limit,offset,search});});
app.post('/api/wallet/adjust',async c=>{const b=await c.req.json<any>(),userId=String(b.user_id||''),amount=Math.trunc(Number(b.amount)),reason=typeof b.reason==='string'?b.reason.trim():'';if(!userId||!Number.isSafeInteger(amount)||amount<=0||!['credit','debit'].includes(b.direction)||reason.length<5||reason.length>180)return c.json({error:'Member, nominal positif, jenis perubahan, dan alasan 5-180 karakter wajib diisi'},400);const member=await c.env.DB.prepare('SELECT id FROM users WHERE id=?').bind(userId).first();if(!member)return c.json({error:'Member tidak ditemukan'},404);const id=crypto.randomUUID(),now=new Date().toISOString(),delta=b.direction==='debit'?-amount:amount;let result;if(b.direction==='credit'){result=await c.env.DB.batch([c.env.DB.prepare('INSERT INTO wallets(id,user_id,balance,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET balance=wallets.balance+excluded.balance,updated_at=excluded.updated_at').bind(crypto.randomUUID(),userId,amount,now),c.env.DB.prepare('INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) VALUES(?,?,?,\'credit\',\'admin_adjustment\',?,?,?)').bind(id,userId,amount,id,reason,now)]);}else{result=await c.env.DB.batch([c.env.DB.prepare('UPDATE wallets SET balance=balance-?,updated_at=? WHERE user_id=? AND balance>=?').bind(amount,now,userId,amount),c.env.DB.prepare('INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) SELECT ?,?,? ,\'debit\',\'admin_adjustment\',?,?,? WHERE changes()=1').bind(id,userId,amount,id,reason,now)]);if(!result[0].meta.changes)return c.json({error:'Saldo member tidak mencukupi untuk dikurangi'},409);}await audit(c,'wallet.adjust','user',userId,{amount:delta,reason,direction:b.direction});const wallet=await c.env.DB.prepare('SELECT balance FROM wallets WHERE user_id=?').bind(userId).first<any>();return c.json({ok:true,ledger_id:id,balance:Number(wallet?.balance||0)});});
app.get('/api/deposits/payment-settings',async c=>{
 const row=await c.env.DB.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?').bind('member_deposit','payment_methods').first<any>();
 let config:any={};try{config=JSON.parse(String(row?.config_json||'{}'));}catch{}
 const qris=config.qris&&typeof config.qris==='object'?config.qris:{};
 return c.json({qris:{name:typeof qris.name==='string'?qris.name:'',imageUrl:typeof qris.imageUrl==='string'?qris.imageUrl:'',enabled:qris.enabled===true},ewallets:Array.isArray(config.ewallets)?config.ewallets:[]});
});
app.put('/api/deposits/payment-settings',async c=>{
 const body=await c.req.json<any>().catch(()=>null);
 if(!body||typeof body!=='object')return c.json({error:'Format pengaturan tidak valid'},400);
 const qrisName=String(body.qris?.name||'').trim();
 const imageUrl=String(body.qris?.imageUrl||'').trim();
 if(qrisName.length>60)return c.json({error:'Nama QRIS maksimal 60 karakter'},400);
 if(imageUrl.length>2048)return c.json({error:'URL gambar QRIS terlalu panjang'},400);
 if(imageUrl){try{const url=new URL(imageUrl);if(url.protocol!=='https:')return c.json({error:'URL QRIS harus menggunakan HTTPS'},400);}catch{return c.json({error:'URL gambar QRIS tidak valid'},400);}}
 const qrisEnabled=body.qris?.enabled===true;
 if(qrisEnabled&&(!qrisName||!imageUrl))return c.json({error:'Lengkapi nama dan URL gambar QRIS sebelum mengaktifkannya'},400);
 if(!Array.isArray(body.ewallets)||body.ewallets.length>20)return c.json({error:'Daftar E-Wallet tidak valid atau melebihi 20 metode'},400);
 const ewallets=[];
 for(let i=0;i<body.ewallets.length;i++){
  const item=body.ewallets[i];if(!item||typeof item!=='object')return c.json({error:'Data E-Wallet tidak valid'},400);
  const name=String(item.name||'').trim(),accountNumber=String(item.accountNumber||'').trim(),accountName=String(item.accountName||'').trim(),enabled=item.enabled===true;
  if(name.length>60||accountNumber.length>40||accountName.length>100)return c.json({error:'Data E-Wallet terlalu panjang'},400);
  if(enabled&&(!name||!accountNumber||!accountName))return c.json({error:'Lengkapi nama, nomor tujuan, dan nama pemilik sebelum mengaktifkan E-Wallet'},400);
  ewallets.push({id:String(item.id||crypto.randomUUID()).slice(0,80),name,accountNumber,accountName,enabled});
 }
 const config={qris:{name:qrisName,imageUrl,enabled:qrisEnabled},ewallets};
 const now=new Date().toISOString();
 await c.env.DB.prepare('INSERT INTO provider_settings(id,provider,mode,config_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(provider,mode) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at')
 .bind(crypto.randomUUID(),'member_deposit','payment_methods',JSON.stringify(config),now).run();
 await audit(c,'deposit.payment_settings_updated','deposit_payment_settings','member_deposit',{qrisEnabled,ewalletCount:ewallets.length});
 return c.json({ok:true,...config});
});
app.post('/api/deposits/:id/decision',async c=>{const id=c.req.param('id'),b=await c.req.json<any>();if(!['approved','rejected'].includes(b.decision))return c.json({error:'Keputusan tidak valid'},400);const dep=await c.env.DB.prepare('SELECT * FROM deposits WHERE id=?').bind(id).first<any>();if(!dep||dep.status!=='pending')return c.json({error:'Deposit tidak ditemukan atau sudah diproses'},409);const now=new Date().toISOString();const depositExpiry=dep.expires_at?Date.parse(dep.expires_at):Date.parse(dep.created_at)+24*60*60*1000;if(Number.isFinite(depositExpiry)&&depositExpiry<=Date.now()){await c.env.DB.prepare("UPDATE deposits SET status='expired',updated_at=?,admin_note=CASE WHEN admin_note IS NULL OR admin_note='' THEN 'Kode deposit kedaluwarsa otomatis setelah 24 jam.' ELSE admin_note || ' | Kode deposit kedaluwarsa otomatis setelah 24 jam.' END WHERE id=? AND status='pending'").bind(now,id).run();return c.json({error:'Kode deposit sudah kedaluwarsa. Jangan setujui transfer ini.'},409);}if(b.decision==='approved'){const ledger=crypto.randomUUID();const results=await c.env.DB.batch([c.env.DB.prepare('UPDATE deposits SET status="approved",admin_note=?,reviewed_at=?,updated_at=? WHERE id=? AND status="pending"').bind(b.note||null,now,now,id),c.env.DB.prepare('INSERT INTO wallets(id,user_id,balance,updated_at) SELECT ?,?,?,? WHERE changes()=1 ON CONFLICT(user_id) DO UPDATE SET balance=wallets.balance+excluded.balance,updated_at=excluded.updated_at').bind(crypto.randomUUID(),dep.user_id,dep.amount,now),c.env.DB.prepare('INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) SELECT ?,?,?,"credit","deposit",?,?,? WHERE changes()=1').bind(ledger,dep.user_id,dep.amount,id,'Deposit disetujui',now)]);if(!results[0].meta.changes||!results[1].meta.changes||!results[2].meta.changes)return c.json({error:'Gagal memproses deposit; periksa wallet pengguna'},409);}else{await c.env.DB.prepare('UPDATE deposits SET status="rejected",admin_note=?,reviewed_at=? WHERE id=? AND status="pending"').bind(b.note||null,now,id).run();try{await cleanupTerminalDeposits(c.env);}catch(error){console.error('REJECTED_DEPOSIT_CLEANUP_ERROR',error instanceof Error?error.message:String(error));}}await audit(c,`deposit.${b.decision}`,'deposit',id);try{const title=b.decision==='approved'?'Deposit berhasil diterima':'Deposit ditolak';const body=b.decision==='approved'?'Deposit sebesar '+new Intl.NumberFormat('id-ID').format(Number(dep.amount))+' berhasil masuk ke saldo NcPulsa.':'Permintaan deposit Anda ditolak.'+(b.note?' Catatan: '+String(b.note).slice(0,180):'');await notifyMember(c.env,dep.user_id,title,body,{event:'deposit_'+b.decision,deposit_id:id,status:b.decision});}catch(error){console.error('DEPOSIT_DECISION_NOTIFICATION_ERROR',error instanceof Error?error.message:String(error));}return c.json({ok:true});});
// Persistent price rules: one active rule for each scope/target.
app.get('/api/pricing/rules',async c=>{
 const rows=await c.env.DB.prepare("SELECT id,scope,scope_id,level,markup_type,markup_value,created_at,updated_at FROM price_rules ORDER BY CASE scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END,updated_at DESC,created_at DESC,id DESC").all<any>();
 return c.json({items:rows.results||[]});
});
app.post('/api/pricing/rules',async c=>{
 const b=await c.req.json<any>();
 const scope=String(b.scope||''),type=String(b.markup_type||''),value=Number(b.markup_value);
 if(!['default','level','product','category','brand'].includes(scope))return c.json({error:'Pilihan cakupan aturan tidak valid'},400);
 if(!['fixed','percent','manual'].includes(type))return c.json({error:'Jenis harga tidak valid'},400);
 if(!Number.isSafeInteger(value)||value<0||value>1000000000||(type==='percent'&&value>500))return c.json({error:type==='percent'?'Persentase maksimal 500%':'Nilai harus angka bulat dari 0 sampai 1.000.000.000'},400);
 const level=scope==='level'?String(b.level||'').trim().toLowerCase():'';
 const scopeId=['product','category','brand'].includes(scope)?String(b.scope_id||'').trim():'';
 if(scope==='level'&&!level)return c.json({error:'Nama level wajib diisi'},400);
 if(['product','category','brand'].includes(scope)&&!scopeId)return c.json({error:'ID atau nama target wajib diisi'},400);
 if(scope==='product'){
  const found=await c.env.DB.prepare('SELECT id FROM products WHERE id=?').bind(scopeId).first();
  if(!found)return c.json({error:'ID produk tidak ditemukan'},404);
 }
 if(scope==='category'){
  const found=await c.env.DB.prepare('SELECT id FROM categories WHERE id=?').bind(scopeId).first();
  if(!found)return c.json({error:'ID kategori tidak ditemukan'},404);
 }
 const id=crypto.randomUUID(),now=new Date().toISOString();
 const remove=scope==='default'
  ?c.env.DB.prepare("DELETE FROM price_rules WHERE scope='default'")
  :scope==='level'
   ?c.env.DB.prepare("DELETE FROM price_rules WHERE scope='level' AND level=?").bind(level)
   :c.env.DB.prepare("DELETE FROM price_rules WHERE scope=? AND scope_id=?").bind(scope,scopeId);
 await c.env.DB.batch([remove,c.env.DB.prepare('INSERT INTO price_rules(id,scope,scope_id,level,markup_type,markup_value,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').bind(id,scope,scopeId||null,level||null,type,value,now,now)]);
 await audit(c,'pricing.rule_saved','price_rule',id,{scope,scope_id:scopeId||null,level:level||null,markup_type:type,markup_value:value});
 return c.json({ok:true,id});
});
// --- Pricing engine: explicit priority user > level > product/category/brand > default.
async function quotePrice(db:D1Database,userId:string,productId:string){
 const row=await db.prepare(`SELECT p.*,u.level FROM products p JOIN users u ON u.id=? WHERE p.id=? AND p.status='active' AND u.status='active'`).bind(userId,productId).first<any>();
 if(!row)throw new Error('Produk atau pengguna tidak aktif/tidak ditemukan');
 const custom=await db.prepare('SELECT selling_price FROM user_prices WHERE user_id=? AND product_id=?').bind(userId,productId).first<any>();
 if(custom){const customPrice=Number(custom.selling_price);if(Number.isSafeInteger(customPrice)&&customPrice>=Number(row.cost_price))return {cost_price:Number(row.cost_price),selling_price:customPrice,source:'user_override',product:row};}
 const rule=await db.prepare(`SELECT * FROM price_rules WHERE (scope='level' AND level=?) OR (scope='product' AND scope_id=?) OR (scope='category' AND scope_id=?) OR (scope='brand' AND scope_id=?) OR scope='default' ORDER BY CASE scope WHEN 'level' THEN 1 WHEN 'product' THEN 2 WHEN 'category' THEN 3 WHEN 'brand' THEN 4 ELSE 5 END,updated_at DESC,created_at DESC,id DESC LIMIT 1`).bind(row.level,productId,row.category_id,row.brand||'').first<any>();
 let price=Number(row.selling_price);
 if(rule){if(rule.markup_type==='fixed')price=Number(row.cost_price)+Number(rule.markup_value);else if(rule.markup_type==='percent')price=Math.ceil(Number(row.cost_price)*(1+Number(rule.markup_value)/100));else if(rule.markup_type==='manual')price=Number(rule.markup_value);}else if(row.pricing_mode==='manual'){price=Number(row.selling_price);}
 if(!Number.isSafeInteger(price))throw new Error('Aturan harga menghasilkan harga tidak valid');
 // Never sell below provider cost: invalid legacy markup is safely clamped to break-even.
 price=Math.max(Number(row.cost_price),price);
 return {cost_price:Number(row.cost_price),selling_price:price,source:rule?`rule_${rule.scope}`:row.pricing_mode==='manual'?'manual_product':'product_default',product:row};
}
app.get('/api/pricing/quote',async c=>{try{const q=await quotePrice(c.env.DB,String(c.req.query('user_id')||''),String(c.req.query('product_id')||''));return c.json({cost_price:q.cost_price,selling_price:q.selling_price,profit:q.selling_price-q.cost_price,source:q.source});}catch(e){return c.json({error:e instanceof Error?e.message:'Harga gagal dihitung'},400);}});
app.put('/api/pricing/user/:userId/:productId',async c=>{const b=await c.req.json<any>(),price=Number(b.selling_price);if(!Number.isSafeInteger(price)||price<0)return c.json({error:'Harga jual harus bilangan bulat non-negatif'},400);const {userId,productId}=c.req.param();const product=await c.env.DB.prepare('SELECT cost_price FROM products WHERE id=?').bind(productId).first<any>();if(!product)return c.json({error:'Produk tidak ditemukan'},404);if(price<Number(product.cost_price))return c.json({error:'Harga khusus member tidak boleh di bawah harga modal'},400);const user=await c.env.DB.prepare('SELECT id FROM users WHERE id=?').bind(userId).first<any>();if(!user)return c.json({error:'Member tidak ditemukan'},404);const old=await c.env.DB.prepare('SELECT selling_price FROM user_prices WHERE user_id=? AND product_id=?').bind(userId,productId).first<any>();const now=new Date().toISOString();await c.env.DB.batch([c.env.DB.prepare('INSERT INTO user_prices(id,user_id,product_id,selling_price,created_at,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,product_id) DO UPDATE SET selling_price=excluded.selling_price,updated_at=excluded.updated_at').bind(crypto.randomUUID(),userId,productId,price,now,now),c.env.DB.prepare('INSERT INTO price_history(id,product_id,user_id,old_price,new_price,source,changed_by,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),productId,userId,old?.selling_price??null,price,'user_override',c.get('admin').id,now)]);await audit(c,'pricing.user_override','product',productId,{user_id:userId,price});return c.json({ok:true});});
app.post('/api/transactions/create',async c=>c.json({error:'Pembelian belum diaktifkan. Integrasi API sedang diuji tanpa transaksi.'},503));
app.post('/api/deposits',async c=>{const b=await c.req.json<any>(),amount=Math.trunc(Number(b.amount)),userId=String(b.user_id||'');if(!userId||!Number.isSafeInteger(amount)||amount<1000||amount>100000000)return c.json({error:'Nominal deposit minimal Rp1.000 dan maksimal Rp100.000.000'},400);const user=await c.env.DB.prepare('SELECT id FROM users WHERE id=? AND status="active"').bind(userId).first();if(!user)return c.json({error:'Pengguna tidak aktif/tidak ditemukan'},404);const id=crypto.randomUUID(),now=new Date().toISOString(),ref=`DEP-${Date.now()}-${crypto.randomUUID().slice(0,6).toUpperCase()}`;await c.env.DB.prepare('INSERT INTO deposits(id,user_id,amount,method,reference_code,status,created_at,updated_at) VALUES(?,?,?,?,?,"pending",?,?)').bind(id,userId,amount,'bank_transfer',ref,now,now).run();await audit(c,'deposit.created','deposit',id,{amount,user_id:userId});return c.json({id,reference_code:ref,amount,status:'pending'},201);});
app.get('/api/deposits/:id/proof',async c=>{const files=c.env.FILES;if(!files)return c.json({error:'Penyimpanan bukti belum dikonfigurasi'},503);const dep=await c.env.DB.prepare('SELECT proof_key FROM deposits WHERE id=?').bind(c.req.param('id')).first<any>();if(!dep?.proof_key)return c.json({error:'Bukti deposit tidak ditemukan'},404);const obj=await files.get(dep.proof_key);if(!obj)return c.json({error:'File bukti sudah tidak tersedia'},404);const headers=new Headers();obj.writeHttpMetadata(headers);headers.set('Cache-Control','private, no-store');headers.set('Content-Disposition','inline');return new Response(obj.body,{headers});});
app.post('/api/deposits/:id/proof',async c=>{const files=c.env.FILES;if(!files)return c.json({error:'Penyimpanan bukti belum dikonfigurasi'},503);const dep=await c.env.DB.prepare('SELECT id,status FROM deposits WHERE id=?').bind(c.req.param('id')).first<any>();if(!dep||dep.status!=='pending')return c.json({error:'Deposit tidak ditemukan atau sudah diproses'},404);const form=await c.req.formData(),file=form.get('file');if(!(file instanceof File))return c.json({error:'File bukti wajib diunggah'},400);if(file.size>5*1024*1024)return c.json({error:'Ukuran maksimal 5 MB'},413);const allowed=['image/jpeg','image/png','application/pdf'];if(!allowed.includes(file.type))return c.json({error:'Format bukti harus JPG, PNG, atau PDF'},415);const bytes=new Uint8Array(await file.arrayBuffer());const validMagic=file.type==='image/png'?bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47:file.type==='image/jpeg'?bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff:bytes[0]===0x25&&bytes[1]===0x50&&bytes[2]===0x44&&bytes[3]===0x46;if(!validMagic)return c.json({error:'Isi file tidak sesuai dengan tipe dokumen'},415);const key=`deposit-proofs/${dep.id}/${crypto.randomUUID()}.${file.type==='image/png'?'png':file.type==='application/pdf'?'pdf':'jpg'}`;await files.put(key,bytes,{httpMetadata:{contentType:file.type,cacheControl:'private, no-store'},customMetadata:{depositId:dep.id}});await c.env.DB.prepare('UPDATE deposits SET proof_key=?,updated_at=? WHERE id=? AND status="pending"').bind(key,new Date().toISOString(),dep.id).run();await audit(c,'deposit.proof_uploaded','deposit',dep.id);return c.json({ok:true,proof_uploaded:true});});
app.get('/api/wallet/:userId/ledger',async c=>{const rows=await c.env.DB.prepare('SELECT id,amount,direction,reference_type,reference_id,description,created_at FROM wallet_ledger WHERE user_id=? ORDER BY created_at DESC LIMIT 100').bind(c.req.param('userId')).all();return c.json({items:rows.results});});
// --- Referral commission administration: fixed Rupiah amounts only.
app.get('/api/commissions',async c=>{
 const limit=Math.min(200,Math.max(1,Number(c.req.query('limit')||100)));
 const [commissions,exchanges,resellers,totals,commissionSettingsRow]=await Promise.all([
  c.env.DB.prepare('SELECT cm.id,cm.user_id,u.username,u.name user_name,u.level user_level,cm.transaction_id,t.provider_ref,t.destination,p.name product_name,cm.amount,cm.status,cm.created_at FROM commissions cm JOIN users u ON u.id=cm.user_id LEFT JOIN transactions t ON t.id=cm.transaction_id LEFT JOIN products p ON p.id=t.product_id ORDER BY cm.created_at DESC LIMIT ?').bind(limit).all<any>(),
  c.env.DB.prepare('SELECT w.id,w.user_id,u.username,u.name user_name,u.phone,w.amount,w.status,w.created_at FROM commission_withdrawals w JOIN users u ON u.id=w.user_id WHERE w.status="paid" AND EXISTS(SELECT 1 FROM wallet_ledger wl WHERE wl.reference_type="commission_exchange" AND wl.reference_id=w.id) ORDER BY w.created_at DESC LIMIT ?').bind(limit).all<any>(),
  c.env.DB.prepare('SELECT u.id,u.username,u.name,u.phone,u.level,u.status,u.upline_id,u.created_at,(SELECT COUNT(*) FROM users d WHERE d.upline_id=u.id) downline_count,(SELECT COALESCE(SUM(cm.amount),0) FROM commissions cm WHERE cm.user_id=u.id AND cm.status="approved") commission_total FROM users u WHERE u.level IN ("reseller","agen","user") AND EXISTS(SELECT 1 FROM users d WHERE d.upline_id=u.id) ORDER BY u.created_at DESC LIMIT ?').bind(limit).all<any>(),
  c.env.DB.prepare('SELECT COUNT(*) total,COALESCE(SUM(CASE WHEN status="approved" THEN amount ELSE 0 END),0) approved_amount,COALESCE(SUM(CASE WHEN status="pending" THEN amount ELSE 0 END),0) pending_amount,(SELECT COUNT(DISTINCT upline_id) FROM users WHERE upline_id IS NOT NULL) reseller_count FROM commissions').first<any>(),
  c.env.DB.prepare('SELECT config_json FROM provider_settings WHERE provider=? AND mode=?').bind('referral_commission','fixed_amounts').first<any>()
 ]);
 let commissionSettings={user:0,agen:0,reseller:0};
 try{const parsed=JSON.parse(String(commissionSettingsRow?.config_json||'{}'));for(const key of ['user','agen','reseller']){const value=Number(parsed?.[key]??0);commissionSettings[key as keyof typeof commissionSettings]=Number.isSafeInteger(value)&&value>=0?value:0;}}catch{}
 return c.json({summary:{commission_count:Number(totals?.total||0),approved_amount:Number(totals?.approved_amount||0),pending_amount:Number(totals?.pending_amount||0),reseller_count:Number(totals?.reseller_count||0)},items:commissions.results||[],exchanges:exchanges.results||[],resellers:resellers.results||[],commission_settings:commissionSettings,minimum_purchase:5000,minimum_exchange:500,limit});
});
app.put('/api/commissions/settings',async c=>{
 const b=await c.req.json<any>().catch(()=>({}));
 const amounts={user:Number(b.user),agen:Number(b.agen),reseller:Number(b.reseller)};
 if(Object.values(amounts).some(value=>!Number.isSafeInteger(value)||value<0||value>1000000000))return c.json({error:'Nominal komisi setiap level harus bilangan bulat antara Rp0 dan Rp1.000.000.000.'},400);
 const now=new Date().toISOString();
 await c.env.DB.prepare('INSERT INTO provider_settings(id,provider,mode,config_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(provider,mode) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at')
  .bind('referral-commission-fixed-amounts','referral_commission','fixed_amounts',JSON.stringify(amounts),now).run();
 await audit(c,'commission.fixed_amounts.updated','referral_commission','fixed_amounts',amounts);
 return c.json({ok:true,commission_settings:amounts,minimum_purchase:5000,minimum_exchange:500});
});
app.get('/api/promotions',async c=>{
 const rows=await c.env.DB.prepare("SELECT id,title,message,channel,status,created_at FROM notifications WHERE user_id IS NULL AND channel='push_broadcast' ORDER BY created_at DESC LIMIT 50").all<any>();
 return c.json({items:rows.results||[]});
});
app.delete('/api/promotions/:id',async c=>{
 const id=c.req.param('id');
 const item=await c.env.DB.prepare("SELECT id,title FROM notifications WHERE id=? AND user_id IS NULL AND channel='push_broadcast'").bind(id).first<any>();
 if(!item)return c.json({error:'Riwayat notifikasi tidak ditemukan'},404);
 await c.env.DB.prepare("DELETE FROM notifications WHERE id=? AND user_id IS NULL AND channel='push_broadcast'").bind(id).run();
 await audit(c,'promotion.notification.delete','notification',id,{title:String(item.title||'')});
 return c.json({ok:true});
});
app.post('/api/promotions/notify',async c=>{
 const b=await c.req.json<any>().catch(()=>({}));
 const title=String(b.title||'').trim(),message=String(b.message||'').trim(),imageUrl=String(b.image_url||'').trim();
 if(title.length<1||title.length>80)return c.json({error:'Judul wajib diisi (maksimal 80 karakter).'},400);
 if(message.length<1||message.length>500)return c.json({error:'Isi notifikasi wajib diisi (maksimal 500 karakter).'},400);
 if(imageUrl){
  if(imageUrl.length>2048)return c.json({error:'URL gambar terlalu panjang.'},400);
  try{const url=new URL(imageUrl);if(url.protocol!=='https:'||url.username||url.password)return c.json({error:'URL gambar harus berupa tautan HTTPS publik.'},400);}
  catch{return c.json({error:'URL gambar tidak valid.'},400);}
 }
 let result:{total:number;sent:number};
 try{result=await sendBroadcastPush(c.env,title,message,imageUrl||undefined);}
 catch(error){return c.json({error:error instanceof Error?error.message:'Gagal mengirim notifikasi Firebase.'},503);}
 const now=new Date().toISOString(),id=crypto.randomUUID();
 await c.env.DB.prepare('INSERT INTO notifications(id,user_id,title,message,channel,status,created_at) VALUES(?,NULL,?,?,?, ?,?)')
  .bind(id,title,message,'push_broadcast',result.sent>0?'sent':'failed',now).run();
 await audit(c,'promotion.push_broadcast','notification',id,{total:result.total,sent:result.sent,image_attached:!!imageUrl});
 return c.json({ok:result.sent>0,total:result.total,sent:result.sent,failed:result.total-result.sent,id});
});
app.post('/api/promotions/validate',async c=>{const b=await c.req.json<any>(),code=String(b.code||'').trim().toUpperCase(),amount=Math.trunc(Number(b.amount));if(!code||!Number.isSafeInteger(amount)||amount<0)return c.json({error:'Kode dan nominal transaksi wajib valid'},400);const p=await c.env.DB.prepare('SELECT * FROM promotions WHERE code=? AND status="active"').bind(code).first<any>();if(!p)return c.json({valid:false,reason:'Voucher tidak ditemukan/aktif'});const now=new Date().toISOString();if(p.starts_at&&p.starts_at>now||p.ends_at&&p.ends_at<now)return c.json({valid:false,reason:'Voucher di luar masa berlaku'});if(amount<Number(p.min_transaction))return c.json({valid:false,reason:'Minimum transaksi belum terpenuhi'});if(p.max_uses!==null&&Number(p.used_count)>=Number(p.max_uses))return c.json({valid:false,reason:'Kuota voucher habis'});const discount=p.kind==='percent'?Math.min(amount,Math.floor(amount*Number(p.amount)/100)):Math.min(amount,Number(p.amount));return c.json({valid:true,code,discount_amount:discount,payable:amount-discount});});
app.get('/api/reports/summary',async c=>{const from=c.req.query('from')||'1970-01-01',to=c.req.query('to')||'9999-12-31';const fromStart=from+'T00:00:00.000Z',toEnd=to+'T23:59:59.999Z';const [tx,dep,comm,users,top]=await Promise.all([c.env.DB.prepare('SELECT status,COUNT(*) count,COALESCE(SUM(selling_price),0) sales,COALESCE(SUM(profit),0) profit FROM transactions WHERE created_at>=? AND created_at<=? GROUP BY status').bind(fromStart,toEnd).all(),c.env.DB.prepare('SELECT status,COUNT(*) count,COALESCE(SUM(amount),0) amount FROM deposits WHERE created_at>=? AND created_at<=? GROUP BY status').bind(fromStart,toEnd).all(),c.env.DB.prepare('SELECT status,COALESCE(SUM(amount),0) amount,COUNT(*) count FROM commissions WHERE created_at>=? AND created_at<=? GROUP BY status').bind(fromStart,toEnd).all(),c.env.DB.prepare('SELECT level,COUNT(*) count FROM users GROUP BY level').all(),c.env.DB.prepare('SELECT p.name,COUNT(*) sold,SUM(t.selling_price) revenue FROM transactions t JOIN products p ON p.id=t.product_id WHERE t.status="success" AND t.created_at>=? AND t.created_at<=? GROUP BY p.id ORDER BY sold DESC LIMIT 10').bind(fromStart,toEnd).all()]);return c.json({period:{from,to},transactions:tx.results,deposits:dep.results,commissions:comm.results,users:users.results,best_sellers:top.results});});
app.get('/api/reports/transactions.csv',async c=>{const from=c.req.query('from')||'1970-01-01',to=c.req.query('to')||'9999-12-31';const fromStart=from+'T00:00:00.000Z',toEnd=to+'T23:59:59.999Z';const rows=await c.env.DB.prepare('SELECT t.id,t.provider_ref,u.username,p.name product,t.destination,t.cost_price,t.selling_price,t.profit,t.status,t.serial_number,t.created_at FROM transactions t JOIN users u ON u.id=t.user_id JOIN products p ON p.id=t.product_id WHERE t.created_at>=? AND t.created_at<=? ORDER BY t.created_at DESC LIMIT 10000').bind(fromStart,toEnd).all<any>();const cols=['id','provider_ref','username','product','destination','cost_price','selling_price','profit','status','serial_number','created_at'];const csv=[cols.join(','),...rows.results.map((r:any)=>cols.map(k=>'"'+String(r[k]??'').replaceAll('"','""')+'"').join(','))].join('\r\n');c.header('Content-Type','text/csv; charset=utf-8');c.header('Content-Disposition','attachment; filename="ncpulsa-transactions.csv"');return c.body('\uFEFF'+csv);});

app.get('/api/customer-service/number',async c=>{
 if(c.get('admin')?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat melihat nomor Customer Service.'},403);
 const row=await c.env.DB.prepare("SELECT config_json FROM provider_settings WHERE provider='ncpulsa-customer-service' AND mode='public'").first<any>();
 let config:any={};try{config=row?.config_json?JSON.parse(row.config_json):{};}catch{}
 return c.json({whatsapp_number:String(config.whatsapp_number||'')});
});
app.put('/api/customer-service/number',async c=>{
 if(c.get('admin')?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat mengubah nomor Customer Service.'},403);
 const body=await c.req.json<any>().catch(()=>({}));
 let number:string;
 try{number=normalizeCustomerServiceNumber(body.whatsapp_number);}
 catch{return c.json({error:'Nomor WhatsApp tidak valid.'},400);}
 if(!isApkCompatibleCustomerServiceNumber(number))return c.json({error:'Nomor WhatsApp harus menggunakan kode negara Indonesia 62 dan total 10–15 digit agar sesuai APK 0.6.69 (192).'},400);
 const now=new Date().toISOString();
 await c.env.DB.prepare("INSERT INTO provider_settings(id,provider,mode,config_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(provider,mode) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at")
 .bind(crypto.randomUUID(),'ncpulsa-customer-service','public',JSON.stringify({whatsapp_number:number}),now).run();
 return c.json({ok:true,whatsapp_number:number});
});
app.get('/api/support/ai-settings',async c=>{
 const row=await c.env.DB.prepare("SELECT config_json FROM provider_settings WHERE provider='gemini-ai' AND mode='support'").first<any>();
 let config:any={};try{config=row?.config_json?JSON.parse(row.config_json):{};}catch{}
 return c.json({configured:!!config.api_key_encrypted,enabled:!!config.enabled,model:'gemini-3.8-flash',fallback_model:'gemini-3.5-flash-lite'});
});
app.put('/api/support/ai-settings',async c=>{
 if(c.get('admin')?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat mengatur API AI'},403);
 const body=await c.req.json<any>().catch(()=>({}));
 const key=String(body.api_key||'').trim();
 if(key&&(key.length<20||key.length>500))return c.json({error:'API key Gemini tidak valid.'},400);
 const existing=await c.env.DB.prepare("SELECT config_json FROM provider_settings WHERE provider='gemini-ai' AND mode='support'").first<any>();
 let config:any={};try{config=existing?.config_json?JSON.parse(existing.config_json):{};}catch{}
 if(key)config.api_key_encrypted=await encryptSecret(key,c.env.SESSION_SECRET);
 if(typeof body.enabled==='boolean')config.enabled=body.enabled;
 if(!config.api_key_encrypted&&config.enabled)return c.json({error:'Masukkan API key Gemini terlebih dahulu.'},400);
 const now=new Date().toISOString();
 await c.env.DB.prepare("INSERT INTO provider_settings(id,provider,mode,config_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(provider,mode) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at")
 .bind(crypto.randomUUID(),'gemini-ai','support',JSON.stringify(config),now).run();
 await audit(c,'support.ai_settings.update','provider','gemini-ai',{enabled:!!config.enabled,key_updated:!!key});
 return c.json({ok:true,configured:!!config.api_key_encrypted,enabled:!!config.enabled});
});
app.post('/api/support/ai-settings/test',async c=>{
 if(c.get('admin')?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat menguji koneksi AI'},403);
 const row=await c.env.DB.prepare("SELECT config_json FROM provider_settings WHERE provider='gemini-ai' AND mode='support'").first<any>();
 let config:any={};try{config=row?.config_json?JSON.parse(row.config_json):{};}catch{}
 if(!config.api_key_encrypted)return c.json({error:'API key Gemini belum disimpan.'},400);
 try{
  const key=await decryptSecret(String(config.api_key_encrypted),c.env.SESSION_SECRET);
  const result=await generateGeminiContent(key,{contents:[{role:'user',parts:[{text:'Balas hanya: OK'}]}],generationConfig:{maxOutputTokens:8}});
  if(!result.ok)return c.json({error:result.error,status:result.status},502);
  return c.json({ok:true,message:'Koneksi berhasil menggunakan '+result.model+'.',model:result.model});
 }catch{return c.json({error:'Tidak dapat menghubungi Gemini. Periksa API key dan koneksi.'},502);}
});
app.post('/api/admin/push-token/',async c=>{
 const admin=c.get('admin');
 if(!admin?.id)return c.json({error:'Autentikasi admin diperlukan.'},401);
 const body=await c.req.json<any>().catch(()=>({}));
 const token=String(body.token||'').trim();
 const platform=String(body.platform||'android');
 if(token.length<100||token.length>4096||/\s/.test(token)||platform!=='android')return c.json({error:'Token FCM Android tidak valid.'},400);
 const now=new Date().toISOString();
 await c.env.DB.prepare(`INSERT INTO admin_push_tokens(id,admin_id,token,platform,created_at,updated_at)
  VALUES(?,?,?,?,?,?) ON CONFLICT(token) DO UPDATE SET admin_id=excluded.admin_id,platform=excluded.platform,updated_at=excluded.updated_at`)
  .bind(crypto.randomUUID(),admin.id,token,platform,now,now).run();
 c.header('Cache-Control','no-store');
 return c.json({ok:true});
});
app.delete('/api/admin/push-token/',async c=>{
 const admin=c.get('admin');
 if(!admin?.id)return c.json({error:'Autentikasi admin diperlukan.'},401);
 const body=await c.req.json<any>().catch(()=>({}));
 const token=String(body.token||'').trim();
 if(!token||token.length>4096)return c.json({error:'Token FCM wajib diisi.'},400);
 await c.env.DB.prepare('DELETE FROM admin_push_tokens WHERE admin_id=? AND token=?').bind(admin.id,token).run();
 c.header('Cache-Control','no-store');
 return c.json({ok:true});
});
app.get('/api/support/tickets',async c=>{
 const limit=Math.min(100,Math.max(1,Number(c.req.query('limit')||50)));
 const status=String(c.req.query('status')||'').trim();
 const [rows,totalRow]=await Promise.all([
  c.env.DB.prepare(`
   SELECT t.id,t.user_id,t.subject,t.status,t.created_at,t.updated_at,
    u.username,u.name,u.phone,u.email,
    (SELECT m.message FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_message,
    (SELECT m.created_at FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_message_at
   FROM support_tickets t JOIN users u ON u.id=t.user_id
   WHERE (?='' OR t.status=?)
   ORDER BY CASE WHEN t.status='new' THEN 0 WHEN t.status='processing' THEN 1 ELSE 2 END,t.updated_at DESC
   LIMIT ?
  `).bind(status,status,limit).all(),
  c.env.DB.prepare("SELECT COUNT(*) AS total FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE (?='' OR t.status=?)").bind(status,status).first<any>()
 ]);
 return c.json({items:rows.results||[],total:Number(totalRow?.total||0)});
});
app.post('/api/support/tickets/:id/reply',async c=>{const b=await c.req.json<any>(),msg=String(b.message||'').trim();if(msg.length<1||msg.length>5000)return c.json({error:'Pesan wajib 1-5000 karakter'},400);const ticket=await c.env.DB.prepare('SELECT id,user_id,status FROM support_tickets WHERE id=?').bind(c.req.param('id')).first<any>();if(!ticket)return c.json({error:'Tiket tidak ditemukan'},404);if(ticket.status==='closed'||ticket.status==='resolved')return c.json({error:'Percakapan sudah selesai. Buat chat baru untuk melanjutkan.'},409);const id=crypto.randomUUID(),now=new Date().toISOString();await c.env.DB.batch([c.env.DB.prepare('INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message,created_at) VALUES(?,?,\"admin\",?,?,?)').bind(id,c.req.param('id'),c.get('admin').id,msg,now),c.env.DB.prepare('UPDATE support_tickets SET status=\"processing\",updated_at=? WHERE id=? AND status NOT IN (\"closed\",\"resolved\")').bind(now,c.req.param('id'))]);await audit(c,'support.reply','ticket',c.req.param('id'));try{await notifyMember(c.env,ticket.user_id,'Balasan Admin NcPulsa',msg.slice(0,180),{event:'support_reply',ticket_id:c.req.param('id'),sender_type:'admin'});}catch(error){console.error('SUPPORT_REPLY_PUSH_ERROR',error instanceof Error?error.message:String(error));}return c.json({id},201);});
app.post('/api/support/tickets/:id/process',async c=>{
 const id=c.req.param('id');
 const ticket=await c.env.DB.prepare('SELECT id,status FROM support_tickets WHERE id=?').bind(id).first<any>();
 if(!ticket)return c.json({error:'Percakapan tidak ditemukan.'},404);
 if(ticket.status==='processing')return c.json({ok:true,status:'processing',already_processing:true});
 if(ticket.status!=='new')return c.json({error:'Hanya percakapan baru yang dapat dipindahkan ke status diproses.'},409);
 const now=new Date().toISOString();
 const result=await c.env.DB.prepare("UPDATE support_tickets SET status='processing',updated_at=? WHERE id=? AND status='new'").bind(now,id).run();
 if(!Number(result.meta.changes||0))return c.json({error:'Status percakapan berubah. Muat ulang lalu coba kembali.'},409);
 await audit(c,'support.process','ticket',id,{from:'new',to:'processing'});
 return c.json({ok:true,status:'processing'});
});
app.post('/api/support/tickets/:id/close',async c=>{
 const id=c.req.param('id');
 const ticket=await c.env.DB.prepare('SELECT id,status FROM support_tickets WHERE id=?').bind(id).first<any>();
 if(!ticket)return c.json({error:'Percakapan tidak ditemukan.'},404);
 if(ticket.status==='closed')return c.json({ok:true,status:'closed',already_closed:true});
 if(ticket.status!=='resolved')return c.json({error:'Selesaikan percakapan terlebih dahulu sebelum menutupnya.'},409);
 const now=new Date().toISOString();
 const result=await c.env.DB.prepare("UPDATE support_tickets SET status='closed',updated_at=? WHERE id=? AND status='resolved'").bind(now,id).run();
 if(!Number(result.meta.changes||0))return c.json({error:'Status percakapan berubah. Muat ulang lalu coba kembali.'},409);
 await audit(c,'support.close','ticket',id,{from:'resolved',to:'closed',messages_preserved:true});
 return c.json({ok:true,status:'closed',messages_preserved:true});
});
app.post('/api/support/tickets/:id/resolve',async c=>{const id=c.req.param('id');const ticket=await c.env.DB.prepare('SELECT id,status FROM support_tickets WHERE id=?').bind(id).first<any>();if(!ticket)return c.json({error:'Percakapan tidak ditemukan.'},404);if(ticket.status==='resolved')return c.json({ok:true,status:'resolved',already_resolved:true});if(ticket.status!=='processing')return c.json({error:'Percakapan harus berstatus processing sebelum diselesaikan.'},409);const now=new Date().toISOString();const result=await c.env.DB.prepare("UPDATE support_tickets SET status='resolved',updated_at=? WHERE id=? AND status='processing'").bind(now,id).run();if(!Number(result.meta.changes||0))return c.json({error:'Status percakapan berubah. Muat ulang lalu coba kembali.'},409);await audit(c,'support.resolve','ticket',id,{from:'processing',to:'resolved',messages_preserved:true,conversation_preserved:true});return c.json({ok:true,status:'resolved',messages_preserved:true,conversation_preserved:true});});
app.delete('/api/support/tickets/:id/permanent-delete',async c=>{
 if(c.get('admin')?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat menghapus percakapan secara permanen.'},403);
 const id=c.req.param('id');
 const body=await c.req.json<any>().catch(()=>({}));
 if(body.confirmation!=='HAPUS PERMANEN')return c.json({error:'Konfirmasi penghapusan tidak valid.'},400);
 const ticket=await c.env.DB.prepare('SELECT id,subject,status FROM support_tickets WHERE id=?').bind(id).first<any>();
 if(!ticket)return c.json({error:'Percakapan tidak ditemukan.'},404);
 if(ticket.status!=='closed')return c.json({error:'Hanya percakapan berstatus closed yang dapat dihapus permanen.'},409);
 const messageCount=await c.env.DB.prepare('SELECT COUNT(*) total FROM support_messages WHERE ticket_id=?').bind(id).first<any>();
 const deleted=await c.env.DB.batch([
  c.env.DB.prepare("DELETE FROM support_messages WHERE ticket_id=? AND EXISTS(SELECT 1 FROM support_tickets WHERE id=? AND status='closed')").bind(id,id),
  c.env.DB.prepare("DELETE FROM support_tickets WHERE id=? AND status='closed'").bind(id)
 ]);
 if(!Number(deleted?.[1]?.meta?.changes||0))return c.json({error:'Status percakapan berubah. Muat ulang lalu coba kembali.'},409);
 await audit(c,'support.permanent_delete','ticket',id,{subject:String(ticket.subject||''),status:String(ticket.status||''),messages_deleted:Number(messageCount?.total||0)});
 return c.json({ok:true,deleted:true,messages_deleted:Number(messageCount?.total||0)});
});
app.get('/api/support/tickets/:id/messages',async c=>{const rows=await c.env.DB.prepare('SELECT id,sender_type,sender_id,message,attachment_key,created_at FROM support_messages WHERE ticket_id=? ORDER BY created_at ASC').bind(c.req.param('id')).all();return c.json({items:rows.results});});
app.get('/api/audit',async c=>{const limit=Math.min(200,Math.max(1,Number(c.req.query('limit')||50)));const rows=await c.env.DB.prepare('SELECT l.id,l.action,l.entity,l.entity_id,l.details,l.ip,l.created_at,a.username admin FROM admin_logs l LEFT JOIN admins a ON a.id=l.admin_id ORDER BY l.created_at DESC LIMIT ?').bind(limit).all();return c.json({items:rows.results});});
// Strict POST callback: secret is mandatory; callbacks are deduplicated and state changes are conditional.
app.route('/api/member',memberRoutes);app.route('/api/member/auth',memberEmailRoutes);app.route('/api/member/account-deletion',accountDeletionPublicRoutes);app.route('/api/account-deletion-requests',accountDeletionAdminRoutes);app.route('/api/email',emailRoutes);app.route('/api/identity-security',identitySecurityRoutes);app.route('/api/verification',identityVerificationAdminRoutes);app.route('/api/drive',googleDriveRoutes);app.route('/api/whatsapp',whatsappRoutes);app.route('/api/whatsapp-otp',whatsappOtpRoutes);app.route('/api/admin/test-transactions',adminTestRoutes);
app.route('/api/bank-accounts',bankAccountsRoutes);
app.route('/api/transactions',transactionAdminRoutes);app.route('/api/provider/digiflazz',digiflazzAdminRoutes);app.route('/api/provider/digiflazz',digiflazzRoutes);app.route('/api/provider/digiflazz',digiflazzBuyerDepositRoutes);app.route('/api/provider/catalog',catalogRoutes);
app.notFound(c=>c.json({error:'Endpoint tidak ditemukan'},404));app.onError((e,c)=>{console.error('API error',e);return c.json({error:'Terjadi kesalahan internal'},500)});
async function cleanupOperationalHistory(env:Env):Promise<void>{
 const now=Date.now(),cutoff=(days:number)=>new Date(now-days*24*60*60*1000).toISOString();
 // datetime() normalizes both ISO timestamps and SQLite CURRENT_TIMESTAMP values.
 const purge=(table:string,days:number)=>env.DB.prepare('DELETE FROM '+table+' WHERE rowid IN (SELECT rowid FROM '+table+' WHERE datetime(created_at) < datetime(?) ORDER BY datetime(created_at) ASC LIMIT 500)').bind(cutoff(days));
 await env.DB.batch([
  purge('provider_request_logs',30),purge('transaction_logs',30),purge('sync_logs',30),
  env.DB.prepare('DELETE FROM provider_product_health_runs WHERE rowid IN (SELECT rowid FROM provider_product_health_runs WHERE datetime(started_at) < datetime(\'now\',\'-30 days\') ORDER BY datetime(started_at) ASC LIMIT 500)'),
  env.DB.prepare('DELETE FROM provider_price_list_locks WHERE rowid IN (SELECT rowid FROM provider_price_list_locks WHERE datetime(started_at) < datetime(\'now\',\'-30 days\') ORDER BY datetime(started_at) ASC LIMIT 500)'),
  purge('notifications',90),purge('provider_callbacks',90),purge('admin_logs',180),
  env.DB.prepare('DELETE FROM login_attempts WHERE rowid IN (SELECT rowid FROM login_attempts WHERE datetime(created_at) < datetime(\'now\',\'-2 days\') ORDER BY datetime(created_at) ASC LIMIT 500)')
 ]);
 // Delete terminal transactions only after their dependent history has been removed.
 // Wallet ledger entries and wallet balances are intentionally retained.
 await cleanupExpiredTransactionHistory(env);
}
async function cleanupSupportHistory(env:Env):Promise<void>{
 const cutoff=new Date(Date.now()-30*24*60*60*1000).toISOString();
 // Bound each run so busy support tables cannot monopolize a scheduled invocation.
 await env.DB.batch([
  env.DB.prepare("DELETE FROM support_messages WHERE ticket_id IN (SELECT id FROM support_tickets WHERE status='closed' LIMIT 500)"),
  env.DB.prepare("DELETE FROM support_tickets WHERE id IN (SELECT id FROM support_tickets WHERE status='closed' LIMIT 500)"),
  env.DB.prepare('DELETE FROM support_messages WHERE rowid IN (SELECT rowid FROM support_messages WHERE datetime(created_at) < datetime(?) ORDER BY datetime(created_at) ASC LIMIT 500)').bind(cutoff),
  env.DB.prepare('DELETE FROM support_tickets WHERE rowid IN (SELECT rowid FROM support_tickets WHERE datetime(updated_at) < datetime(?) ORDER BY datetime(updated_at) ASC LIMIT 500)').bind(cutoff)
 ]);
}
export default {
 fetch: app.fetch,
 async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
  // Pending transaction reconciliation remains on its existing schedule.
  // Price snapshots refresh every five minutes; full product-health writes stay six-hourly.
  // History cleanup runs once daily, avoiding repeated DELETE batches throughout the day.
  const tasks: Promise<unknown>[] = [reconcilePendingDigiflazzTransactions(env), (async () => { const now = new Date(event.scheduledTime).toISOString(); await env.DB.prepare("UPDATE deposits SET status='expired',updated_at=?,admin_note=CASE WHEN admin_note IS NULL OR admin_note='' THEN 'Kode deposit kedaluwarsa otomatis setelah 24 jam.' ELSE admin_note || ' | Kode deposit kedaluwarsa otomatis setelah 24 jam.' END WHERE status='pending' AND julianday(COALESCE(expires_at,datetime(created_at,'+24 hours')))<=julianday(?)").bind(now,now).run(); await cleanupTerminalDeposits(env); })()];
  if (event.cron === '*/5 * * * *') {
   const scheduledAt = new Date(event.scheduledTime);
   const hour = scheduledAt.getUTCHours();
   const minute = scheduledAt.getUTCMinutes();

   tasks.push(refreshDigiflazzProductHealth(env));

   if (minute === 0 && hour === 3) {
    tasks.push(cleanupSupportHistory(env), cleanupOperationalHistory(env), cleanupExpiredMemberAuthOtpChallenges(env));
   }
  }
  ctx.waitUntil(Promise.all(tasks));
 }
};
