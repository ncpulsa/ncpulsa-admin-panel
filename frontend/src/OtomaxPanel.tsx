import { useEffect, useState } from 'react';

const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';
type Pattern = { id: string; label: string; pattern: string; status: string; enabled: boolean; priority: number; replyTemplate?: string };
type ProductOption = { id: string; name: string; provider_sku?: string|null; product_type: string; status: string };
type Mapping = { id:string; product_id:string; provider_sku:string; cost_price:number; selling_price:number; status:string; name:string; brand?:string; category_name:string };
type Settings = { enabled: boolean; apiCenter: string; memberIdConfigured: boolean; authMode: 'sign'|'pin_password'; signConfigured: boolean; pinConfigured: boolean; passwordConfigured: boolean; pollIntervalSeconds: number; responsePatterns: Pattern[] };
async function call(path: string, init: RequestInit = {}) {
  const response = await fetch(API + path, { ...init, credentials: 'include', headers: { 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error:any = new Error(data.error || 'Permintaan gagal.'); error.details = data; throw error; }
  return data;
}
export default function OtomaxPanel({ view = 'connection' }: { view?: 'connection' | 'products' | 'patterns' | 'test' }) {
  const [settings, setSettings] = useState<Settings|null>(null);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [productForm, setProductForm] = useState({ productId:'', providerSku:'', costPrice:'', sellingPrice:'', status:'inactive' });
  const [form, setForm] = useState({ apiCenter: 'http://apirakan.com:9000/', memberId: '', authMode: 'sign' as 'sign'|'pin_password', sign: '', pin: '', password: '', enabled: false, pollIntervalSeconds: 60 });
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [sample, setSample] = useState('SUKSES');
  const [testResult, setTestResult] = useState<any>(null);
  const [balance, setBalance] = useState<any>(null);
  const [transactionForm, setTransactionForm] = useState({ product: '', dest: '', qty: '1', refID: '' });
  const [transactionResult, setTransactionResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [testAcknowledged, setTestAcknowledged] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function load() {
    setBusy(true); setError('');
    try { const [data, productData, mappingData] = await Promise.all([call('/api/provider/otomax/settings'), (async()=>{const all:ProductOption[]=[];for(let offset=0;offset<10000;offset+=100){const page=await call('/api/products?limit=100&offset='+offset);const rows=page.items||[];all.push(...rows);if(rows.length<100)break;}return all;})(), call('/api/provider/otomax/products')]); setSettings(data); setPatterns(data.responsePatterns || []); setProducts(productData); setMappings(mappingData.items || []); setForm(v => ({ ...v, apiCenter: data.apiCenter, authMode: data.authMode, enabled: data.enabled, pollIntervalSeconds: data.pollIntervalSeconds })); }
    catch (e:any) { setError(e.message || 'Gagal memuat pengaturan Otomax.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => { setTestOpen(view === 'test'); setTestAcknowledged(false); }, [view]);
  async function save() {
    setBusy(true); setError(''); setMessage('');
    try {
      await call('/api/provider/otomax/settings', { method: 'PUT', body: JSON.stringify({ ...form, responsePatterns: patterns, memberId: form.memberId || undefined, sign: form.sign || undefined, pin: form.pin || undefined, password: form.password || undefined }) });
      setForm(v => ({ ...v, memberId: '', sign: '', pin: '', password: '' }));
      setMessage('Pengaturan Otomax berhasil disimpan. Kredensial disimpan terenkripsi dan tidak ditampilkan kembali.');
      await load();
    } catch (e:any) { setError(e.message || 'Gagal menyimpan pengaturan.'); }
    finally { setBusy(false); }
  }
  async function saveProduct() {
    setBusy(true); setError(''); setMessage('');
    try { await call('/api/provider/otomax/products', { method:'POST', body:JSON.stringify({ ...productForm, costPrice:Number(productForm.costPrice), sellingPrice:Number(productForm.sellingPrice) }) }); setProductForm({ productId:'', providerSku:'', costPrice:'', sellingPrice:'', status:'inactive' }); setMessage('Pemetaan produk Otomax berhasil disimpan.'); await load(); } catch(e:any) { setError(e.message || 'Gagal menyimpan produk Otomax.'); } finally { setBusy(false); }
  }
  async function updateProduct(item: Mapping, patch: Partial<Mapping>) {
    const next={...item,...patch}; setBusy(true); setError('');
    try { await call('/api/provider/otomax/products/'+item.id,{method:'PUT',body:JSON.stringify({providerSku:next.provider_sku,costPrice:Number(next.cost_price),sellingPrice:Number(next.selling_price),status:next.status})}); await load(); } catch(e:any) { setError(e.message || 'Gagal memperbarui produk Otomax.'); } finally { setBusy(false); }
  }
  async function deleteProduct(item: Mapping) { if(!window.confirm('Hapus pemetaan SKU Otomax untuk '+item.name+'? Produk utama tidak ikut dihapus.'))return; setBusy(true); setError(''); try { await call('/api/provider/otomax/products/'+item.id,{method:'DELETE'}); await load(); } catch(e:any) { setError(e.message || 'Gagal menghapus pemetaan.'); } finally { setBusy(false); }
  }
  async function testTransaction() {
    setTransactionResult(null); setError('');
    if (!testAcknowledged) { setError('Centang persetujuan risiko sebelum mengirim tes transaksi.'); return; }
    setBusy(true);
    try { setTransactionResult(await call('/api/provider/otomax/transaction/test', { method:'POST', body:JSON.stringify(transactionForm) })); }
    catch(e:any) { setError(e.message || 'Tes transaksi Otomax gagal.'); }
    finally { setBusy(false); }
  }
  async function checkBalance() { setBalance(null); setError(''); setBusy(true); try { const result=await call('/api/provider/otomax/balance',{method:'POST',body:JSON.stringify({})}); setBalance(result); } catch(e:any) { setBalance({ ok:false, error:e.message || 'Gagal mengecek saldo Otomax.', ...(e.details || {}) }); } finally { setBusy(false); } }
  async function testPattern() {
    setTestResult(null); setError('');
    try { setTestResult(await call('/api/provider/otomax/patterns/test', { method: 'POST', body: JSON.stringify({ sample, responsePatterns: patterns }) })); }
    catch (e:any) { setError(e.message || 'Gagal menguji pola respons.'); }
  }
  if (!settings && busy) return <div className="panel"><p className="muted">Memuat pengaturan Otomax…</p></div>;
  return <div className="page-stack">
    {view === 'connection' && <div className="panel">
      <div className="panel-head"><div><h3>Koneksi Otomax</h3><p className="muted tiny">Terpisah dari Digiflazz. Produk Digiflazz dan alur transaksi lama tidak diubah.</p></div><span className={settings?.enabled ? 'pill success' : 'pill warn'}>{settings?.enabled ? 'Aktif' : 'Nonaktif'}</span></div>
      {error && <div className="alert error">{error}</div>}{message && <div className="alert success">{message}</div>}
      <div className="form-grid">
        <label>IP Center / Alamat Server Otomax<input value={form.apiCenter} onChange={e=>setForm({...form,apiCenter:e.target.value})} placeholder="http://apirakan.com:9000/"/></label>
        <label>Username / Member ID<input value={form.memberId} onChange={e=>setForm({...form,memberId:e.target.value})} placeholder={settings?.memberIdConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'Username akun Otomax'}/></label>
        <label>Metode autentikasi<select value={form.authMode} onChange={e=>setForm({...form,authMode:e.target.value as any})}><option value="sign">SIGN</option><option value="pin_password">PIN + Password (SW Pulsa)</option></select></label>
        {form.authMode==='sign' ? <label>SIGN<input type="password" autoComplete="new-password" value={form.sign} onChange={e=>setForm({...form,sign:e.target.value})} placeholder={settings?.signConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'Masukkan SIGN Otomax'}/></label> : <><label>PIN<input type="password" autoComplete="new-password" value={form.pin} onChange={e=>setForm({...form,pin:e.target.value})} placeholder={settings?.pinConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'PIN SW Pulsa'}/></label><label>Password<input type="password" autoComplete="new-password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder={settings?.passwordConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'Password SW Pulsa'}/></label></>}
        <label>Interval cek status (detik)<input type="number" min="30" max="300" value={form.pollIntervalSeconds} onChange={e=>setForm({...form,pollIntervalSeconds:Number(e.target.value)})}/></label>
      </div>
      <label className="check-row"><input type="checkbox" checked={form.enabled} onChange={e=>setForm({...form,enabled:e.target.checked})}/> Aktifkan koneksi Otomax</label>
      <p className="muted tiny">Alamat IP Center bisa diganti di sini jika provider memberikan IP Center baru. Gunakan http://apirakan.com:9000/ atau http://IP-PUBLIK:9000/; jangan masukkan IP pengirim provider. Kredensial dienkripsi di server. Jangan kirim PIN, password, atau SIGN melalui chat. Interval awal minimal 30 detik untuk menghindari permintaan status terlalu sering.</p>
      <div className="actions"><button className="secondary" disabled={busy} onClick={()=>void checkBalance()}>Cek Saldo Otomax</button></div>
      {balance && <div className={balance.ok ? 'alert success' : 'alert error'}><b>{balance.ok ? 'Hasil pemeriksaan saldo Otomax' : 'Log diagnostik koneksi Otomax'}</b><p>{balance.error || balance.hint || 'Respons diterima dari provider.'}</p>{balance.stage && <p><b>Tahap:</b> {balance.stage}</p>}{balance.relayHttpStatus !== undefined && <p><b>HTTP relay:</b> {balance.relayHttpStatus}</p>}{balance.providerHttpStatus !== undefined && <p><b>HTTP IP Center:</b> {balance.providerHttpStatus}</p>}{balance.rejectedIp && <p><b>IP yang ditolak Otomax:</b> <code>{balance.rejectedIp}</code></p>}{balance.relayContentType && <p><b>Content-Type relay:</b> {balance.relayContentType}</p>}{balance.hint && <p><b>Petunjuk:</b> {balance.hint}</p>}{balance.relayBodyPreview && <details open><summary>Respons hosting relay (cuplikan aman)</summary><pre>{balance.relayBodyPreview}</pre></details>}{balance.diagnostics && <details open><summary>Detail teknis koneksi</summary><pre>{JSON.stringify(balance.diagnostics,null,2)}</pre></details>}{balance.raw && <details open><summary>Respons mentah IP Center</summary><pre>{balance.raw}</pre></details>}</div>}
      <div className="actions"><button className="primary" disabled={busy} onClick={()=>void save()}>{busy?'Menyimpan…':'Simpan Pengaturan Otomax'}</button><button className="secondary" disabled={busy} onClick={()=>void load()}>Muat Ulang</button><button className="secondary" disabled={busy} onClick={()=>{setTestOpen(true);setTestAcknowledged(false);setTransactionResult(null);}}>Tes Transaksi Otomax</button></div>
    </div>}
    {testOpen && <div className="otomax-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy){setTestOpen(false);setTestAcknowledged(false);}}}>
      <section className="otomax-modal" role="dialog" aria-modal="true" aria-labelledby="otomax-test-title">
        <div className="otomax-modal-head"><div><h3 id="otomax-test-title">Tes Transaksi Otomax</h3><p className="muted tiny">Form tes dibuka terpisah agar halaman koneksi tetap ringkas.</p></div><button className="icon-btn" type="button" disabled={busy} onClick={()=>{setTestOpen(false);setTestAcknowledged(false);}} aria-label="Tutup tes transaksi">×</button></div>
        <div className="alert error"><b>Peringatan transaksi nyata:</b> Ini bukan simulasi. IP Center dapat memproses pesanan sungguhan dan memotong saldo Otomax. Pastikan provider mengizinkan pengujian dan gunakan nomor tujuan yang aman.</div>
        <div className="form-grid">
          <label>Kode Produk Otomax<input value={transactionForm.product} onChange={e=>setTransactionForm({...transactionForm,product:e.target.value})} placeholder="Contoh: PL20"/></label>
          <label>Nomor Tujuan / ID Pelanggan<input value={transactionForm.dest} onChange={e=>setTransactionForm({...transactionForm,dest:e.target.value})} placeholder="Nomor tujuan"/></label>
          <label>Qty<input type="number" min="1" max="99999999" value={transactionForm.qty} onChange={e=>setTransactionForm({...transactionForm,qty:e.target.value})}/></label>
          <label>REFID (unik)<input value={transactionForm.refID} onChange={e=>setTransactionForm({...transactionForm,refID:e.target.value})} placeholder="Contoh: TEST17000001"/></label>
        </div>
        <p className="muted tiny">Gunakan REFID baru untuk setiap tes. Jika status sebelumnya belum jelas, jangan kirim ulang transaksi; periksa dahulu di Otomax.</p>
        <label className="check-row"><input type="checkbox" checked={testAcknowledged} onChange={e=>setTestAcknowledged(e.target.checked)}/> Saya paham tes ini dapat menjadi transaksi nyata dan memotong saldo.</label>
        <div className="actions"><button className="secondary" type="button" disabled={busy} onClick={()=>{setTestOpen(false);setTestAcknowledged(false);}}>Batal</button><button className="primary" disabled={busy || !testAcknowledged || !settings?.memberIdConfigured || !transactionForm.product.trim() || !transactionForm.dest.trim() || !transactionForm.refID.trim() || !/^[0-9]+$/.test(transactionForm.qty) || Number(transactionForm.qty)<1} onClick={()=>void testTransaction()}>{busy?'Mengirim…':'Kirim Tes Transaksi Otomax'}</button></div>
        {transactionResult && <div className="alert success"><b>Respons IP Center</b><p>REFID: {transactionResult.refID} · HTTP: {transactionResult.providerHttpStatus}</p><p>Hasil pola: <b>{transactionResult.parsed?.matched ? transactionResult.parsed.label+' — '+transactionResult.parsed.status : 'Belum dikenali / periksa manual'}</b></p>{transactionResult.parsed?.captures && <pre>{JSON.stringify(transactionResult.parsed.captures,null,2)}</pre>}<p className="muted tiny">{transactionResult.warning}</p><details><summary>Respons mentah Otomax</summary><pre>{transactionResult.raw}</pre></details></div>}
      </section>
    </div>}
    {view === 'products' && <div className="panel">
      <div className="panel-head"><div><h3>Produk Otomax</h3><p className="muted tiny">Mengirim perintah trx ke IP Center dengan Username/Member ID dan autentikasi tersimpan.</p></div><span className="pill warn">Transaksi nyata</span></div>
      <div className="alert error"><b>Peringatan:</b> Ini bukan simulasi. Provider dapat memproses pesanan dan memotong saldo. Gunakan hanya data pengujian yang diizinkan provider.</div>
      <div className="form-grid">
        <label>Kode Produk Otomax<input value={transactionForm.product} onChange={e=>setTransactionForm({...transactionForm,product:e.target.value})} placeholder="Contoh: PL20"/></label>
        <label>Nomor Tujuan / ID Pelanggan<input value={transactionForm.dest} onChange={e=>setTransactionForm({...transactionForm,dest:e.target.value})} placeholder="Nomor tujuan"/></label>
        <label>Qty<input type="number" min="1" max="99999999" value={transactionForm.qty} onChange={e=>setTransactionForm({...transactionForm,qty:e.target.value})}/></label>
        <label>REFID (unik)<input value={transactionForm.refID} onChange={e=>setTransactionForm({...transactionForm,refID:e.target.value})} placeholder="Contoh: TEST17000001"/></label>
      </div>
      <p className="muted tiny">Gunakan REFID baru untuk setiap tes. Jika status sebelumnya belum jelas, jangan kirim ulang transaksi; periksa dahulu di Otomax.</p>
      <div className="actions"><button className="primary" disabled={busy || !settings?.memberIdConfigured || !transactionForm.product.trim() || !transactionForm.dest.trim() || !transactionForm.refID.trim() || !/^[0-9]+$/.test(transactionForm.qty) || Number(transactionForm.qty)<1} onClick={()=>void testTransaction()}>{busy?'Mengirim…':'Kirim Tes Transaksi Otomax'}</button></div>
      {transactionResult && <div className="alert success"><b>Respons IP Center</b><p>REFID: {transactionResult.refID} · HTTP: {transactionResult.providerHttpStatus}</p><p>Hasil pola: <b>{transactionResult.parsed?.matched ? transactionResult.parsed.label+' — '+transactionResult.parsed.status : 'Belum dikenali / periksa manual'}</b></p>{transactionResult.parsed?.captures && <pre>{JSON.stringify(transactionResult.parsed.captures,null,2)}</pre>}<p className="muted tiny">{transactionResult.warning}</p><details><summary>Respons mentah Otomax</summary><pre>{transactionResult.raw}</pre></details></div>}
    </div>
    <div className="panel">
      <div className="panel-head"><div><h3>Produk Otomax</h3><p className="muted tiny">Buat produk terpisah di menu Produk NcPulsa tanpa SKU Digiflazz dan biarkan statusnya Nonaktif. Produk tetap tersembunyi dari Member sampai routing dan relay lolos pengujian. Harga modal dan jual disimpan terpisah.</p></div><span className="pill">{mappings.length} produk</span></div>
      <div className="form-grid">
        <label>Produk NcPulsa<select value={productForm.productId} onChange={e=>setProductForm({...productForm,productId:e.target.value})}><option value="">Pilih produk nonaktif tanpa SKU Digiflazz</option>{products.filter(p=>!p.provider_sku && p.product_type==='prepaid' && p.status==='inactive' && !mappings.some(m=>m.product_id===p.id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>SKU / Kode Otomax<input value={productForm.providerSku} onChange={e=>setProductForm({...productForm,providerSku:e.target.value})} placeholder="Contoh: PL20"/></label>
        <label>Harga Modal Otomax (Rp)<input type="number" min="0" value={productForm.costPrice} onChange={e=>setProductForm({...productForm,costPrice:e.target.value})}/></label>
        <label>Harga Jual Member (Rp)<input type="number" min="0" value={productForm.sellingPrice} onChange={e=>setProductForm({...productForm,sellingPrice:e.target.value})}/></label>
        <label>Status<select value={productForm.status} onChange={e=>setProductForm({...productForm,status:e.target.value})}><option value="inactive">Nonaktif (aman)</option><option value="active">Aktif</option></select></label>
      </div>
      <div className="actions"><button className="primary" disabled={busy || !productForm.productId || !productForm.providerSku || productForm.costPrice==='' || productForm.sellingPrice===''} onClick={()=>void saveProduct()}>Tambah Produk Otomax</button></div>
      <div className="table-wrap"><table><thead><tr><th>Produk</th><th>SKU Otomax</th><th>Modal</th><th>Jual</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{mappings.map(item=><tr key={item.id}><td>{item.name}<small className="muted">{item.category_name}</small></td><td><input value={item.provider_sku} onChange={e=>setMappings(rows=>rows.map(x=>x.id===item.id?{...x,provider_sku:e.target.value}:x))} onBlur={()=>void updateProduct(item,{provider_sku:item.provider_sku})}/></td><td><input type="number" min="0" value={item.cost_price} onChange={e=>setMappings(rows=>rows.map(x=>x.id===item.id?{...x,cost_price:Number(e.target.value)}:x))} onBlur={()=>void updateProduct(item,{cost_price:item.cost_price})}/></td><td><input type="number" min={item.cost_price} value={item.selling_price} onChange={e=>setMappings(rows=>rows.map(x=>x.id===item.id?{...x,selling_price:Number(e.target.value)}:x))} onBlur={()=>void updateProduct(item,{selling_price:item.selling_price})}/></td><td><select value={item.status} onChange={e=>void updateProduct(item,{status:e.target.value})}><option value="inactive">Nonaktif</option><option value="active">Aktif</option></select></td><td><button className="secondary" type="button" onClick={()=>void deleteProduct(item)}>Hapus</button></td></tr>)}{!mappings.length&&<tr><td colSpan={6} className="muted">Belum ada pemetaan produk Otomax.</td></tr>}</tbody></table></div>
      <p className="muted tiny">Pemetaan ini belum mengirim transaksi. Produk yang diaktifkan baru bisa digunakan setelah routing transaksi Otomax dan relay server selesai diuji.</p>
    </div>}
    {view === 'patterns' && <div className="panel">
      <div className="panel-head"><div><h3>Pola Respons Otomax</h3><p className="muted tiny">Uji contoh teks secara lokal di API. Respons yang tidak cocok harus tetap dianggap belum diketahui.</p></div></div>
      <div className="table-wrap"><table><thead><tr><th>Nama pola</th><th>Regex</th><th>Status</th><th>Prioritas</th><th>Parameter balasan</th><th>Aktif</th><th></th></tr></thead><tbody>{patterns.map((p,index)=><tr key={p.id}><td><input aria-label="Nama pola" value={p.label} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,label:e.target.value}:x))}/></td><td><input aria-label="Regex pola" value={p.pattern} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,pattern:e.target.value}:x))}/></td><td><select value={p.status} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,status:e.target.value}:x))}><option value="success">Sukses</option><option value="pending">Proses</option><option value="failed">Gagal</option><option value="customer_error">Kesalahan tujuan</option><option value="unknown">Belum diketahui</option></select></td><td><input type="number" min="0" max="10000" value={p.priority} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,priority:Number(e.target.value)}:x))}/></td><td><input aria-label="Parameter balasan" value={p.replyTemplate || ''} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,replyTemplate:e.target.value}:x))} placeholder="Contoh: keterangan=[keterangan]"/></td><td><input type="checkbox" checked={p.enabled} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,enabled:e.target.checked}:x))}/></td><td><button className="secondary" type="button" onClick={()=>setPatterns(rows=>rows.filter((_,i)=>i!==index))}>Hapus</button></td></tr>)}</tbody></table></div>
      <div className="actions"><button className="secondary" type="button" onClick={()=>setPatterns(rows=>[...rows,{id:'custom_'+Date.now(),label:'Pola baru',pattern:'KATA KUNCI',status:'pending',enabled:true,priority:Math.max(0,...rows.map(x=>x.priority))+10}])}>Tambah Pola</button><button className="primary" type="button" disabled={busy} onClick={()=>void save()}>Simpan Koneksi & Pola Respons</button></div>
      <label>Contoh respons<textarea rows={3} value={sample} onChange={e=>setSample(e.target.value)} placeholder="Tempel respons Otomax untuk menguji pola"/></label>
      <div className="actions"><button className="secondary" onClick={()=>void testPattern()}>Uji Pola Respons</button></div>
      {testResult && <p className={testResult.matched?'success':'muted'}>{testResult.matched ? 'Cocok: '+testResult.label+' → '+testResult.status : 'Tidak ada pola cocok. Status: belum diketahui.'}</p>}
      <p className="muted tiny">Pola bawaan tersedia untuk SUKSES, SUDAH PERNAH SUKSES, PROSES, MASIH DALAM PROSES, GAGAL, TUJUAN SALAH, dan SUDAH PERNAH MENUNGGU JAWABAN. Atur prioritas agar pola yang lebih spesifik diperiksa lebih dahulu.</p>
    </div>}
    {view === 'connection' && <div className="panel"><h3>Catatan keamanan koneksi</h3><p className="muted tiny">Otomax yang diberikan menggunakan HTTP, bukan HTTPS. Walaupun akses dari Worker ke relay dapat memakai HTTPS, komunikasi relay menuju Otomax tetap tidak terenkripsi. Jika provider menolak akses, minta whitelist IPv4 publik OUTBOUND hosting yang statis. IP ini harus dikonfirmasi oleh penyedia hosting; jangan gunakan IP server masuk, IP lokal, atau IP Cloudflare. Log Cek Saldo menampilkan tahap dan detail koneksi tanpa membuka kredensial.</p></div>}
  </div>;
}
