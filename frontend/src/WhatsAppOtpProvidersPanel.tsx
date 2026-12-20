import { useEffect, useState } from 'react';
import { MessageCircle, Plus, RefreshCw, Trash2, Send, ShieldCheck, Pencil, X, QrCode, Smartphone, CheckCircle2 } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
type Props={request:(path:string,opts?:RequestInit)=>Promise<any>};
const DEFAULT_BODY='{"phone":"{{phone}}","message":"{{message}}"}';
type ProviderItem={id:string;provider_name:string;provider_type:string;api_url:string;method:string;enabled:number;priority:number;config?:{auth_header?:string;auth_prefix?:string;content_type?:string;headers?:Record<string,string>;body_template?:string;query_template?:string}};
export default function WhatsAppOtpProvidersPanel({request}:Props){
 const [items,setItems]=useState<ProviderItem[]>([]),[editingId,setEditingId]=useState(''),[type,setType]=useState('generic_http'),[name,setName]=useState('Provider WhatsApp'),[token,setToken]=useState(''),[url,setUrl]=useState('https://'),[method,setMethod]=useState('POST'),[authHeader,setAuthHeader]=useState('Authorization'),[authPrefix,setAuthPrefix]=useState(''),[contentType,setContentType]=useState('application/json'),[headersText,setHeadersText]=useState('{}'),[bodyTemplate,setBodyTemplate]=useState(DEFAULT_BODY),[queryTemplate,setQueryTemplate]=useState('phone={{phone}}&message={{message}}'),[priority,setPriority]=useState('10'),[phone,setPhone]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[qr,setQr]=useState(''),[qrBusy,setQrBusy]=useState(false),[device,setDevice]=useState<any>(null),[deviceMessage,setDeviceMessage]=useState(''),[deleteTarget,setDeleteTarget]=useState<ProviderItem|null>(null);
 async function load(){try{const x=await request('/api/whatsapp-otp/providers');setItems(x.items||[]);}catch(e:any){setMessage(e.message||'Gagal memuat provider.');}}
 useEffect(()=>{void load();void loadDevice();},[]);

 async function loadDevice(){try{const x=await request('/api/whatsapp-otp/device',{cache:'no-store'});setDevice(x);setDeviceMessage('');if(x.connected)setQr('');}catch(e:any){setDevice(null);setDeviceMessage(e.message||'Status perangkat belum tersedia.');}}
 async function createQr(){setQrBusy(true);setQr('');setDeviceMessage('');try{const x=await request('/api/whatsapp-otp/qr',{method:'POST'});if(x.connected){setDevice({...(device||{}),connected:true});setDeviceMessage(x.message||'Perangkat sudah terhubung.');}else if(x.qr){setQr(x.qr);setDevice({...(device||{}),connected:false});}else{setDeviceMessage('Fonnte belum memberikan QR.');}}catch(e:any){setDeviceMessage(e.message||'Gagal meminta QR Fonnte.');}finally{setQrBusy(false);}}
 function resetForm(){setEditingId('');setType('generic_http');setName('Provider WhatsApp');setToken('');setUrl('https://');setMethod('POST');setAuthHeader('Authorization');setAuthPrefix('');setContentType('application/json');setHeadersText('{}');setBodyTemplate(DEFAULT_BODY);setQueryTemplate('phone={{phone}}&message={{message}}');setPriority('10');}
 function edit(item:ProviderItem){const c=item.config||{};setEditingId(item.id);setType(item.provider_type);setName(item.provider_name);setToken('');setUrl(item.api_url);setMethod(item.method);setAuthHeader(c.auth_header||'Authorization');setAuthPrefix(c.auth_prefix||'');setContentType(c.content_type||'application/json');setHeadersText(JSON.stringify(c.headers||{},null,2));setBodyTemplate(c.body_template||DEFAULT_BODY);setQueryTemplate(c.query_template||'phone={{phone}}&message={{message}}');setPriority(String(item.priority));}
 async function save(){setBusy(true);setMessage('');try{let headers:Record<string,string>={};try{headers=JSON.parse(headersText||'{}');if(!headers||Array.isArray(headers)||typeof headers!=='object')throw new Error();}catch{throw new Error('Header tambahan harus berupa JSON object yang valid.');}
  const payload:any={provider_type:type,provider_name:name,api_url:type==='fonnte'?'https://api.fonnte.com/send':url,method:type==='fonnte'?'POST':method,auth_header:authHeader,auth_prefix:authPrefix,content_type:contentType,headers,body_template:bodyTemplate,query_template:queryTemplate,priority:Number(priority)};
  if(token.trim())payload.token=token.trim();
  if(editingId){await request('/api/whatsapp-otp/providers/'+editingId,{method:'PATCH',body:JSON.stringify(payload)});setMessage('Pengaturan provider berhasil diperbarui.');}
  else{if(!payload.token)throw new Error('Token / API key wajib diisi.');await request('/api/whatsapp-otp/providers',{method:'POST',body:JSON.stringify(payload)});setMessage('Provider berhasil ditambahkan.');}
  resetForm();await load();
 }catch(e:any){setMessage(e.message||'Gagal menyimpan provider.');}finally{setBusy(false);}}
 async function update(item:ProviderItem,enabled:boolean){setBusy(true);try{await request('/api/whatsapp-otp/providers/'+item.id,{method:'PATCH',body:JSON.stringify({enabled})});await load();}catch(e:any){setMessage(e.message||'Gagal memperbarui provider.');}finally{setBusy(false);}}
 function remove(item:ProviderItem){setDeleteTarget(item);}
 async function confirmRemove(){if(!deleteTarget)return;const target=deleteTarget;setBusy(true);try{await request('/api/whatsapp-otp/providers/'+target.id,{method:'DELETE'});if(editingId===target.id)resetForm();setDeleteTarget(null);setMessage('Provider '+target.provider_name+' berhasil dihapus.');await load();}catch(e:any){setMessage(e.message||'Gagal menghapus provider.');}finally{setBusy(false);}}
 async function test(){setBusy(true);setMessage('');try{const x=await request('/api/whatsapp-otp/test',{method:'POST',body:JSON.stringify({phone})});setMessage(x.message||'Tes berhasil.');}catch(e:any){setMessage(e.message||'Tes gagal.');}finally{setBusy(false);}}

 const editorFields = (
  <div className="form-grid" style={{marginTop:16}}>
   <label>Jenis provider<select value={type} disabled={!!editingId} onChange={e=>{setType(e.target.value);if(e.target.value==='fonnte'){setName('Fonnte');setUrl('https://api.fonnte.com/send');setMethod('POST');}}}><option value="generic_http">API HTTP umum (multi-provider)</option><option value="fonnte">Fonnte</option></select></label>
   <label>Nama provider<input value={name} onChange={e=>setName(e.target.value)} maxLength={60}/></label>
   <label>Token / API key<input type="password" autoComplete="new-password" value={token} onChange={e=>setToken(e.target.value)} placeholder={editingId?'Kosongkan jika tidak diganti':'Kredensial provider'}/></label>
   {type==='generic_http'&&<><label>URL API HTTPS<input value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://gateway.example/send"/></label><label>Metode<select value={method} onChange={e=>setMethod(e.target.value)}><option>POST</option><option>GET</option></select></label><label>Nama header autentikasi<input value={authHeader} onChange={e=>setAuthHeader(e.target.value)} placeholder="Authorization"/></label><label>Awalan autentikasi<input value={authPrefix} onChange={e=>setAuthPrefix(e.target.value)} placeholder="Bearer (kosongkan jika tanpa awalan)"/></label><label>Content-Type<input value={contentType} onChange={e=>setContentType(e.target.value)}/></label><label style={{gridColumn:'1 / -1'}}>Header tambahan (JSON)<textarea value={headersText} onChange={e=>setHeadersText(e.target.value)} rows={2}/></label>{method==='POST'?<label style={{gridColumn:'1 / -1'}}>Template body JSON<textarea value={bodyTemplate} onChange={e=>setBodyTemplate(e.target.value)} rows={3}/></label>:<label style={{gridColumn:'1 / -1'}}>Template query GET<input value={queryTemplate} onChange={e=>setQueryTemplate(e.target.value)}/></label>}</>}
   <label>Prioritas (angka kecil = utama)<input type="number" min="1" max="999" value={priority} onChange={e=>setPriority(e.target.value)}/></label>
  </div>
 );
 const editorHint = (
  <p className="muted">Placeholder: <code>{'{{phone}}'}</code>, <code>{'{{otp}}'}</code>, <code>{'{{message}}'}</code>, <code>{'{{token}}'}</code>. Contoh payload POST: <code>{'{"phone":"{{phone}}","message":"{{message}}"}'}</code>.</p>
 );
 return <div className="panel">
  <div className="panel-head"><div><h3><MessageCircle size={19} style={{verticalAlign:'middle',marginRight:8}}/>Provider WhatsApp OTP</h3><p className="muted">Pengiriman OTP melalui Fonnte atau API HTTP cadangan. QR Fonnte dapat dipindai langsung dari panel ini.</p></div><span className="pill">MULTI PROVIDER</span></div>

  <div className="quote" style={{marginTop:16}}>
   <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}>
    <div><b><QrCode size={17} style={{verticalAlign:'middle',marginRight:7}}/>Hubungkan WhatsApp Fonnte</b><span>Ambil QR langsung dari Fonnte dan pindai menggunakan WhatsApp di HP.</span></div>
    <span className={device?.connected?'pill green':'pill warn'}>{device?.connected?'TERHUBUNG':'BELUM TERHUBUNG'}</span>
   </div>
   {device?.device&&<small className="muted" style={{display:'block',marginTop:8}}><Smartphone size={13} style={{verticalAlign:'middle',marginRight:5}}/>{device.name||'Perangkat Fonnte'} · {device.device}</small>}
   {device?.connected?<p className="muted" role="status"><CheckCircle2 size={16} style={{verticalAlign:'middle',marginRight:6}}/>WhatsApp Fonnte sudah terhubung. Pengiriman OTP tetap menggunakan provider aktif.</p>:qr?<div style={{display:'grid',justifyItems:'center',gap:10,marginTop:14}}><img src={qr} alt="QR Code untuk menghubungkan WhatsApp Fonnte" style={{width:'min(100%,300px)',aspectRatio:'1',objectFit:'contain',background:'#fff',padding:12,borderRadius:12,border:'1px solid #e5e7eb'}}/><b>Pindai QR menggunakan WhatsApp</b><small className="muted">Buka WhatsApp di HP → Perangkat tertaut → Tautkan perangkat.</small></div>:<p className="muted">Tekan tombol di bawah untuk meminta QR dari Fonnte.</p>}
   {deviceMessage&&<p className="muted" role="status">{deviceMessage}</p>}
   <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:12}}>
    {!device?.connected&&<button className="primary" disabled={qrBusy||busy} onClick={createQr}><QrCode size={16}/>{qr?'Perbarui QR':'Tampilkan QR'}</button>}
    <button className="secondary" disabled={qrBusy||busy} onClick={loadDevice}><RefreshCw size={16}/>Cek Status</button>
    {qr&&<button className="secondary" disabled={qrBusy} onClick={()=>setQr('')}><X size={16}/>Tutup QR</button>}
   </div>
  </div>
  <div className="quote"><b>Konfigurasi fleksibel</b><span>Fonnte dan API HTTP pihak lain. Setiap provider memiliki URL, metode, autentikasi, header, dan format payload sendiri.</span><small><ShieldCheck size={13} style={{verticalAlign:'middle',marginRight:5}}/>Kredensial disimpan terenkripsi. URL provider umum wajib HTTPS.</small></div>
  {!editingId&&<>
   {editorFields}
   {editorHint}
   <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:12}}><button className="primary" disabled={busy||!name.trim()||!token.trim()||(type==='generic_http'&&!url.startsWith('https://'))} onClick={save}><Plus size={16}/> Tambah Provider</button><button className="refresh-icon-button" disabled={busy} onClick={load} title="Muat ulang"><RefreshCw size={17}/></button></div>
  </>}
  {editingId&&<div className="product-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)resetForm();}}>
   <section className="product-modal" role="dialog" aria-modal="true" aria-labelledby="whatsapp-otp-edit-title">
    <div className="product-modal-head"><div><h3 id="whatsapp-otp-edit-title">Edit Provider WhatsApp OTP</h3><p>Perbarui konfigurasi provider tanpa meninggalkan daftar.</p></div><button className="icon-btn" disabled={busy} onClick={resetForm} aria-label="Tutup popup"><X size={18}/></button></div>
    {editorFields}
    {editorHint}
    <div className="product-modal-actions"><button className="secondary" disabled={busy} onClick={resetForm}>Batal</button><button className="primary" disabled={busy||!name.trim()||(type==='generic_http'&&!url.startsWith('https://'))} onClick={save}><Pencil size={16}/>{busy?'Menyimpan…':'Simpan Perubahan'}</button></div>
   </section>
  </div>}
  <div style={{marginTop:18}}><b>Daftar provider aktif dan cadangan</b>{items.length?items.map(item=><div className="integration" key={item.id} style={{gap:12,alignItems:'center'}}><div style={{flex:1,minWidth:0}}><b>{item.provider_name}</b><small style={{display:'block'}}>{item.provider_type==='fonnte'?'Fonnte':'API HTTP umum'} · {item.method} · Prioritas {item.priority} · Token tersimpan</small></div><label style={{display:'flex',gap:6,alignItems:'center'}}><input type="checkbox" checked={!!item.enabled} disabled={busy} onChange={e=>void update(item,e.target.checked)}/>Aktif</label><button className="icon-btn" disabled={busy} onClick={()=>edit(item)} aria-label="Edit provider"><Pencil size={16}/></button><button className="icon-btn" disabled={busy} onClick={()=>void remove(item)} aria-label="Hapus provider"><Trash2 size={16}/></button></div>):<p className="muted">Belum ada provider OTP.</p>}</div>
  <div className="quote" style={{marginTop:18}}><b>Tes pengiriman</b><span>Pengujian menggunakan urutan provider aktif dan mekanisme fallback yang sama.</span><div className="form-grid"><label>Nomor WhatsApp tujuan<input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="08xxxxxxxxxx"/></label></div><button className="secondary otp-test-send" type="button" disabled={busy||!phone.trim()} onClick={test}><Send size={16} aria-hidden="true"/><span>Test Kirim</span></button></div>
  {message&&<p className="muted" role="status">{message}</p>}
  <ConfirmDialog open={!!deleteTarget} title="Hapus Provider WhatsApp OTP?" message={deleteTarget?`Provider ${deleteTarget.provider_name} akan dihapus dari daftar. Tindakan ini tidak dapat dibatalkan.`:'Provider akan dihapus.'} confirmLabel="Hapus Provider" danger busy={busy} onConfirm={()=>void confirmRemove()} onCancel={()=>setDeleteTarget(null)}/>
 </div>;
}
