import {useEffect,useState} from 'react';
import ConfirmDialog from './ConfirmDialog';
const API=import.meta.env.VITE_API_BASE_URL||'https://ncpulsa-api.ncpulsa.workers.dev';
type E={id:string;name:string;accountNumber:string;accountName:string;enabled:boolean};
type Props={section:'ewallet'|'qris'};
const blank=():E=>({id:crypto.randomUUID(),name:'',accountNumber:'',accountName:'',enabled:false});
export default function DepositPaymentSettings({section}:Props){
 const [q,setQ]=useState({name:'',imageUrl:'',enabled:false}),[qrisPreview,setQrisPreview]=useState(false),[qrisPreviewError,setQrisPreviewError]=useState(false),[items,setItems]=useState<E[]>([]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[msg,setMsg]=useState(''),[err,setErr]=useState(''),[deleteTarget,setDeleteTarget]=useState<E|null>(null);
 async function api(body?:any){const r=await fetch(API+'/api/deposits/payment-settings',{method:body===undefined?'GET':'PUT',credentials:'include',headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const d=await r.json().catch(()=>({error:'Respons tidak valid'}));if(!r.ok)throw new Error(d.error||'Gagal memuat pengaturan');return d;}
 useEffect(()=>{api().then(d=>{setQ({name:d.qris?.name||'',imageUrl:d.qris?.imageUrl||'',enabled:!!d.qris?.enabled});setItems(Array.isArray(d.ewallets)?d.ewallets:[]);}).catch(e=>setErr(e.message)).finally(()=>setLoading(false));},[]);
 async function removeEwallet(){if(!deleteTarget)return;const target=deleteTarget;setSaving(true);setErr('');setMsg('');try{const current=await api();const next=(Array.isArray(current.ewallets)?current.ewallets:[]).filter((item:E)=>item.id!==target.id);const result=await api({qris:current.qris||q,ewallets:next});setQ({name:result.qris?.name||'',imageUrl:result.qris?.imageUrl||'',enabled:!!result.qris?.enabled});setItems(Array.isArray(result.ewallets)?result.ewallets:[]);setDeleteTarget(null);setMsg('E-Wallet berhasil dihapus permanen.');}catch(e:any){setErr(e.message);}finally{setSaving(false);}}
 async function save(){setSaving(true);setErr('');setMsg('');try{const d=await api({qris:q,ewallets:items});setQ({name:d.qris?.name||'',imageUrl:d.qris?.imageUrl||'',enabled:!!d.qris?.enabled});setItems(Array.isArray(d.ewallets)?d.ewallets:[]);setMsg('Pengaturan '+(section==='qris'?'QRIS':'E-Wallet')+' berhasil disimpan.');}catch(e:any){setErr(e.message);}finally{setSaving(false);}}
 if(loading)return <div className="panel"><div className="center">Memuat pengaturan {section==='qris'?'QRIS':'E-Wallet'}…</div></div>;
 return <div className="panel" style={{display:'grid',gap:14}}>
  <div className="panel-head"><div><h3>{section==='qris'?'Pengaturan QRIS':'Pengaturan E-Wallet'}</h3><p className="muted tiny">{section==='qris'?'Atur nama, URL gambar QRIS, pratinjau, dan status tampil di aplikasi member.':'Atur rekening E-Wallet dan status tampil masing-masing metode di aplikasi member.'}</p></div><span className={section==='qris'?(q.enabled?'pill green':'pill warn'):(items.some(x=>x.enabled)?'pill green':'pill warn')}>{section==='qris'?(q.enabled?'AKTIF':'NONAKTIF'):(items.some(x=>x.enabled)?'ADA YANG AKTIF':'SEMUA NONAKTIF')}</span></div>
  {section==='qris'?<div style={{border:'1px solid #e2e8f0',borderRadius:12,padding:16,display:'grid',gap:12}}>
   <label>Nama QRIS<input value={q.name} maxLength={60} placeholder="Contoh: QRIS NcPulsa" onChange={e=>setQ(x=>({...x,name:e.target.value}))}/></label>
   <label>URL gambar QRIS<input type="url" value={q.imageUrl} placeholder="https://domain.com/foto-Qris.jpg" onChange={e=>{setQ(x=>({...x,imageUrl:e.target.value}));setQrisPreview(false);setQrisPreviewError(false);}}/></label>
   <div className="heading-actions" style={{justifyContent:'flex-start',alignItems:'center'}}>
    <button type="button" className="mini-action" disabled={!/^https:\/\//i.test(q.imageUrl.trim())} onClick={()=>{setQrisPreview(true);setQrisPreviewError(false);}}>Cek gambar QRIS</button>
    <span className="muted tiny">Tekan Cek setelah URL gambar dimasukkan.</span>
   </div>
   {qrisPreview&&<div style={{display:'grid',gap:8,padding:12,background:'#f8fafc',borderRadius:10,border:'1px solid #e2e8f0'}}>
    {qrisPreviewError&&<div className="alert error">Gambar tidak dapat dimuat. Periksa kembali URL gambar QRIS.</div>}
    <img src={q.imageUrl} alt="Pratinjau QRIS" style={{display:qrisPreviewError?'none':'block',maxWidth:'100%',width:240,maxHeight:300,objectFit:'contain',justifySelf:'center'}} onLoad={()=>setQrisPreviewError(false)} onError={()=>setQrisPreviewError(true)}/>
   </div>}
   <label style={{display:'flex',gap:9,alignItems:'center'}}><input type="checkbox" checked={q.enabled} onChange={e=>setQ(x=>({...x,enabled:e.target.checked}))}/> Aktifkan QRIS di aplikasi member</label>
  </div>:<div style={{display:'grid',gap:12}}>
   <div className="heading-actions" style={{justifyContent:'flex-end'}}><button className="mini-action" onClick={()=>setItems(x=>[...x,blank()])}>+ Tambah E-Wallet</button></div>
   {!items.length&&<div className="empty"><p>Belum ada E-Wallet. Tambahkan metode untuk mulai menerima pembayaran.</p></div>}
   {items.map((x,i)=><div key={x.id} style={{border:'1px solid #e2e8f0',borderRadius:12,padding:14,display:'grid',gap:10}}>
    <div className="panel-head"><b>E-Wallet {i+1}</b><span className={x.enabled?'pill green':'pill warn'}>{x.enabled?'AKTIF':'NONAKTIF'}</span></div>
    <div className="form-grid">
     <label>Nama E-Wallet<input value={x.name} placeholder="DANA / OVO / GoPay" onChange={e=>setItems(a=>a.map((v,n)=>n===i?{...v,name:e.target.value}:v))}/></label>
     <label>Nomor tujuan<input value={x.accountNumber} inputMode="numeric" onChange={e=>setItems(a=>a.map((v,n)=>n===i?{...v,accountNumber:e.target.value}:v))}/></label>
     <label>Nama pemilik<input value={x.accountName} onChange={e=>setItems(a=>a.map((v,n)=>n===i?{...v,accountName:e.target.value}:v))}/></label>
    </div>
    <div className="heading-actions" style={{justifyContent:'space-between'}}><label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={x.enabled} onChange={e=>setItems(a=>a.map((v,n)=>n===i?{...v,enabled:e.target.checked}:v))}/> Tampilkan di aplikasi member</label><button className="mini-action reject" disabled={saving} onClick={()=>setDeleteTarget(x)}>Hapus</button></div>
   </div>)}
  </div>}
  {err&&<div className="alert error">{err}</div>}{msg&&<div className="alert success">{msg}</div>}
  <div className="heading-actions" style={{justifyContent:'flex-end'}}><button className="primary" disabled={saving} onClick={save}>{saving?'Menyimpan…':'Simpan pengaturan '+(section==='qris'?'QRIS':'E-Wallet')}</button></div>
  <ConfirmDialog open={!!deleteTarget} title="Hapus E-Wallet permanen?" message={deleteTarget?`Metode ${deleteTarget.name||'E-Wallet ini'} akan dihapus dari pengaturan dan tidak lagi ditampilkan kepada member. Penghapusan tidak dapat dibatalkan.`:''} confirmLabel="Hapus permanen" danger busy={saving} onCancel={()=>setDeleteTarget(null)} onConfirm={()=>{void removeEwallet();}} />
 </div>;
}
