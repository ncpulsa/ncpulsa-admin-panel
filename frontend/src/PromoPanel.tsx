import {useEffect,useState} from 'react';
import ConfirmDialog from './ConfirmDialog';
import { RefreshCw } from 'lucide-react';
import { RefreshCw } from 'lucide-react';

type Props={request:(path:string,opts?:RequestInit)=>Promise<any>};
type HistoryItem={id:string;title:string;message:string;status:string;created_at:string};

export default function PromoPanel({request}:Props){
 const [form,setForm]=useState({title:'',message:'',image_url:''});
 const [composerOpen,setComposerOpen]=useState(false);
 const [items,setItems]=useState<HistoryItem[]>([]);
 const [busy,setBusy]=useState(false);
 const [deletingId,setDeletingId]=useState<string|null>(null);
 const [notice,setNotice]=useState('');
 const [error,setError]=useState('');
 const [page,setPage]=useState(1);
 const [confirmAction,setConfirmAction]=useState<null|{title:string;message:string;label:string;danger?:boolean;run:()=>void}>(null);
 const pageSize=10;
 const totalPages=Math.max(1,Math.ceil(items.length/pageSize));
 const visibleItems=items.slice((page-1)*pageSize,page*pageSize);
 useEffect(()=>{setPage(current=>Math.min(current,totalPages));},[totalPages]);
 async function load(){const result=await request('/api/promotions');setItems(result.items||[]);setPage(1);}
 useEffect(()=>{load().catch(e=>setError(e.message||'Gagal memuat riwayat notifikasi.'));},[]);
 async function remove(item:HistoryItem){
  setConfirmAction({title:'Hapus riwayat notifikasi',message:'Hapus notifikasi "'+item.title+'"? Pengumuman ini juga tidak akan tampil lagi pada teks berjalan di beranda APK.',label:'Hapus',danger:true,run:()=>{void applyRemove(item)}});
 }
 async function applyRemove(item:HistoryItem){
  setDeletingId(item.id);setError('');setNotice('');
  try{await request('/api/promotions/'+encodeURIComponent(item.id),{method:'DELETE'});setNotice('Riwayat notifikasi berhasil dihapus.');await load();}
  catch(e:any){setError(e.message||'Gagal menghapus riwayat notifikasi.');}
  finally{setDeletingId(null);}
 }
 async function send(){
  if(!form.title.trim()||!form.message.trim()){setError('Judul dan isi notifikasi wajib diisi.');return;}
  if(form.image_url.trim()&&!/^https:\/\//i.test(form.image_url.trim())){setError('URL gambar harus diawali https://');return;}
  setConfirmAction({title:'Kirim notifikasi ke semua member',message:'Notifikasi ini akan dikirim ke seluruh perangkat member NcPulsa.',label:'Kirim notifikasi',run:()=>{void applySend()}});
 }
 async function applySend(){
  setBusy(true);setError('');setNotice('');
  try{
   const result=await request('/api/promotions/notify',{method:'POST',body:JSON.stringify(form)});
   setNotice(`Notifikasi diproses: ${result.sent} dari ${result.total} perangkat berhasil menerima.`);
   setForm({title:'',message:'',image_url:''});
   setComposerOpen(false);
   await load();
  }catch(e:any){setError(e.message||'Gagal mengirim notifikasi.');}
  finally{setBusy(false);}
 }
 return <div className="panel">
  <div className="panel-head"><div><h3>Kirim notifikasi Firebase</h3><p className="muted">Kirim pengumuman ke semua perangkat member. Pesan yang berhasil dikirim otomatis tampil sebagai teks berjalan di beranda APK NcPulsa.</p></div><span className="pill">FCM</span></div>
  {error&&<div className="alert error">{error}</div>}{notice&&<div className="alert success">{notice}</div>}
  <div className="heading-actions" style={{justifyContent:"flex-end"}}><button className="primary" onClick={()=>setComposerOpen(true)}>Buat Notifikasi</button></div>
  {composerOpen&&<div className="confirm-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setComposerOpen(false);}}><section className="panel" role="dialog" aria-modal="true" aria-label="Buat notifikasi" style={{width:"min(680px,calc(100vw - 28px))",maxHeight:"90dvh",overflowY:"auto",margin:0,background:"#fff"}}><div className="panel-head"><h3>Buat Notifikasi</h3><button className="mini-action" disabled={busy} onClick={()=>setComposerOpen(false)}>Tutup</button></div>
  <div className="promo-form-grid">
   <label className="promo-field"><span className="promo-field-label">Judul notifikasi</span><input className="promo-control" maxLength={80} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Contoh: Promo spesial hari ini"/></label>
   <label className="promo-field"><span className="promo-field-label">URL Gambar <small>(Opsional)</small></span><input className="promo-control" type="url" value={form.image_url} onChange={e=>setForm({...form,image_url:e.target.value})} placeholder="https://contoh.com/banner-promo.jpg"/></label>
  </div>
  <label className="promo-field promo-message-field"><span className="promo-field-label">Isi pesan</span><textarea className="promo-control" rows={4} maxLength={500} value={form.message} onChange={e=>setForm({...form,message:e.target.value})} placeholder="Tulis pesan yang akan diterima member…"/></label>
  {form.image_url.trim().startsWith('https://')&&<div style={{margin:'12px 0'}}><small className="muted">Pratinjau gambar</small><img src={form.image_url} alt="Pratinjau gambar promo" style={{display:'block',marginTop:8,maxWidth:320,maxHeight:180,objectFit:'cover',borderRadius:12}} onError={e=>{e.currentTarget.style.display='none';}}/></div>}
  <p className="muted tiny">URL gambar tidak wajib. Jika dikosongkan, notifikasi tetap dikirim tanpa gambar. Gunakan tautan HTTPS langsung yang dapat diakses publik.</p>
  <div className="heading-actions" style={{justifyContent:"flex-end"}}><button className="mini-action" disabled={busy} onClick={()=>setComposerOpen(false)}>Batal</button><button className="primary" disabled={busy||!form.title.trim()||!form.message.trim()} onClick={send}>{busy?'Mengirim…':'Kirim Notifikasi'}</button></div></section></div>}
  <hr/>
  <div className="panel-head"><h3>Riwayat notifikasi</h3><button className="refresh-icon-button" type="button" onClick={()=>load().catch(e=>setError(e.message))} title="Muat ulang riwayat notifikasi" aria-label="Muat ulang riwayat notifikasi"><RefreshCw size={17}/></button></div>
  {!items.length?<p className="muted">Belum ada notifikasi yang dikirim.</p>:<div className="table-wrap"><table><thead><tr><th>Judul</th><th>Pesan</th><th>Status</th><th>Waktu</th><th>Aksi</th></tr></thead><tbody>{visibleItems.map(item=><tr key={item.id}><td>{item.title}</td><td>{item.message}</td><td>{item.status==='sent'?'Terkirim':item.status==='failed'?'Gagal':'Diproses'}</td><td>{new Date(item.created_at).toLocaleString('id-ID')}</td><td><button className="mini-action reject" disabled={deletingId!==null} onClick={()=>remove(item)}>{deletingId===item.id?'Menghapus…':'Hapus'}</button></td></tr>)}</tbody></table></div>}
  {items.length>pageSize&&<div className="panel-head" style={{marginTop:12}}><small className="muted">Menampilkan {(page-1)*pageSize+1}–{Math.min(page*pageSize,items.length)} dari {items.length} notifikasi</small><div style={{display:'flex',gap:8,alignItems:'center'}}><button className="secondary" disabled={page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))}>Sebelumnya</button><small>{page}/{totalPages}</small><button className="secondary" disabled={page>=totalPages} onClick={()=>setPage(p=>Math.min(totalPages,p+1))}>Berikutnya</button></div></div>}
  <ConfirmDialog open={!!confirmAction} title={confirmAction?.title||''} message={confirmAction?.message||''} confirmLabel={confirmAction?.label||'Konfirmasi'} danger={confirmAction?.danger} busy={busy||deletingId!==null} onCancel={()=>setConfirmAction(null)} onConfirm={()=>{const action=confirmAction?.run;setConfirmAction(null);action?.();}} />
 </div>;
}
