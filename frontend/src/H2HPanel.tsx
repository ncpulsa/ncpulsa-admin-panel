import { useEffect, useState } from 'react';
import { KeyRound, RefreshCw, Save, ShieldCheck, Tags } from 'lucide-react';

type Props={request:(path:string,options?:RequestInit)=>Promise<any>};
type Row=Record<string,any>;
const money=(n:any)=>'Rp '+Number(n||0).toLocaleString('id-ID');

export default function H2HPanel({request}:Props){
 const [rows,setRows]=useState<Row[]>([]),[selected,setSelected]=useState<Row|null>(null);
 const [products,setProducts]=useState<Row[]>([]),[productId,setProductId]=useState(''),[price,setPrice]=useState('');
 const [webhook,setWebhook]=useState(''),[credentials,setCredentials]=useState<any>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 async function refresh(){setBusy(true);setError('');try{const r=await request('/api/h2h/resellers');setRows(r.items||[]);}catch(e:any){setError(e.message||'Gagal memuat reseller H2H');}finally{setBusy(false);}}
 async function choose(row:Row){setSelected(row);setCredentials(null);setWebhook(row.webhook_url||'');setProductId('');setPrice('');try{const r=await request('/api/h2h/resellers/'+encodeURIComponent(row.id)+'/prices');setProducts(r.items||[]);}catch(e:any){setError(e.message||'Gagal memuat harga');}}
 useEffect(()=>{refresh();},[]);
 async function createCredentials(){if(!selected)return;if(!window.confirm('Buat atau ganti API Key dan Secret reseller ini? Kredensial lama langsung tidak berlaku.'))return;setBusy(true);setError('');try{const r=await request('/api/h2h/resellers/'+encodeURIComponent(selected.id)+'/credentials',{method:'POST'});setCredentials(r);setMessage('Kredensial dibuat. Salin dan simpan sekarang; Secret hanya ditampilkan sekali.');await refresh();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 async function savePrice(){if(!selected||!productId||price==='')return;const value=Number(price);if(!Number.isSafeInteger(value)||value<0){setError('Harga harus bilangan bulat.');return;}setBusy(true);setError('');try{await request('/api/h2h/resellers/'+encodeURIComponent(selected.id)+'/prices/'+encodeURIComponent(productId),{method:'PUT',body:JSON.stringify({selling_price:value})});setMessage('Harga custom reseller tersimpan.');const r=await request('/api/h2h/resellers/'+encodeURIComponent(selected.id)+'/prices');setProducts(r.items||[]);}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 async function saveWebhook(){if(!selected)return;setBusy(true);setError('');try{await request('/api/h2h/resellers/'+encodeURIComponent(selected.id)+'/webhook',{method:'PATCH',body:JSON.stringify({webhook_url:webhook})});setMessage('Webhook reseller diperbarui.');await refresh();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 async function setStatus(status:string){if(!selected)return;setBusy(true);setError('');try{await request('/api/h2h/resellers/'+encodeURIComponent(selected.id)+'/status',{method:'PATCH',body:JSON.stringify({status})});setMessage('Status kredensial diperbarui.');await refresh();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 return <div>
  <div className="panel"><div className="panel-head"><div><h3>Reseller H2H</h3><p className="muted tiny">Pilih akun dengan level reseller. API Key dan Secret dibuat per reseller.</p></div><button className="mini-action" onClick={refresh} disabled={busy}><RefreshCw size={14}/> Muat ulang</button></div>
   {busy&&!rows.length?<div className="center">Memuat…</div>:<div className="table-wrap"><table><thead><tr><th>Reseller</th><th>Kontak</th><th>Saldo</th><th>API</th><th>Aksi</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><b>{r.username}</b><small style={{display:'block'}}>{r.name||'—'}</small></td><td>{r.phone||r.email||'—'}</td><td>{money(r.balance)}</td><td>{r.api_status||'Belum dibuat'}</td><td><button className="mini-action" onClick={()=>choose(r)}>Kelola</button></td></tr>)}{!rows.length&&<tr><td colSpan={5}>Belum ada akun dengan level reseller.</td></tr>}</tbody></table></div>}
  </div>
  {selected&&<div className="panel" style={{marginTop:16}}>
   <div className="panel-head"><div><h3>Kelola H2H · {selected.username}</h3><p className="muted tiny">Pengaturan kredensial, webhook dan harga custom per produk.</p></div><span className="pill">{selected.api_status||'Belum aktif'}</span></div>
   <div className="heading-actions" style={{flexWrap:'wrap'}}><button className="primary" disabled={busy} onClick={createCredentials}><KeyRound size={14}/> {selected.credential_id?'Regenerasi API Key':'Buat API Key'}</button>{selected.credential_id&&<><button className="mini-action" disabled={busy} onClick={()=>setStatus('inactive')}>Nonaktifkan</button><button className="mini-action reject" disabled={busy} onClick={()=>setStatus('revoked')}>Cabut akses</button><button className="mini-action approve" disabled={busy} onClick={()=>setStatus('active')}>Aktifkan</button></>}</div>
   {credentials&&<div className="quote" style={{marginTop:12}}><b>Salin kredensial sekarang</b><label>API Key<input readOnly value={credentials.api_key}/></label><label>API Secret<input readOnly value={credentials.api_secret}/></label><small>{credentials.warning}</small></div>}
   <hr/><h4><Tags size={16}/> Harga custom per produk</h4><div className="form-grid"><label>Produk<select value={productId} onChange={e=>{setProductId(e.target.value);const p=products.find(x=>x.product_id===e.target.value);setPrice(String(p?.selling_price??''));}}><option value="">Pilih produk</option>{products.map(p=><option key={p.product_id} value={p.product_id}>{p.name} · modal {money(p.cost_price)}</option>)}</select></label><label>Harga jual reseller (Rp)<input type="number" min="0" step="1" value={price} onChange={e=>setPrice(e.target.value)}/></label></div><button className="primary" disabled={busy||!productId||price===''} onClick={savePrice}><Save size={14}/> Simpan harga produk</button>
   {products.length>0&&<div className="table-wrap" style={{marginTop:12}}><table><thead><tr><th>Produk</th><th>Modal</th><th>Harga reseller</th><th>Jenis</th></tr></thead><tbody>{products.filter(p=>p.is_custom).slice(0,80).map(p=><tr key={p.product_id}><td>{p.name}</td><td>{money(p.cost_price)}</td><td>{money(p.selling_price)}</td><td>Custom</td></tr>)}</tbody></table></div>}
   <hr/><h4>Webhook status transaksi</h4><label>URL HTTPS<input value={webhook} onChange={e=>setWebhook(e.target.value)} placeholder="https://server-reseller.example/callback"/></label><button className="mini-action" disabled={busy} onClick={saveWebhook}>Simpan webhook</button>
  </div>}
  {error&&<div className="alert error" style={{marginTop:12}}>{error}</div>}{message&&<div className="alert success" style={{marginTop:12}}>{message}</div>}
 </div>;
}
