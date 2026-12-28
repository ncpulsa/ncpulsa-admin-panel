import { useEffect, useState } from 'react';
import type { FormEvent, CSSProperties } from 'react';
import ConfirmDialog from './ConfirmDialog';
import { Landmark, Plus, Save, ToggleLeft, ToggleRight } from 'lucide-react';

type BankAccount = { id:string; bank_name:string; account_number:string; account_name:string; is_active:number };
type Props = { request:(path:string,opts?:RequestInit)=>Promise<any> };

export default function BankAccountsPanel({request}:Props) {
  const [items,setItems]=useState<BankAccount[]>([]);
  const [form,setForm]=useState({bank_name:'',account_number:'',account_name:''});
  const [editing,setEditing]=useState<string|null>(null),[formOpen,setFormOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState(''),[pendingToggle,setPendingToggle]=useState<BankAccount|null>(null),[pendingDelete,setPendingDelete]=useState<BankAccount|null>(null);
  const [page,setPage]=useState(1);
  const pageSize=10,totalPages=Math.max(1,Math.ceil(items.length/pageSize)),visibleItems=items.slice((page-1)*pageSize,page*pageSize);
  useEffect(()=>{setPage(current=>Math.min(current,totalPages));},[totalPages]);
  async function load(){const x=await request('/api/bank-accounts');setItems(x.items||[]);setPage(1);}
  useEffect(()=>{load().catch(e=>setMessage(e.message));},[]);
  function reset(){setForm({bank_name:'',account_number:'',account_name:''});setEditing(null);setFormOpen(false);}
  async function save(e:FormEvent){e.preventDefault();setBusy(true);setMessage('');try{
    const path=editing?'/api/bank-accounts/'+editing:'/api/bank-accounts';
    await request(path,{method:editing?'PATCH':'POST',body:JSON.stringify(form)});
    await load();reset();setMessage(editing?'Rekening berhasil diperbarui.':'Rekening berhasil ditambahkan.');
  }catch(e:any){setMessage(e.message);}finally{setBusy(false);}}
  async function toggle(row:BankAccount){setPendingToggle(row);}
  async function remove(){if(!pendingDelete)return;const row=pendingDelete;setPendingDelete(null);setBusy(true);setMessage('');try{await request('/api/bank-accounts/'+row.id,{method:'DELETE'});await load();setMessage('Rekening berhasil dihapus permanen.');}catch(e:any){setMessage(e.message);}finally{setBusy(false);}}
  async function applyToggle(){if(!pendingToggle)return;const row=pendingToggle;setPendingToggle(null);setBusy(true);setMessage('');try{await request('/api/bank-accounts/'+row.id,{method:'PATCH',body:JSON.stringify({is_active:!row.is_active})});await load();setMessage('Status rekening diperbarui.');}catch(e:any){setMessage(e.message);}finally{setBusy(false);}}
  function edit(row:BankAccount){setEditing(row.id);setForm({bank_name:row.bank_name,account_number:row.account_number,account_name:row.account_name});setFormOpen(true);}
  const field:CSSProperties={display:'block',width:'100%',padding:'12px',marginTop:6,border:'1px solid #dbe4f0',borderRadius:10,background:'#fff',color:'#172b4d',boxSizing:'border-box'};
  const label:React.CSSProperties={display:'block',fontSize:13,fontWeight:600,color:'#334155',marginBottom:12};
  return <div style={{display:'grid',gap:18}}>
    <div className="heading-actions" style={{justifyContent:'flex-end'}}><button className="primary" onClick={()=>{reset();setFormOpen(true);}}><Plus size={16}/> Tambah rekening</button></div>
    {formOpen&&<div className="confirm-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)reset();}}><section className="panel" role="dialog" aria-modal="true" aria-label={editing?'Ubah rekening bank':'Tambah rekening bank'} style={{width:'min(540px,calc(100vw - 28px))',maxHeight:'88dvh',overflowY:'auto',margin:0,background:'#fff'}}> 
      <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:8}}><Landmark size={22}/><h3 style={{margin:0}}>{editing?'Ubah rekening bank':'Tambah rekening bank'}</h3><button type="button" className="mini-action" onClick={reset} disabled={busy}>Tutup</button></div>
      <p className="muted">Rekening aktif akan ditampilkan kepada member pada menu Deposit.</p>
      <form onSubmit={save}>
        <label style={label}>Nama bank<input style={field} value={form.bank_name} onChange={e=>setForm({...form,bank_name:e.target.value})} placeholder="Contoh: BRI" maxLength={60} required/></label>
        <label style={label}>Nomor rekening<input style={field} value={form.account_number} onChange={e=>setForm({...form,account_number:e.target.value.replace(/[^0-9 -]/g,'')})} inputMode="numeric" placeholder="Masukkan nomor rekening" maxLength={34} required/></label>
        <label style={label}>Nama pemilik rekening<input style={field} value={form.account_name} onChange={e=>setForm({...form,account_name:e.target.value})} placeholder="Sesuai buku rekening" maxLength={100} required/></label>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="primary" disabled={busy} type="submit">{editing?<Save size={16}/>:<Plus size={16}/>} {editing?'Simpan perubahan':'Tambah rekening'}</button>{editing&&<button type="button" className="mini-action" onClick={reset}>Batal</button>}</div>
      </form>
      {message&&<p className="muted" role="status">{message}</p>}
    </section></div>}
    <section className="panel">
      <div className="panel-head"><h3>Daftar rekening</h3><span className="pill">{items.filter(x=>x.is_active).length} AKTIF</span></div>
      {!items.length?<p className="muted">Belum ada rekening. Tambahkan rekening resmi NcPulsa di atas.</p>:<div style={{display:'grid',gap:10}}>
        {visibleItems.map(row=><div key={row.id} style={{border:'1px solid #e2e8f0',borderRadius:12,padding:14,display:'flex',gap:12,alignItems:'center',justifyContent:'space-between',flexWrap:'wrap'}}>
          <div><b>{row.bank_name}</b><div style={{fontSize:18,fontWeight:700,letterSpacing:'.04em',margin:'4px 0'}}>{row.account_number}</div><div className="muted">{row.account_name}</div><span className={row.is_active?'pill':'pill warn'}>{row.is_active?'AKTIF':'NONAKTIF'}</span></div>
          <div style={{display:'flex',gap:8}}><button className="mini-action" disabled={busy} onClick={()=>edit(row)}>Ubah</button><button className="mini-action" disabled={busy} onClick={()=>toggle(row)}>{row.is_active?<ToggleRight size={15}/>:<ToggleLeft size={15}/>} {row.is_active?'Nonaktifkan':'Aktifkan'}</button><button className="mini-action reject" disabled={busy} onClick={()=>setPendingDelete(row)}>Hapus</button></div>
        </div>)}
        <div className="pagination"><span className="muted tiny">Menampilkan {items.length?((page-1)*pageSize+1):0}–{Math.min(page*pageSize,items.length)} dari {items.length} rekening</span><div className="heading-actions"><button className="mini-action" disabled={page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))}>Sebelumnya</button><span className="muted tiny">Halaman {page} / {totalPages}</span><button className="mini-action" disabled={page>=totalPages} onClick={()=>setPage(p=>Math.min(totalPages,p+1))}>Berikutnya</button></div></div>
      </div>}
    </section>
    <ConfirmDialog open={!!pendingDelete} title="Hapus rekening permanen?" message={pendingDelete?`Rekening ${pendingDelete.bank_name} ${pendingDelete.account_number} akan dihapus dari pengaturan pembayaran. Penghapusan tidak dapat dibatalkan dan tidak menghapus riwayat transaksi/deposit.`:''} confirmLabel="Hapus permanen" danger busy={busy} onCancel={()=>setPendingDelete(null)} onConfirm={()=>{void remove();}} />
    <ConfirmDialog open={!!pendingToggle} title={pendingToggle?.is_active?'Nonaktifkan rekening bank?':'Aktifkan rekening bank?'} message={pendingToggle?.is_active?'Rekening ini tidak lagi ditampilkan kepada member pada menu Deposit.':'Rekening ini akan ditampilkan kepada member pada menu Deposit.'} confirmLabel={pendingToggle?.is_active?'Nonaktifkan':'Aktifkan'} busy={busy} onCancel={()=>setPendingToggle(null)} onConfirm={()=>{void applyToggle();}} />
  </div>;
}
