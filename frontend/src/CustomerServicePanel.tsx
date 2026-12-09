import {useCallback,useEffect,useState} from 'react';

type Ticket={id:string;user_id:string;subject:string;status:string;created_at:string;updated_at:string;username:string;name:string;phone:string|null;email:string|null;last_message?:string;last_message_at?:string};
type Message={id:string;sender_type:string;sender_id:string;message:string;created_at:string};
type Props={request:(path:string,opts?:RequestInit)=>Promise<any>};

export default function CustomerServicePanel({request}:Props){
 const [tickets,setTickets]=useState<Ticket[]>([]);
 const [selected,setSelected]=useState<Ticket|null>(null);
 const [messages,setMessages]=useState<Message[]>([]);
 const [draft,setDraft]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [filter,setFilter]=useState('all');
 const [ai,setAi]=useState({configured:false,enabled:false});
 const [aiKey,setAiKey]=useState('');
 const [aiBusy,setAiBusy]=useState(false);
 const [aiMessage,setAiMessage]=useState('');
 const [aiTestBusy,setAiTestBusy]=useState(false);
 const [csNumber,setCsNumber]=useState('');
 const [csBusy,setCsBusy]=useState(false);
 const [csMessage,setCsMessage]=useState('');
 const loadTickets=useCallback(async()=>{try{const q=filter==='all'?'':'?status='+encodeURIComponent(filter);const data=await request('/api/support/tickets'+q);setTickets(data.items||[]);setSelected(current=>current?(data.items||[]).find((x:Ticket)=>x.id===current.id)||current:((data.items||[])[0]||null));}catch(e:any){setError(e.message||'Gagal memuat percakapan');}},[request,filter]);
 const loadMessages=useCallback(async(id:string)=>{try{const data=await request('/api/support/tickets/'+encodeURIComponent(id)+'/messages');setMessages(data.items||[]);}catch(e:any){setError(e.message||'Gagal memuat pesan');}},[request]);
 useEffect(()=>{loadTickets();const timer=window.setInterval(loadTickets,10000);return()=>window.clearInterval(timer);},[loadTickets]);
 useEffect(()=>{request('/api/support/ai-settings').then(x=>setAi({configured:!!x.configured,enabled:!!x.enabled})).catch(()=>{});},[request]);
 useEffect(()=>{request('/api/customer-service/number').then(x=>setCsNumber(x.whatsapp_number||'')).catch(e=>setCsMessage(e.message||'Gagal memuat nomor CS.'));},[request]);
 useEffect(()=>{if(!selected){setMessages([]);return;}loadMessages(selected.id);const timer=window.setInterval(()=>loadMessages(selected.id),5000);return()=>window.clearInterval(timer);},[selected?.id,loadMessages]);
 async function saveAi(){setAiBusy(true);setAiMessage('');try{const result=await request('/api/support/ai-settings',{method:'PUT',body:JSON.stringify({api_key:aiKey.trim()||undefined,enabled:ai.enabled})});setAi({configured:!!result.configured,enabled:!!result.enabled});setAiKey('');setAiMessage('Pengaturan AI berhasil disimpan.');}catch(e:any){setAiMessage(e.message||'Gagal menyimpan pengaturan AI.');}finally{setAiBusy(false);}}
 async function saveCsNumber(){setCsBusy(true);setCsMessage('');try{const result=await request('/api/customer-service/number',{method:'PUT',body:JSON.stringify({whatsapp_number:csNumber})});setCsNumber(result.whatsapp_number||'');setCsMessage('Nomor WhatsApp CS berhasil disimpan.');}catch(e:any){setCsMessage(e.message||'Gagal menyimpan nomor CS.');}finally{setCsBusy(false);}}
 async function testAi(){setAiTestBusy(true);setAiMessage('');try{const result=await request('/api/support/ai-settings/test',{method:'POST'});setAiMessage(result.message||'Koneksi Gemini berhasil.');}catch(e:any){setAiMessage(e.message||'Tes koneksi gagal.');}finally{setAiTestBusy(false);}}
 async function send(){const message=draft.trim();if(!selected||!message||busy)return;setBusy(true);setError('');try{await request('/api/support/tickets/'+encodeURIComponent(selected.id)+'/reply',{method:'POST',body:JSON.stringify({message})});setDraft('');await loadMessages(selected.id);await loadTickets();}catch(e:any){setError(e.message||'Pesan gagal dikirim');}finally{setBusy(false);}}
 return <><section className="panel cs-ai-settings"><div className="panel-head"><div><h3>Nomor WhatsApp Customer Service</h3><p className="muted tiny">Nomor resmi yang digunakan aplikasi member. Perubahan berikutnya cukup dilakukan dari panel ini.</p></div></div><div className="form-grid"><label>Nomor WhatsApp (kode negara)<input type="tel" inputMode="numeric" value={csNumber} onChange={e=>setCsNumber(e.target.value)} placeholder="Contoh: 62812xxxxxxxx"/></label></div><div className="panel-head"><small className="muted">Masukkan angka dengan kode negara, tanpa tanda +.</small><button className="primary" disabled={csBusy||!csNumber.trim()} onClick={saveCsNumber}>{csBusy?'Menyimpan…':'Simpan Nomor CS'}</button></div>{csMessage&&<p className={csMessage.includes('berhasil')?'success':'error'}>{csMessage}</p>}</section><section className="panel cs-ai-settings"><div className="panel-head"><div><h3>NcPulsa AI Assistant</h3><p className="muted tiny">Gemini · 3.8 Flash dengan cadangan 3.5 Flash-Lite · API key terenkripsi</p></div><span className={"pill "+(ai.enabled?"green":"warn")}>{ai.enabled?"AI Aktif":"AI Nonaktif"}</span></div><div className="form-grid"><label>API Key Gemini<input type="password" autoComplete="new-password" value={aiKey} onChange={e=>setAiKey(e.target.value)} placeholder={ai.configured?"API key sudah tersimpan · isi untuk mengganti":"Tempel API key Gemini di sini"}/></label><label>Mode AI<select value={ai.enabled?"on":"off"} onChange={e=>setAi(v=>({...v,enabled:e.target.value==="on"}))}><option value="off">Nonaktif</option><option value="on">Aktif — balas otomatis</option></select></label></div><div className="panel-head"><small className="muted">{ai.configured?"API key sudah tersimpan.":"API key belum diatur."} Pengaturan hanya dapat disimpan oleh Super Admin.</small><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="primary" disabled={aiBusy||(!aiKey.trim()&&!ai.configured&&ai.enabled)} onClick={saveAi}>{aiBusy?"Menyimpan…":"Simpan Pengaturan AI"}</button><button className="mini-action" disabled={aiTestBusy||!ai.configured} onClick={testAi}>{aiTestBusy?"Menguji…":"Tes Koneksi"}</button></div></div>{aiMessage&&<p className={aiMessage.includes("berhasil")?"success":"error"}>{aiMessage}</p>}</section><div className="cs-layout">
  <section className="cs-inbox"><div className="cs-inbox-head"><h3>Inbox percakapan</h3><select aria-label="Filter status" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Semua</option><option value="new">Baru</option><option value="processing">Diproses</option><option value="resolved">Selesai</option><option value="closed">Ditutup</option></select></div>
   {error&&<div className="alert error">{error}</div>}
   <div className="cs-ticket-list">{tickets.length?tickets.map(t=><button key={t.id} className={'cs-ticket '+(selected?.id===t.id?'active':'')} onClick={()=>setSelected(t)}><div className="cs-ticket-top"><b>{t.name||t.username}</b><span className={'cs-status '+t.status}>{t.status}</span></div><small>@{t.username} · {new Date(t.updated_at).toLocaleString('id-ID')}</small><p><b>{t.subject}</b> — {t.last_message||'Belum ada pesan'}</p></button>):<div className="cs-empty">Belum ada percakapan masuk.</div>}</div>
  </section>
  <section className="cs-chat">{selected?<><div className="cs-chat-head"><div><h3>{selected.subject}</h3><div className="cs-chat-meta">{selected.name} (@{selected.username}) · {selected.phone||'Tanpa nomor HP'} · {selected.email||'Tanpa email'}</div></div><span className={'cs-status '+selected.status}>{selected.status}</span></div>
   <div className="cs-messages">{messages.map(m=><div key={m.id} className={'cs-message '+(m.sender_type==='admin'?'admin':'member')}>{m.message}<small>{m.sender_type==='admin'?'Admin':m.sender_type==='ai'?'NcPulsa AI':'Member'} · {new Date(m.created_at).toLocaleString('id-ID')}</small></div>)}</div>
   <div className="cs-compose"><textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Tulis balasan untuk member…" maxLength={5000} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}}}/><button className="primary" disabled={!draft.trim()||busy} onClick={send}>{busy?'Mengirim…':'Kirim balasan'}</button></div>
  </>:<div className="cs-empty">Pilih percakapan dari inbox untuk melihat pesan.</div>}</section>
 </div></>;
}
