import { Hono } from 'hono';
import type { Env } from './types';
import { audit, auth } from './security';
import { sendMail } from './email';
import { deletePrivateDriveFile } from './google-drive';
const publicRoutes=new Hono<{Bindings:Env}>();
const adminRoutes=new Hono<{Bindings:Env;Variables:{admin:any}}>();
adminRoutes.use('*',auth);
const hex=(b:Uint8Array)=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
async function digest(id:string,otp:string,secret:string){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id+':'+otp+':'+secret));return hex(new Uint8Array(d));}
function equal(a:string,b:string){if(a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
async function deletionBlockers(env:Env,uid:string):Promise<string[]>{
 const [wallet,tx,deposits,payments,commission,pendingCommission,pendingWithdrawal]=await Promise.all([
  env.DB.prepare('SELECT balance FROM wallets WHERE user_id=?').bind(uid).first<any>(),
  env.DB.prepare("SELECT COUNT(*) n FROM transactions WHERE user_id=? AND status='pending'").bind(uid).first<any>(),
  env.DB.prepare("SELECT COUNT(*) n FROM deposits WHERE user_id=? AND status='pending'").bind(uid).first<any>(),
  env.DB.prepare("SELECT COUNT(*) n FROM payment_transactions WHERE user_id=? AND status IN('pending','processing','waiting')").bind(uid).first<any>(),
  env.DB.prepare(`SELECT COALESCE((SELECT SUM(amount) FROM commissions WHERE user_id=? AND status='approved'),0)-COALESCE((SELECT SUM(cw.amount) FROM commission_withdrawals cw WHERE cw.user_id=? AND cw.status='paid' AND EXISTS(SELECT 1 FROM wallet_ledger wl WHERE wl.reference_type='commission_exchange' AND wl.reference_id=cw.id)),0) balance`).bind(uid,uid).first<any>(),
  env.DB.prepare("SELECT COUNT(*) n FROM commissions WHERE user_id=? AND status='pending'").bind(uid).first<any>(),
  env.DB.prepare("SELECT COUNT(*) n FROM commission_withdrawals WHERE user_id=? AND status NOT IN('paid','rejected','cancelled')").bind(uid).first<any>()
 ]);
 const blockers:string[]=[];
 if(Number(wallet?.balance||0)>0)blockers.push('Saldo wallet belum nol: '+Number(wallet.balance).toLocaleString('id-ID')+' rupiah.');
 if(Number(commission?.balance||0)>0)blockers.push('Komisi tersedia belum diselesaikan: '+Number(commission.balance).toLocaleString('id-ID')+' rupiah.');
 if(Number(pendingCommission?.n||0)>0)blockers.push('Masih ada komisi yang menunggu penyelesaian.');
 if(Number(pendingWithdrawal?.n||0)>0)blockers.push('Masih ada pengajuan penarikan komisi yang belum selesai.');
 if(Number(tx?.n||0)>0)blockers.push('Masih ada transaksi berjalan.');
 if(Number(deposits?.n||0)>0)blockers.push('Masih ada deposit menunggu.');
 if(Number(payments?.n||0)>0)blockers.push('Masih ada pembayaran belum selesai.');
 return blockers;
}
publicRoutes.post('/request-otp',async c=>{
 const b=await c.req.json().catch(()=>({})) as Record<string,unknown>,email=String(b.email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>190)return c.json({error:'Masukkan email akun NcPulsa yang valid.'},400);
 const ip=c.req.header('CF-Connecting-IP')||'unknown',since=new Date(Date.now()-3600000).toISOString();
 const n=await c.env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND created_at>?').bind('account-deletion:'+ip,since).first<any>();
 if(Number(n?.n||0)>=3)return c.json({error:'Terlalu banyak permintaan kode. Coba lagi satu jam lagi.'},429);
 await c.env.DB.prepare('INSERT INTO login_attempts(ip,success,created_at) VALUES(?,0,?)').bind('account-deletion:'+ip,new Date().toISOString()).run();
 const user=await c.env.DB.prepare("SELECT id,email,name FROM users WHERE email=? COLLATE NOCASE AND status='active'").bind(email).first<any>();
 if(!user)return c.json({ok:true,message:'Jika email terdaftar, kode verifikasi akan dikirim.'});
 const userAttempts=await c.env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip=? AND created_at>?').bind('account-deletion-user:'+user.id,since).first<any>();
 if(Number(userAttempts?.n||0)>=3)return c.json({ok:true,message:'Jika email terdaftar, kode verifikasi akan dikirim.'});
 await c.env.DB.prepare('INSERT INTO login_attempts(ip,success,created_at) VALUES(?,0,?)').bind('account-deletion-user:'+user.id,new Date().toISOString()).run();
 const open=await c.env.DB.prepare("SELECT id FROM account_deletion_requests WHERE user_id=? AND status IN('requested','approved')").bind(user.id).first<any>();
 if(open)return c.json({ok:true,message:'Jika email terdaftar, kode verifikasi akan dikirim.'});
 const otp=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0'),id=crypto.randomUUID(),now=new Date().toISOString(),expires=new Date(Date.now()+600000).toISOString();
 await c.env.DB.prepare('UPDATE account_deletion_codes SET used_at=? WHERE user_id=? AND used_at IS NULL').bind(now,user.id).run();
 await c.env.DB.prepare('INSERT INTO account_deletion_codes(id,user_id,code_hash,expires_at,created_at) VALUES(?,?,?,?,?)').bind(id,user.id,await digest(id,otp,c.env.SESSION_SECRET),expires,now).run();
 try{await sendMail(c.env,email,'Kode Permintaan Penghapusan Akun NcPulsa','Halo '+String(user.name||'Member NcPulsa')+',\n\nKode verifikasi Anda: '+otp+'\nKode berlaku 10 menit dan hanya sekali pakai. Jika bukan Anda yang meminta, abaikan email ini.');}
 catch(e){await c.env.DB.prepare('UPDATE account_deletion_codes SET used_at=? WHERE id=?').bind(new Date().toISOString(),id).run();console.error('ACCOUNT_DELETION_OTP_MAIL_FAILED',e instanceof Error?e.message:String(e));return c.json({error:'Email verifikasi belum dapat dikirim. Silakan hubungi Customer Service.'},503);}
 return c.json({ok:true,message:'Jika email terdaftar, kode verifikasi akan dikirim.'});
});
publicRoutes.post('/request',async c=>{
 const b=await c.req.json().catch(()=>({})) as Record<string,unknown>,email=String(b.email||'').trim().toLowerCase(),otp=String(b.otp||'').trim(),reason=String(b.reason||'').trim();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\d{6}$/.test(otp))return c.json({error:'Email atau kode verifikasi tidak valid.'},400);
 if(reason.length>500)return c.json({error:'Alasan maksimal 500 karakter.'},400);
 const user=await c.env.DB.prepare("SELECT id,name FROM users WHERE email=? COLLATE NOCASE AND status='active'").bind(email).first<any>();
 if(!user)return c.json({error:'Kode verifikasi salah atau kedaluwarsa.'},400);
 const row=await c.env.DB.prepare('SELECT id,code_hash,expires_at,attempts FROM account_deletion_codes WHERE user_id=? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1').bind(user.id).first<any>();
 if(!row||row.expires_at<=new Date().toISOString()||Number(row.attempts||0)>=5)return c.json({error:'Kode verifikasi salah atau kedaluwarsa.'},400);
 const supplied=await digest(row.id,otp,c.env.SESSION_SECRET);
 if(!equal(supplied,String(row.code_hash))){const now=new Date().toISOString();await c.env.DB.prepare('UPDATE account_deletion_codes SET attempts=attempts+1,used_at=CASE WHEN attempts+1>=5 THEN ? ELSE used_at END WHERE id=? AND used_at IS NULL AND attempts<5').bind(now,row.id).run();return c.json({error:'Kode verifikasi salah atau kedaluwarsa.'},400);}
 const id=crypto.randomUUID(),now=new Date().toISOString();
 try{await c.env.DB.batch([
  c.env.DB.prepare("INSERT INTO account_deletion_requests(id,user_id,reason,status,requested_at,updated_at) VALUES(?,?,?,'requested',?,?)").bind(id,user.id,reason||null,now,now),
  c.env.DB.prepare('UPDATE account_deletion_codes SET used_at=? WHERE id=? AND used_at IS NULL').bind(now,row.id)
 ]);}catch{return c.json({error:'Permintaan sudah tercatat atau belum dapat disimpan.'},409);}
 try{await sendMail(c.env,email,'Permintaan Penghapusan Akun NcPulsa Diterima','Permintaan Anda telah diterima dan akan ditinjau. Akun tidak langsung dihapus. Saldo, komisi, transaksi berjalan, dan deposit tertunda harus diselesaikan terlebih dahulu. Catatan keuangan tertentu dapat disimpan untuk kewajiban pencatatan.');}catch(e){console.error('ACCOUNT_DELETION_CONFIRMATION_MAIL_FAILED',e instanceof Error?e.message:String(e));}
 return c.json({ok:true,request_id:id,status:'requested',message:'Permintaan diterima. Tim NcPulsa akan meninjau saldo, komisi, dan transaksi yang masih berjalan.'},201);
});
adminRoutes.get('/',async c=>{
 if(c.get('admin')?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat meninjau penghapusan akun.'},403);
 const status=String(c.req.query('status')||'all'),valid=['all','requested','approved','rejected','completed'];
 if(!valid.includes(status))return c.json({error:'Filter status tidak valid.'},400);
 const where=status==='all'?'':'WHERE r.status=?';
 const q=`SELECT r.id,r.user_id,r.reason,r.status,r.admin_note,r.requested_at,r.reviewed_at,r.completed_at,u.username,u.name,u.email,u.phone,COALESCE(w.balance,0) wallet_balance,
 COALESCE((SELECT SUM(cm.amount) FROM commissions cm WHERE cm.user_id=r.user_id AND cm.status='approved'),0)-
 COALESCE((SELECT SUM(cw.amount) FROM commission_withdrawals cw WHERE cw.user_id=r.user_id AND cw.status='paid' AND EXISTS(SELECT 1 FROM wallet_ledger wl WHERE wl.reference_type='commission_exchange' AND wl.reference_id=cw.id)),0) commission_balance
 FROM account_deletion_requests r LEFT JOIN users u ON u.id=r.user_id LEFT JOIN wallets w ON w.user_id=r.user_id ${where} ORDER BY r.requested_at DESC LIMIT 200`;
 const rows=await c.env.DB.prepare(q).bind(...(status==='all'?[]:[status])).all<any>();
 return c.json({items:rows.results||[]});
});
adminRoutes.post('/:id/decision',async c=>{
 if(c.get('admin')?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat memutuskan permintaan.'},403);
 const id=c.req.param('id'),b=await c.req.json().catch(()=>({})) as Record<string,unknown>,decision=String(b.decision||''),note=String(b.note||'').trim();
 if(!['approved','rejected'].includes(decision))return c.json({error:'Keputusan tidak valid.'},400);
 if(note.length>500)return c.json({error:'Catatan maksimal 500 karakter.'},400);
 const r=await c.env.DB.prepare('SELECT id,user_id,status FROM account_deletion_requests WHERE id=?').bind(id).first<any>();
 if(!r)return c.json({error:'Permintaan tidak ditemukan.'},404);
 if(r.status!=='requested')return c.json({error:'Permintaan ini sudah ditinjau.'},409);
 if(decision==='approved'){
  const blockers=await deletionBlockers(c.env,String(r.user_id));
  if(blockers.length)return c.json({error:'Selesaikan kewajiban akun sebelum persetujuan. Akun belum dikunci.',blockers},409);
 }
 const now=new Date().toISOString();
 const batch=[
  c.env.DB.prepare("UPDATE account_deletion_requests SET status=?,admin_note=?,reviewed_at=?,updated_at=? WHERE id=? AND status='requested'").bind(decision,note||null,now,now,id)
 ];
 if(decision==='approved')batch.push(c.env.DB.prepare("UPDATE users SET status=CASE WHEN status='active' THEN 'inactive' ELSE status END,session_version=COALESCE(session_version,0)+1,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM account_deletion_requests WHERE id=? AND status='approved')").bind(now,r.user_id,id));
 await c.env.DB.batch(batch);
 const after=await c.env.DB.prepare('SELECT status FROM account_deletion_requests WHERE id=?').bind(id).first<any>();
 if(after?.status!==decision)return c.json({error:'Permintaan sudah berubah. Muat ulang daftar permintaan.'},409);
 await audit(c,'account_deletion.'+decision,'account_deletion_request',id,{user_id:r.user_id,note_provided:Boolean(note),account_access_locked:decision==='approved'});
 return c.json({ok:true,status:decision,account_access_locked:decision==='approved'});
});
adminRoutes.post('/:id/complete',async c=>{
 if(c.get('admin')?.role!=='Super Admin')return c.json({error:'Hanya Super Admin yang dapat menyelesaikan penghapusan akun.'},403);
 const id=c.req.param('id'),r=await c.env.DB.prepare('SELECT id,user_id,status FROM account_deletion_requests WHERE id=?').bind(id).first<any>();
 if(!r)return c.json({error:'Permintaan tidak ditemukan.'},404);
 if(r.status==='completed')return c.json({ok:true,duplicate:true,status:'completed'});
 if(r.status!=='approved')return c.json({error:'Setujui permintaan sebelum menyelesaikan penghapusan.'},409);
 const uid=String(r.user_id);
 const blockers=await deletionBlockers(c.env,uid);
 const identity=await c.env.DB.prepare('SELECT capture_object_key,selfie_object_key FROM member_identity_verifications WHERE user_id=?').bind(uid).first<any>();
 if(blockers.length)return c.json({error:'Penghapusan ditahan sampai semua kewajiban selesai.',blockers},409);
 try{if(identity?.capture_object_key)await deletePrivateDriveFile(c.env,String(identity.capture_object_key));if(identity?.selfie_object_key)await deletePrivateDriveFile(c.env,String(identity.selfie_object_key));}
 catch(e){console.error('ACCOUNT_DELETION_DRIVE_CLEANUP_FAILED',e instanceof Error?e.message:String(e));return c.json({error:'Dokumen identitas belum berhasil dihapus. Data akun belum dianonimkan; coba lagi setelah koneksi penyimpanan pulih.'},503);}
 const now=new Date().toISOString();
 await c.env.DB.batch([
  c.env.DB.prepare('DELETE FROM member_identity_verifications WHERE user_id=?').bind(uid),
  c.env.DB.prepare('DELETE FROM member_push_tokens WHERE user_id=?').bind(uid),
  c.env.DB.prepare('DELETE FROM member_transaction_security WHERE user_id=?').bind(uid),
  c.env.DB.prepare('DELETE FROM member_pricing_settings WHERE user_id=?').bind(uid),
  c.env.DB.prepare('DELETE FROM user_prices WHERE user_id=?').bind(uid),
  c.env.DB.prepare('DELETE FROM password_reset_codes WHERE user_id=?').bind(uid),
  c.env.DB.prepare('DELETE FROM account_deletion_codes WHERE user_id=?').bind(uid),
  c.env.DB.prepare('DELETE FROM notifications WHERE user_id=?').bind(uid),
  c.env.DB.prepare('DELETE FROM support_messages WHERE ticket_id IN(SELECT id FROM support_tickets WHERE user_id=?)').bind(uid),
  c.env.DB.prepare('DELETE FROM support_tickets WHERE user_id=?').bind(uid),
  c.env.DB.prepare('DELETE FROM reseller_network WHERE upline_id=? OR downline_id=?').bind(uid,uid),
  c.env.DB.prepare('UPDATE users SET upline_id=NULL WHERE upline_id=?').bind(uid),
  c.env.DB.prepare("UPDATE users SET username=?,email=NULL,phone=NULL,name='Akun dihapus',password_hash=NULL,status='inactive',upline_id=NULL,referral_code=NULL,is_demo=0,session_version=COALESCE(session_version,0)+1,updated_at=? WHERE id=?").bind('deleted_'+uid.replace(/-/g,'').slice(0,24),now,uid),
  c.env.DB.prepare("UPDATE account_deletion_requests SET status='completed',reason=NULL,admin_note=NULL,completed_at=?,updated_at=? WHERE id=? AND status='approved'").bind(now,now,id)
 ]);
 await audit(c,'account_deletion.completed','account_deletion_request',id,{user_id:uid,financial_history_retained:true,identity_documents_deleted:true});
 return c.json({ok:true,status:'completed',message:'Data profil dan dokumen identitas dihapus/dianonimkan. Catatan transaksi dan keuangan dipertahankan untuk kewajiban pencatatan.'});
});
export {publicRoutes,adminRoutes};
