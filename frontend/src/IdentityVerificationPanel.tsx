import {useEffect,useState} from 'react';

type Props={request:(path:string,options?:RequestInit)=>Promise<any>};
type Verification={id:string;user_id:string;nik_last4:string|null;status:'pending'|'approved'|'rejected';submitted_at:string|null;reviewed_at:string|null;review_note:string|null;username:string;name:string|null;phone:string|null;email:string|null;reviewer:string|null};
const stamp=(value:string|null)=>value?new Date(value).toLocaleString('id-ID'):'—';
const statusLabel=(value:string)=>value==='approved'?'Premium · Disetujui':value==='rejected'?'Ditolak':'Menunggu review';

export default function IdentityVerificationPanel({request}:Props){
 const [rows,setRows]=useState<Verification[]>([]),[status,setStatus]=useState('pending'),[loading,setLoading]=useState(false),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function refresh(){setLoading(true);setError('');try{const q=new URLSearchParams({limit:'100'});if(status)q.set('status',status);const d=await request('/api/identity-verifications?'+q.toString());setRows(d.items||[]);}catch(e:any){setError(e.message||'Gagal memuat pengajuan verifikasi');}finally{setLoading(false);}}
 useEffect(()=>{refresh();},[status]);
 async function decide(row:Verification,decision:'approved'|'rejected'){
  if(busy)return;
  const note=window.prompt(decision==='approved'?'Catatan persetujuan (opsional)':'Alasan penolakan (wajib diisi)');
  if(note===null)return;
  if(decision==='rejected'&&!note.trim()){setError('Alasan penolakan wajib diisi.');return;}
  if(!window.confirm((decision==='approved'?'Setujui verifikasi':'Tolak pengajuan')+' untuk akun '+row.username+'?'))return;
  setBusy(row.id);setError('');setNotice('');
  try{await request('/api/identity-verifications/'+encodeURIComponent(row.id)+'/decision',{method:'PATCH',body:JSON.stringify({decision,note:note.trim()})});setNotice(decision==='approved'?'Identitas disetujui. Akun memperoleh status Premium.':'Pengajuan ditolak dan alasan dicatat.');await refresh();}
  catch(e:any){setError(e.message||'Gagal menyimpan keputusan');}finally{setBusy('');}
 }
 return <div className="panel">
  <div className="panel-head"><div><h3>Verifikasi Identitas Member</h3><p className="muted tiny">Tinjau status pengajuan dan tetapkan kelayakan Premium. Persetujuan hanya untuk identitas yang sudah diperiksa secara manual.</p></div><button className="mini-action" onClick={refresh} disabled={loading}>{loading?'Memuat…':'Muat ulang'}</button></div>
  <div className="form-grid"><label>Filter status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="pending">Menunggu review</option><option value="approved">Disetujui / Premium</option><option value="rejected">Ditolak</option><option value="">Semua status</option></select></label></div>
  {error&&<div className="alert error">{error}</div>}{notice&&<div className="alert success">{notice}</div>}
  <div className="alert" style={{marginTop:12}}>Catatan: halaman ini baru menampilkan metadata dan keputusan review. Foto KTP belum terhubung ke penyimpanan privat, jadi jangan menyetujui pengajuan hanya berdasarkan data di tabel ini.</div>
  {loading?<div className="center">Memuat pengajuan…</div>:!rows.length?<div className="empty">Belum ada pengajuan pada filter ini.</div>:<div className="table-wrap"><table><thead><tr><th>Member</th><th>Kontak</th><th>NIK</th><th>Status</th><th>Diajukan</th><th>Ditinjau</th><th>Catatan admin</th><th>Aksi</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}>
   <td><b>{row.name||row.username}</b><small className="muted" style={{display:'block'}}>{row.username}</small></td>
   <td>{row.email||'—'}<small className="muted" style={{display:'block'}}>{row.phone||'—'}</small></td>
   <td>•••• •••• •••• {row.nik_last4||'—'}</td>
   <td><span className={'pill '+(row.status==='approved'?'success':row.status==='rejected'?'danger':'warn')}>{statusLabel(row.status)}</span></td>
   <td>{stamp(row.submitted_at)}</td><td>{stamp(row.reviewed_at)}<small className="muted" style={{display:'block'}}>{row.reviewer||''}</small></td>
   <td>{row.review_note||'—'}</td>
   <td>{row.status==='pending'?<div className="heading-actions"><button className="mini-action approve" disabled={!!busy} onClick={()=>decide(row,'approved')}>{busy===row.id?'Menyimpan…':'Setujui'}</button><button className="mini-action reject" disabled={!!busy} onClick={()=>decide(row,'rejected')}>Tolak</button></div>:'—'}</td>
  </tr>)}</tbody></table></div>}
 </div>;
}
