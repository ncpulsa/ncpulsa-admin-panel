import {useEffect,useState} from 'react';
import { RefreshCw } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
type Props={request:(path:string,opts?:RequestInit)=>Promise<any>};
export default function IdentitySecurityPanel({request}:Props){
 const [status,setStatus]=useState<any>(null),[secret,setSecret]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[confirmSave,setConfirmSave]=useState(false);
 async function load(){try{setStatus(await request('/api/identity-security/status'));}catch(e:any){setMessage(e.message||'Gagal memuat status kunci.');}}
 useEffect(()=>{load();},[]);
 async function save(){if(secret.trim().length<32){setMessage('Secret minimal 32 karakter.');return;}setBusy(true);setMessage('');try{const result=await request('/api/identity-security/config',{method:'PUT',body:JSON.stringify({secret:secret.trim()})});setMessage(result.message||'Secret tersimpan.');setSecret('');await load();}catch(e:any){setMessage(e.message||'Gagal menyimpan secret.');}finally{setBusy(false);}}
 return <div className="panel"><h3>Keamanan Verifikasi Identitas</h3><p className="muted">Atur IDENTITY_NIK_HMAC_SECRET untuk mengunci NIK secara unik. Kunci disimpan dalam bentuk terenkripsi di database dan tidak pernah ditampilkan kembali.</p>
 <div className="quote" style={{marginTop:12}}><b>Status secret</b><span>{status?.configured?'Sudah dikonfigurasi':'Belum dikonfigurasi'}</span><small>{status?.source==='environment'?'Sumber: Cloudflare Worker Secret':status?.source==='panel'?'Sumber: Admin Panel (terenkripsi)':'Kunci wajib dipasang sebelum verifikasi KTP dapat digunakan.'}</small></div>
 {status?.can_set&&<><label style={{display:'block',marginTop:16}}>IDENTITY_NIK_HMAC_SECRET<input type="password" autoComplete="new-password" value={secret} onChange={e=>setSecret(e.target.value)} placeholder="Masukkan secret acak minimal 32 karakter"/></label><p className="muted tiny">Gunakan secret acak minimal 32 karakter. Setelah disimpan, secret tidak bisa diganti karena hash NIK lama bergantung pada kunci ini.</p><button className="primary" disabled={busy||secret.trim().length<32} onClick={()=>setConfirmSave(true)}>{busy?'Menyimpan…':'Simpan Secret Permanen'}</button></>}
 {status?.configured&&<p className="success">Kunci HMAC aktif. Nilainya disembunyikan demi keamanan.</p>}
 {message&&<p className="muted">{message}</p>}<button className="refresh-icon-button" type="button" style={{marginTop:12}} onClick={load} title="Perbarui status keamanan identitas" aria-label="Perbarui status keamanan identitas"><RefreshCw size={17}/></button><ConfirmDialog open={confirmSave} title="Simpan kunci permanen?" message="Kunci verifikasi identitas ini tidak dapat diganti setelah ada data KTP. Pastikan secret sudah disimpan dengan aman sebelum melanjutkan." confirmLabel="Simpan Secret" busy={busy} onCancel={()=>setConfirmSave(false)} onConfirm={()=>{setConfirmSave(false);void save();}}/></div>;
}
