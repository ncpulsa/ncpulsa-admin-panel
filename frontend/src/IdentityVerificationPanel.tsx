import {useEffect,useState} from 'react';

type Props={request:(path:string,options?:RequestInit)=>Promise<any>};
type Verification={id:string;user_id:string;nik_last4:string|null;status:'pending'|'approved'|'rejected';submitted_at:string|null;reviewed_at:string|null;review_note:string|null;username:string;name:string|null;phone:string|null;email:string|null;reviewer:string|null};
const stamp=(value:string|null)=>value?new Date(value).toLocaleString('id-ID'):'—';
const statusLabel=(value:string)=>value==='approved'?'Premium · Disetujui':value==='rejected'?'Ditolak':'Menunggu review';

export default function IdentityVerificationPanel({request}:Props){
 const [rows,setRows]=useState<Verification[]>([]),[status,setStatus]=useState('pending'),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const [selected,setSelected]=useState<Verification|null>(null),[ktpUrl,setKtpUrl]=useState(''),[selfieUrl,setSelfieUrl]=useState(''),[photoLoading,setPhotoLoading]=useState(false),[photoError,setPhotoError]=useState('');
 async function refresh(){setLoading(true);setError('');try{const q=new URLSearchParams({limit:'100'});if(status)q.set('status',status);const d=await request('/api/identity-verifications?'+q.toString());setRows(d.items||[]);}catch(e:any){setError(e.message||'Gagal memuat pengajuan verifikasi');}finally{setLoading(false);}}
 useEffect(()=>{refresh();},[status]);
 useEffect(()=>{
  let active=true;let ktp='';let selfie='';
  if(!selected){setKtpUrl('');setSelfieUrl('');setPhotoError('');return;}
  setPhotoLoading(true);setPhotoError('');
  Promise.all([
   request('/api/identity-verifications/'+encodeURIComponent(selected.id)+'/photo/ktp'),
   request('/api/identity-verifications/'+encodeURIComponent(selected.id)+'/photo/selfie')
  ]).then(([k,s])=>{
   if(!active)return;
   ktp=URL.createObjectURL(k);selfie=URL.createObjectURL(s);setKtpUrl(ktp);setSelfieUrl(selfie);
  }).catch(e=>{if(active)setPhotoError(e.message||'Foto privat gagal dibuka');})
   .finally(()=>{if(active)setPhotoLoading(false);});
  return ()=>{active=false;if(ktp)URL.revokeObjectURL(ktp);if(selfie)URL.revokeObjectURL(selfie);};
 },[selected?.id]);
 async function decide(decision:'approved'|'rejected'){
  if(!selected)return;
  const note=decision==='rejected'?(window.prompt('Tuliskan alasan penolakan agar member dapat memperbaiki pengajuan:')||''):(window.prompt('Catatan admin (opsional):')||'');
  if(decision==='rejected'&&!note.trim())return;
  try{await request('/api/identity-verifications/'+encodeURIComponent(selected.id)+'/decision',{method:'PATCH',body:JSON.stringify({decision,note})});setSelected(null);await refresh();}
  catch(e:any){setPhotoError(e.message||'Keputusan gagal disimpan');}
 }
 return <div className="panel">
  <div className="panel-head"><div><h3>Verifikasi Identitas Member</h3><p className="muted tiny">Periksa foto KTP dan selfie secara manual sebelum memberikan status Premium.</p></div><button className="mini-action" onClick={refresh} disabled={loading}>{loading?'Memuat…':'Muat ulang'}</button></div>
  <div className="form-grid"><label>Filter status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="pending">Menunggu review</option><option value="approved">Disetujui / Premium</option><option value="rejected">Ditolak</option><option value="">Semua status</option></select></label></div>
  {error&&<div className="alert error">{error}</div>}
  <div className="alert" style={{marginTop:12}}>Foto hanya ditampilkan melalui endpoint privat yang memeriksa sesi dan izin admin. Jangan mengunduh atau membagikan foto di luar proses verifikasi.</div>
  {loading?<div className="center">Memuat pengajuan…</div>:!rows.length?<div className="empty">Belum ada pengajuan pada filter ini.</div>:<div className="table-wrap"><table><thead><tr><th>Member</th><th>Kontak</th><th>NIK</th><th>Status</th><th>Diajukan</th><th>Ditinjau</th><th>Catatan admin</th><th>Aksi</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}>
   <td><b>{row.name||row.username}</b><small className="muted" style={{display:'block'}}>{row.username}</small></td>
   <td>{row.email||'—'}<small className="muted" style={{display:'block'}}>{row.phone||'—'}</small></td>
   <td>•••• •••• •••• {row.nik_last4||'—'}</td>
   <td><span className={'pill '+(row.status==='approved'?'success':row.status==='rejected'?'danger':'warn')}>{statusLabel(row.status)}</span></td>
   <td>{stamp(row.submitted_at)}</td><td>{stamp(row.reviewed_at)}<small className="muted" style={{display:'block'}}>{row.reviewer||''}</small></td>
   <td>{row.review_note||'—'}</td>
   <td>{row.status==='pending'?<button className="mini-action" onClick={()=>setSelected(row)}>Periksa foto</button>:'—'}</td>
  </tr>)}</tbody></table></div>}
  {selected&&<div role="dialog" aria-modal="true" style={{position:'fixed',inset:0,zIndex:1000,background:'rgba(0,0,0,.65)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}} onClick={()=>setSelected(null)}>
   <div className="panel" style={{width:'min(980px,96vw)',maxHeight:'92vh',overflow:'auto',background:'white'}} onClick={e=>e.stopPropagation()}>
    <div className="panel-head"><div><h3>Review Identitas Member</h3><p className="muted tiny">{selected.name||selected.username} · NIK berakhir {selected.nik_last4||'—'}</p></div><button className="mini-action" onClick={()=>setSelected(null)}>Tutup</button></div>
    {photoLoading?<div className="center">Memuat foto privat…</div>:photoError?<div className="alert error">{photoError}</div>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(280px,1fr))',gap:16}}>
     <div><b>Foto KTP</b><img src={ktpUrl} alt="Foto KTP member" style={{display:'block',width:'100%',marginTop:8,borderRadius:12,border:'1px solid #dbe3ea'}}/></div>
     <div><b>Selfie sambil memegang KTP</b><img src={selfieUrl} alt="Selfie member memegang KTP" style={{display:'block',width:'100%',marginTop:8,borderRadius:12,border:'1px solid #dbe3ea'}}/></div>
    </div>}
    {selected.status==='pending'&&<div style={{display:'flex',justifyContent:'flex-end',gap:10,marginTop:18}}><button className="mini-action" disabled={photoLoading||!!photoError} onClick={()=>decide('rejected')}>Tolak</button><button className="mini-action" disabled={photoLoading||!!photoError||!ktpUrl||!selfieUrl} onClick={()=>decide('approved')}>Setujui Premium</button></div>}
   </div>
  </div>}
 </div>;
}
