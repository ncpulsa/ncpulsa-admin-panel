import {useEffect,useState} from 'react';
import {MessageCircle,ExternalLink,Save,CheckCircle2} from 'lucide-react';

type Props={request:(path:string,opts?:RequestInit)=>Promise<any>};

export default function WhatsAppCSPanel({request}:Props){
 const [number,setNumber]=useState('');
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [message,setMessage]=useState('');
 useEffect(()=>{let active=true;request('/api/customer-service/number').then(data=>{if(active)setNumber(data.whatsapp_number||'');}).catch((error:any)=>{if(active)setMessage(error.message||'Gagal memuat nomor WhatsApp CS.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[request]);
 async function save(){setBusy(true);setMessage('');try{const data=await request('/api/customer-service/number',{method:'PUT',body:JSON.stringify({whatsapp_number:number})});setNumber(data.whatsapp_number||'');setMessage('Nomor WhatsApp CS berhasil disimpan.');}catch(error:any){setMessage(error.message||'Gagal menyimpan nomor CS.');}finally{setBusy(false);}}
 const digits=number.replace(/[^0-9]/g,'');
 const waUrl=digits?'https://wa.me/'+digits:'';
 return <div className="whatsapp-cs-page">
  <section className="panel">
   <div className="panel-head"><div><h3><MessageCircle size={19} style={{verticalAlign:'-4px',marginRight:8}}/>Nomor WhatsApp Resmi NcPulsa</h3><p className="muted tiny">Kelola kontak Customer Service yang ditampilkan pada aplikasi member. Panel ini terpisah dari Inbox Customer Service dan WhatsApp Gateway.</p></div><span className="pill green">Panel Mandiri</span></div>
   <div className="form-grid"><label>Nomor WhatsApp dengan kode negara<input type="tel" inputMode="numeric" autoComplete="tel" value={number} onChange={e=>setNumber(e.target.value)} placeholder="Contoh: 62812xxxxxxxx" disabled={loading||busy}/></label></div>
   <div className="panel-head"><small className="muted">Gunakan format internasional, angka saja saat disimpan. Contoh Indonesia: 62812xxxxxxx.</small><button className="primary" onClick={save} disabled={loading||busy||!number.trim()}><Save size={16}/>{busy?'Menyimpan…':'Simpan Nomor CS'}</button></div>
   {message&&<p className={message.includes('berhasil')?'success':'error'}>{message}</p>}
  </section>
  <section className="panel">
   <div className="panel-head"><div><h3>Pratinjau Kontak Member</h3><p className="muted tiny">Pastikan nomor yang tampil benar sebelum member menghubungi CS.</p></div></div>
   <div className="cs-whatsapp-preview"><div className="cs-whatsapp-icon"><MessageCircle size={25}/></div><div className="cs-whatsapp-copy"><b>Customer Service NcPulsa</b><span>{digits||'Nomor belum diatur'}</span><small>{digits?'Kontak WhatsApp siap digunakan':'Simpan nomor WhatsApp untuk mengaktifkan kontak.'}</small></div>{digits&&<span className="pill green"><CheckCircle2 size={13}/> Tersedia</span>}</div>
   <div className="panel-head"><small className="muted">Tombol uji membuka WhatsApp dengan nomor tersimpan, tanpa mengirim pesan otomatis.</small><a className={'primary link-button '+(!waUrl?'disabled':'')} href={waUrl||undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!waUrl} onClick={e=>{if(!waUrl)e.preventDefault();}}><ExternalLink size={16}/>Uji Buka WhatsApp</a></div>
  </section>
 </div>;
}
