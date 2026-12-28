import {useEffect,useState} from 'react';
const API=import.meta.env.VITE_API_BASE_URL||'https://ncpulsa-api.ncpulsa.workers.dev';
type E={id:string;name:string;accountNumber:string;accountName:string;enabled:boolean};
const blank=():E=>({id:crypto.randomUUID(),name:'',accountNumber:'',accountName:'',enabled:false});
export default function DepositPaymentSettings(){
 const [q,setQ]=useState({imageUrl:'',enabled:false}),[items,setItems]=useState<E[]>([blank()]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[msg,setMsg]=useState(''),[err,setErr]=useState('');
 async function api(body?:any){const r=await fetch(API+'/api/deposits/payment-settings',{method:body===undefined?'GET':'PUT',credentials:'include',headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const d=await r.json().catch(()=>({error:'Respons tidak valid'}));if(!r.ok)throw new Error(d.error||'Gagal');return d;}
 useEffect(()=>{api().then(d=>{setQ({imageUrl:d.qris?.imageUrl||'',enabled:!!d.qris?.enabled});setItems(d.ewallets?.length?d.ewallets:[blank()]);}).catch(e=>setErr(e.message)).finally(()=>setLoading(false));},[]);
 async function save(){setSaving(true);setErr('');setMsg('');try{const d=await api({qris:q,ewallets:items});setQ({imageUrl:d.qris?.imageUrl||'',enabled:!!d.qris?.enabled});setItems(d.ewallets?.length?d.ewallets:[blank()]);setMsg('Pengaturan QRIS dan E-Wallet berhasil disimpan.');}catch(e:any){setErr(e.message);}finally{setSaving(false);}}
 if(loading)return <div className="panel"><div className="center">Memuat pengaturan pembayaran…</div></div>;
 return <div className="panel" style={{marginBottom:18}}><div className="panel-head"><div><h3>Metode Pembayaran Deposit</h3><p className="muted tiny">Atur QRIS dan E-Wallet yang ditampilkan kepada member.</p></div></div>
 <div style={{border:'1px solid #e5e7eb',borderRadius:12,padding:14}}><div className="panel-head"><div><h3>QRIS</h3><p className="muted tiny">URL gambar QRIS</p></div><span className={q.enabled?'pill green':'pill warn'}>{q.enabled?'Aktif':'Nonaktif'}</span></div>
 <label>URL gambar<input type="url" value={q.imageUrl} placeholder="https://domain.com/foto-Qris.jpg" onChange={e=>setQ(x=>({...x,imageUrl:e.target.value}))}/></label>
 {q.imageUrl&&<div style={{display:'flex',justifyContent:'center',padding:12}}><img src={q.imageUrl} alt="Preview QRIS" style={{maxWidth:220,maxHeight:260,objectFit:'contain'}} onError={e=>e.currentTarget.style.display='none'}/></div>}
 <label style={{display:'flex',gap:8,alignItems:'center',marginTop:10}}><input type="checkbox" checked={q.enabled} onChange={e=>setQ(x=>({...x,enabled:e.target.checked}))}/> Aktifkan QRIS</label></div>
 <div style={{border:'1px solid #e5e7eb',borderRadius:12,padding:14,marginTop:14}}><div className="panel-head"><div><h3>E-Wallet</h3><p className="muted tiny">Nomor tujuan dan nama pemilik akun.</p></div><button className="mini-action" onClick={()=>setItems(x=>[...x,blank()])}>+ Tambah</button></div>
 {items.map((x,i)=><div key={x.id} style={{border:'1px solid #e5e7eb',borderRadius:10,padding:12,marginTop:10}}><div className="form-grid">
 <label>Nama E-Wallet<input value={x.name} placeholder="DANA / OVO / GoPay" onChange={e=>setItems(a=>a.map((v,n)=>n===i?{...v,name:e.target.value}:v))}/></label>
 <label>Nomor tujuan<input value={x.accountNumber} inputMode="numeric" onChange={e=>setItems(a=>a.map((v,n)=>n===i?{...v,accountNumber:e.target.value}:v))}/></label>
 <label>Nama pemilik<input value={x.accountName} onChange={e=>setItems(a=>a.map((v,n)=>n===i?{...v,accountName:e.target.value}:v))}/></label></div>
 <div className="heading-actions" style={{justifyContent:'space-between',marginTop:10}}><label><input type="checkbox" checked={x.enabled} onChange={e=>setItems(a=>a.map((v,n)=>n===i?{...v,enabled:e.target.checked}:v))}/> Aktifkan</label><button className="mini-action reject" onClick={()=>setItems(a=>a.filter((_,n)=>n!==i))}>Hapus</button></div></div>)}</div>
 {err&&<div className="alert error" style={{marginTop:12}}>{err}</div>}{msg&&<div className="alert success" style={{marginTop:12}}>{msg}</div>}
 <div className="heading-actions" style={{justifyContent:'flex-end',marginTop:14}}><button className="primary" disabled={saving} onClick={save}>{saving?'Menyimpan…':'Simpan QRIS & E-Wallet'}</button></div>
 <p className="muted tiny">Pengaturan ini tidak mengubah daftar deposit masuk maupun alur persetujuan deposit.</p></div>;
}
