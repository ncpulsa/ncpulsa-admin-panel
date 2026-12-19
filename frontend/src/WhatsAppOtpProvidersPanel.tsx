import { useEffect, useState } from 'react';
import { MessageCircle, Plus, RefreshCw, Save, Trash2, Send, ShieldCheck } from 'lucide-react';
type Props={request:(path:string,opts?:RequestInit)=>Promise<any>};
export default function WhatsAppOtpProvidersPanel({request}:Props){
 const [items,setItems]=useState<any[]>([]),[name,setName]=useState('Fonnte'),[token,setToken]=useState(''),[priority,setPriority]=useState('10'),[phone,setPhone]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function load(){try{const x=await request('/api/whatsapp-otp/providers');setItems(x.items||[]);}catch(e:any){setMessage(e.message||'Gagal memuat provider.');}}
 useEffect(()=>{void load();},[]);
 async function add(){setBusy(true);setMessage('');try{const x=await request('/api/whatsapp-otp/providers',{method:'POST',body:JSON.stringify({provider_name:name,token,priority:Number(priority)})});setToken('');setMessage(x.message||'Provider tersimpan.');await load();}catch(e:any){setMessage(e.message||'Gagal menyimpan provider.');}finally{setBusy(false);}}
 async function update(item:any,enabled:boolean){setBusy(true);try{await request('/api/whatsapp-otp/providers/'+item.id,{method:'PATCH',body:JSON.stringify({provider_name:item.provider_name,enabled,priority:item.priority})});await load();}catch(e:any){setMessage(e.message||'Gagal memperbarui provider.');}finally{setBusy(false);}}
 async function remove(item:any){if(!window.confirm('Hapus provider '+item.provider_name+'?'))return;setBusy(true);try{await request('/api/whatsapp-otp/providers/'+item.id,{method:'DELETE'});await load();}catch(e:any){setMessage(e.message||'Gagal menghapus provider.');}finally{setBusy(false);}}
 async function test(){setBusy(true);setMessage('');try{const x=await request('/api/whatsapp-otp/test',{method:'POST',body:JSON.stringify({phone})});setMessage(x.message||'Tes berhasil.');}catch(e:any){setMessage(e.message||'Tes gagal.');}finally{setBusy(false);}}
 return <div className="panel">
  <div className="panel-head"><div><h3><MessageCircle size={19} style={{verticalAlign:'middle',marginRight:8}}/>Provider WhatsApp OTP</h3><p className="muted">Kelola pengiriman OTP secara terpisah dari QR/SubHub. Token disimpan terenkripsi di database.</p></div><span className="pill">OTP SAJA</span></div>
  <div className="quote"><b>Fonnte API</b><span>POST https://api.fonnte.com/send</span><small><ShieldCheck size={13} style={{verticalAlign:'middle',marginRight:5}}/>Token dikirim melalui header Authorization dan tidak pernah ditampilkan kembali.</small></div>
  <div className="form-grid" style={{marginTop:16}}>
   <label>Nama provider<input value={name} onChange={e=>setName(e.target.value)} maxLength={60}/></label>
   <label>Token API Fonnte<input type="password" autoComplete="new-password" value={token} onChange={e=>setToken(e.target.value)} placeholder="Masukkan token Fonnte"/></label>
   <label>Prioritas (angka lebih kecil = utama)<input type="number" min="1" max="999" value={priority} onChange={e=>setPriority(e.target.value)}/></label>
  </div>
  <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:12}}><button className="primary" disabled={busy||token.length<10||!name.trim()} onClick={add}><Plus size={16}/> Tambah Provider</button><button className="refresh-icon-button" disabled={busy} onClick={load} title="Muat ulang"><RefreshCw size={17}/></button></div>
  <div style={{marginTop:18}}><b>Daftar provider</b>{items.length?items.map(item=><div className="integration" key={item.id} style={{gap:12,alignItems:'center'}}><div style={{flex:1,minWidth:0}}><b>{item.provider_name}</b><small style={{display:'block'}}>Fonnte · Prioritas {item.priority} · Token {item.token_saved?'tersimpan':'belum ada'}</small></div><label style={{display:'flex',gap:6,alignItems:'center'}}><input type="checkbox" checked={!!item.enabled} disabled={busy} onChange={e=>void update(item,e.target.checked)}/>Aktif</label><button className="icon-btn" disabled={busy} onClick={()=>void remove(item)} aria-label="Hapus provider"><Trash2 size={16}/></button></div>):<p className="muted">Belum ada provider OTP.</p>}</div>
  <div className="quote" style={{marginTop:18}}><b>Tes pengiriman WhatsApp</b><span>Pesan tes bukan OTP autentikasi.</span><div className="form-grid"><label>Nomor WhatsApp tujuan<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="08xxxxxxxxxx"/></label></div><button className="secondary" disabled={busy||!phone.trim()||!items.some(x=>x.enabled)} onClick={test}><Send size={16}/> Kirim Tes</button></div>
  {message&&<p className="muted" role="status">{message}</p>}
 </div>;
}