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
 const [ticketPage,setTicketPage]=useState(1);
 const ticketPageSize=10,totalTicketPages=Math.max(1,Math.ceil(tickets.length/ticketPageSize)),visibleTickets=tickets.slice((ticketPage-1)*ticketPageSize,ticketPage*ticketPageSize);
 useEffect(()=>{setTicketPage(current=>Math.min(current,totalTicketPages));},[totalTicketPages]);
 const loadTickets=useCallback(async()=>{try{const q=filter==='all'?'':'?status='+encodeURIComponent(filter);const data=await request('/api/support/tickets'+q);setTickets(data.items||[]);setSelected(current=>current?(data.items||[]).find((x:Ticket)=>x.id===current.id)||current:((data.items||[])[0]||null));}catch(e:any){setError(e.message||'Gagal memuat percakapan');}},[request,filter]);
 const loadMessages=useCallback(async(id:string)=>{try{const data=await request('/api/support/tickets/'+encodeURIComponent(id)+'/messages');setMessages(data.items||[]);}catch(e:any){setError(e.message||'Gagal memuat pesan');}},[request]);
 useEffect(()=>{setTicketPage(1);},[filter]);
 useEffect(()=>{loadTickets();const timer=window.setInterval(loadTickets,10000);return()=>window.clearInterval(timer);},[loadTickets]);

 useEffect(()=>{if(!selected){setMessages([]);return;}loadMessages(selected.id);const timer=window.setInterval(()=>loadMessages(selected.id),5000);return()=>window.clearInterval(timer);},[selected?.id,loadMessages]);
 async function send(){const message=draft.trim();if(!selected||!message||busy)return;setBusy(true);setError('');try{await request('/api/support/tickets/'+encodeURIComponent(selected.id)+'/reply',{method:'POST',body:JSON.stringify({message})});setDraft('');await loadMessages(selected.id);await loadTickets();}catch(e:any){setError(e.message||'Pesan gagal dikirim');}finally{setBusy(false);}}
 return <><div className="cs-layout">
  <section className="cs-inbox"><div className="cs-inbox-head"><h3>Inbox percakapan</h3><select aria-label="Filter status" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Semua</option><option value="new">Baru</option><option value="processing">Diproses</option><option value="resolved">Selesai</option><option value="closed">Ditutup</option></select></div>
   {error&&<div className="alert error">{error}</div>}
   <div className="cs-ticket-list">{tickets.length?visibleTickets.map(t=><button key={t.id} className={'cs-ticket '+(selected?.id===t.id?'active':'')} onClick={()=>setSelected(t)}><div className="cs-ticket-top"><b>{t.name||t.username}</b><span className={'cs-status '+t.status}>{t.status}</span></div><small>@{t.username} · {new Date(t.updated_at).toLocaleString('id-ID')}</small><p><b>{t.subject}</b> — {t.last_message||'Belum ada pesan'}</p></button>):<div className="cs-empty">Belum ada percakapan masuk.</div>}{tickets.length>ticketPageSize&&<div className="pagination"><span className="muted tiny">{(ticketPage-1)*ticketPageSize+1}–{Math.min(ticketPage*ticketPageSize,tickets.length)} dari {tickets.length} percakapan</span><div className="heading-actions"><button className="mini-action" disabled={ticketPage<=1} onClick={()=>setTicketPage(p=>Math.max(1,p-1))}>Sebelumnya</button><span className="muted tiny">{ticketPage}/{totalTicketPages}</span><button className="mini-action" disabled={ticketPage>=totalTicketPages} onClick={()=>setTicketPage(p=>Math.min(totalTicketPages,p+1))}>Berikutnya</button></div></div>}</div>
  </section>
  <section className="cs-chat">{selected?<><div className="cs-chat-head"><div><h3>{selected.subject}</h3><div className="cs-chat-meta">{selected.name} (@{selected.username}) · {selected.phone||'Tanpa nomor HP'} · {selected.email||'Tanpa email'}</div></div><span className={'cs-status '+selected.status}>{selected.status}</span></div>
   <div className="cs-messages">{messages.map(m=><div key={m.id} className={'cs-message '+(m.sender_type==='admin'?'admin':'member')}>{m.message}<small>{m.sender_type==='admin'?'Admin':m.sender_type==='ai'?'NcPulsa AI':'Member'} · {new Date(m.created_at).toLocaleString('id-ID')}</small></div>)}</div>
   <div className="cs-compose"><textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Tulis balasan untuk member…" maxLength={5000} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}}}/><button className="primary" disabled={!draft.trim()||busy} onClick={send}>{busy?'Mengirim…':'Kirim balasan'}</button></div>
  </>:<div className="cs-empty">Pilih percakapan dari inbox untuk melihat pesan.</div>}</section>
 </div></>;
}
