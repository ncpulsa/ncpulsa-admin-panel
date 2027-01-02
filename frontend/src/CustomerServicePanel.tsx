import {useCallback,useEffect,useRef,useState} from 'react';
import './CustomerServicePanel.css';
import {ArrowLeft,Search,Send,CheckCheck,MessageCircle,CheckCircle2,Trash2,LockKeyhole} from 'lucide-react';

type Ticket={id:string;user_id:string;subject:string;status:string;created_at:string;updated_at:string;username:string;name:string;phone:string|null;email:string|null;last_message?:string;last_message_at?:string};
type Message={id:string;sender_type:string;sender_id:string;message:string;created_at:string};
type Props={request:(path:string,opts?:RequestInit)=>Promise<any>;isSuperAdmin?:boolean};

function formatTime(value?:string){
 if(!value)return '';
 const date=new Date(value);
 return Number.isNaN(date.getTime())?'':date.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'});
}
function initials(value:string){return (value||'M').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();}

export default function CustomerServicePanel({request,isSuperAdmin=false}:Props){
 const [tickets,setTickets]=useState<Ticket[]>([]);
 const [selected,setSelected]=useState<Ticket|null>(null);
 const [messages,setMessages]=useState<Message[]>([]);
 const [draft,setDraft]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [confirmAction,setConfirmAction]=useState<'resolve'|'close'|'delete'|null>(null);

 const [filter,setFilter]=useState('all');
 const [search,setSearch]=useState('');
 const [mobileChatOpen,setMobileChatOpen]=useState(false);
 const [ticketPage,setTicketPage]=useState(1);
 const messagesRef=useRef<HTMLDivElement|null>(null);
 const shouldStickToBottom=useRef(true);
 const ticketPageSize=10;
 const filteredTickets=tickets.filter(t=>{const statusMatches=filter==='all'||(filter==='resolved'&&(t.status==='resolved'||t.status==='closed'))||t.status===filter;const searchMatches=[t.name,t.username,t.subject,t.last_message].some(v=>(v||'').toLowerCase().includes(search.toLowerCase()));return statusMatches&&searchMatches;});
 const totalTicketPages=Math.max(1,Math.ceil(filteredTickets.length/ticketPageSize));
 const visibleTickets=filteredTickets.slice((ticketPage-1)*ticketPageSize,ticketPage*ticketPageSize);

 useEffect(()=>{setTicketPage(current=>Math.min(current,totalTicketPages));},[totalTicketPages]);
 const loadTickets=useCallback(async()=>{
  try{
   const q=filter==='new'||filter==='processing'?'?status='+encodeURIComponent(filter):'';
   const data=await request('/api/support/tickets'+q);
   setTickets(data.items||[]);
   setSelected(current=>{const items=data.items||[];return current?items.find((x:Ticket)=>x.id===current.id)||items[0]||null:items[0]||null;});
  }catch(e:any){setError(e.message||'Gagal memuat percakapan');}
 },[request,filter]);
 const loadMessages=useCallback(async(id:string)=>{
  try{
   const data=await request('/api/support/tickets/'+encodeURIComponent(id)+'/messages');
   setMessages(data.items||[]);
  }catch(e:any){setError(e.message||'Gagal memuat pesan');}
 },[request]);
 useEffect(()=>{setTicketPage(1);},[filter,search]);
 useEffect(()=>{loadTickets();const timer=window.setInterval(loadTickets,10000);return()=>window.clearInterval(timer);},[loadTickets]);
 useEffect(()=>{
  if(!selected){setMessages([]);return;}
  shouldStickToBottom.current=true;
  loadMessages(selected.id);
  const timer=window.setInterval(()=>loadMessages(selected.id),5000);
  return()=>window.clearInterval(timer);
 },[selected?.id,loadMessages]);
 useEffect(()=>{
  const el=messagesRef.current;
  if(el&&shouldStickToBottom.current)el.scrollTop=el.scrollHeight;
 },[messages,selected?.id]);
 function resolveTicket(){
  if(!selected||busy||selected.status==='resolved'||selected.status==='closed')return;
  setConfirmAction('resolve');
 }
 async function confirmResolveTicket(){
  if(!selected||busy)return;
  const ticket=selected;
  setConfirmAction(null);
  setBusy(true);setError('');
  try{
   await request('/api/support/tickets/'+encodeURIComponent(ticket.id)+'/resolve',{method:'POST'});
   setSelected({...ticket,status:'resolved'});
   setTickets(current=>current.map(item=>item.id===ticket.id?{...item,status:'resolved'}:item));
   await loadTickets();
   await loadMessages(ticket.id);
  }catch(e:any){setError(e.message||'Percakapan gagal diselesaikan');}
  finally{setBusy(false);}
 }
 function closeTicket(){
  if(!selected||busy||selected.status!=='resolved')return;
  setConfirmAction('close');
 }
 async function confirmCloseTicket(){
  if(!selected||busy||selected.status!=='resolved')return;
  const ticket=selected;
  setConfirmAction(null);
  setBusy(true);setError('');
  try{
   await request('/api/support/tickets/'+encodeURIComponent(ticket.id)+'/close',{method:'POST'});
   setSelected({...ticket,status:'closed'});
   setTickets(current=>current.map(item=>item.id===ticket.id?{...item,status:'closed'}:item));
   await loadTickets();
   await loadMessages(ticket.id);
  }catch(e:any){setError(e.message||'Percakapan gagal ditutup');}
  finally{setBusy(false);}
 }
 function permanentlyDeleteTicket(){
  if(!selected||busy||!isSuperAdmin)return;
  setConfirmAction('delete');
 }
 async function confirmPermanentDeleteTicket(){
  if(!selected||busy||!isSuperAdmin)return;
  const ticket=selected;
  const confirmation='HAPUS PERMANEN';
  setConfirmAction(null);
  setBusy(true);setError('');
  try{
   await request('/api/support/tickets/'+encodeURIComponent(ticket.id)+'/permanent-delete',{method:'DELETE',body:JSON.stringify({confirmation})});
   setSelected(null);setMessages([]);
   await loadTickets();
  }catch(e:any){setError(e.message||'Percakapan gagal dihapus permanen');}
  finally{setBusy(false);}
 }
 async function send(){
  const message=draft.trim();
  if(!selected||!message||busy)return;
  setBusy(true);setError('');
  try{
   shouldStickToBottom.current=true;
   await request('/api/support/tickets/'+encodeURIComponent(selected.id)+'/reply',{method:'POST',body:JSON.stringify({message})});
   setDraft('');
   await loadMessages(selected.id);
   await loadTickets();
  }catch(e:any){setError(e.message||'Pesan gagal dikirim');}
  finally{setBusy(false);}
 }
 function chooseTicket(ticket:Ticket){setSelected(ticket);setMobileChatOpen(true);setError('');}
 return <div className={'cs-layout '+(mobileChatOpen?'mobile-chat-open':'')}>
  <section className="cs-inbox" aria-label="Daftar percakapan">
   <div className="cs-inbox-head">
    <div className="cs-inbox-title"><div><h3>Pesan</h3><small>{filteredTickets.length} percakapan</small></div><span className="cs-inbox-mark"><MessageCircle size={19}/></span></div>
    <label className="cs-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cari percakapan..." aria-label="Cari percakapan"/></label>
    <select aria-label="Filter status percakapan" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Semua percakapan</option><option value="new">Baru</option><option value="processing">Diproses</option><option value="resolved">Selesai</option></select>
   </div>
   {error&&!mobileChatOpen&&<div className="cs-inline-error">{error}</div>}
   <div className="cs-ticket-list">
    {visibleTickets.length?visibleTickets.map(t=><button key={t.id} className={'cs-ticket '+(selected?.id===t.id?'active':'')} onClick={()=>chooseTicket(t)}>
     <span className="cs-ticket-avatar">{initials(t.name||t.username)}</span>
     <span className="cs-ticket-copy"><span className="cs-ticket-top"><b>{t.name||t.username}</b><time>{formatTime(t.last_message_at||t.updated_at)}</time></span><span className="cs-ticket-preview"><b>{t.subject}</b><span>{t.last_message||'Belum ada pesan'}</span></span><span className={'cs-status '+(t.status==='closed'?'resolved':t.status)}>{t.status==='new'?'Baru':t.status==='processing'?'Diproses':t.status==='closed'?'Ditutup':t.status==='resolved'?'Selesai':t.status}</span></span>
    </button>):<div className="cs-empty">Belum ada percakapan yang cocok.</div>}
   </div>
   {filteredTickets.length>ticketPageSize&&<div className="cs-inbox-pagination"><span>{(ticketPage-1)*ticketPageSize+1}–{Math.min(ticketPage*ticketPageSize,filteredTickets.length)} dari {filteredTickets.length}</span><div><button disabled={ticketPage<=1} onClick={()=>setTicketPage(p=>Math.max(1,p-1))}>‹</button><b>{ticketPage}/{totalTicketPages}</b><button disabled={ticketPage>=totalTicketPages} onClick={()=>setTicketPage(p=>Math.min(totalTicketPages,p+1))}>›</button></div></div>}
  </section>
  <section className="cs-chat" aria-label="Ruang percakapan">
   {selected?<><header className="cs-chat-head">
    <button className="cs-mobile-back" aria-label="Kembali ke daftar chat" onClick={()=>setMobileChatOpen(false)}><ArrowLeft size={21}/></button>
    <span className="cs-chat-avatar">{initials(selected.name||selected.username)}</span>
    <div className="cs-chat-person"><b>{selected.name||selected.username}</b><small>@{selected.username} · {selected.phone||'Tanpa nomor HP'}</small></div>
    <div className="cs-chat-actions"><span className={'cs-status '+(selected.status==='closed'?'resolved':selected.status)}>{selected.status==='new'?'Baru':selected.status==='processing'?'Diproses':selected.status==='resolved'?'Selesai':selected.status==='closed'?'Ditutup':selected.status}</span>{selected.status!=='resolved'&&selected.status!=='closed'&&<button className="cs-resolve-button" type="button" onClick={resolveTicket} disabled={busy} title="Selesaikan chat tanpa menghapus riwayat"><CheckCircle2 size={15}/><span>{busy?'Memproses…':'Selesaikan'}</span></button>}{selected.status==='resolved'&&<button className="cs-close-button" type="button" onClick={closeTicket} disabled={busy} title="Tutup percakapan tanpa menghapus riwayat"><LockKeyhole size={15}/><span>{busy?'Memproses…':'Tutup Pesan'}</span></button>}{isSuperAdmin&&selected.status==='closed'&&<button className="cs-delete-button" type="button" onClick={permanentlyDeleteTicket} disabled={busy} title="Hapus chat dan seluruh pesannya"><Trash2 size={15}/><span>Hapus Permanen</span></button>}</div>
   </header>
   <div className="cs-chat-topic">{selected.subject}</div>
   {error&&mobileChatOpen&&<div className="cs-inline-error">{error}</div>}
   <div className="cs-messages" ref={messagesRef} onScroll={e=>{const el=e.currentTarget;shouldStickToBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<90;}}>
    {messages.length?messages.map(m=><div key={m.id} className={'cs-message '+(m.sender_type==='admin'?'admin':m.sender_type==='ai'?'ai':'member')}><div className="cs-message-text">{m.message}</div><small>{m.sender_type==='admin'?'Admin':m.sender_type==='ai'?'NcPulsa AI':'Member'} · {formatTime(m.created_at)} {m.sender_type==='admin'&&<CheckCheck size={13}/>}</small></div>):<div className="cs-empty">Belum ada pesan pada percakapan ini.</div>}
   </div>
   {selected.status!=='resolved'&&selected.status!=='closed'?<><form className="cs-compose" onSubmit={e=>{e.preventDefault();send();}}>
    <textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Ketik pesan..." aria-label="Tulis balasan" maxLength={5000} rows={1} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}}}/>
    <button className="cs-send-button" type="submit" disabled={!draft.trim()||busy} aria-label={busy?'Mengirim pesan':'Kirim pesan'} title="Kirim pesan"><Send size={19}/></button>
   </form>
   <div className="cs-compose-hint">Enter untuk mengirim · Shift + Enter untuk baris baru</div></>:<div className="cs-finished-notice"><CheckCircle2 size={17}/><span>Percakapan sudah selesai. Riwayat chat tetap tersimpan. Jika perlu bantuan lagi, member dapat membuat chat baru.</span></div>}
   </>:<div className="cs-no-selection"><MessageCircle size={42}/><b>Pilih percakapan</b><span>Pilih pesan dari daftar untuk mulai membalas.</span></div>}
  </section>
  {confirmAction&&<div className="cs-confirm-overlay" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setConfirmAction(null);}}><section className="cs-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="cs-confirm-title"><div className="cs-confirm-icon">{confirmAction==='delete'?<Trash2 size={23}/>:confirmAction==='close'?<LockKeyhole size={23}/>:<CheckCircle2 size={23}/>}</div><div className="cs-confirm-copy"><h3 id="cs-confirm-title">{confirmAction==='delete'?'Hapus Chat?':confirmAction==='close'?'Tutup Percakapan?':'Selesaikan Percakapan?'}</h3><p>{confirmAction==='delete'?'Percakapan ini dan seluruh pesan di dalamnya akan dihapus. Data yang dihapus tidak dapat dipulihkan.':confirmAction==='close'?'Percakapan akan dipindahkan ke status Ditutup. Semua pesan dan riwayat tetap tersimpan.':'Percakapan akan dipindahkan ke status Selesai. Seluruh riwayat dan pesan tetap tersimpan.'}</p></div><div className="cs-confirm-actions"><button type="button" className="cs-confirm-cancel" onClick={()=>setConfirmAction(null)} disabled={busy}>Batal</button><button type="button" className={'cs-confirm-submit '+(confirmAction==='delete'?'danger':'')} onClick={confirmAction==='delete'?confirmPermanentDeleteTicket:confirmAction==='close'?confirmCloseTicket:confirmResolveTicket} disabled={busy}>{busy?'Memproses…':confirmAction==='delete'?'Hapus Permanen':confirmAction==='close'?'Ya, Tutup Pesan':'Ya, Selesaikan'}</button></div></section></div>}
 </div>;
}
