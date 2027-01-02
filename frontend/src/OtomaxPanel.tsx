import { useEffect, useState } from 'react';

const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';
type Pattern = { id: string; label: string; keyword?: string; pattern: string; example?: string; status: string; enabled: boolean; priority: number; replyTemplate?: string };
type ProductOption = { id: string; name: string; provider_sku?: string|null; product_type: string; status: string; category_id?: string; category_name?: string|null };
type Mapping = { id:string; product_id:string; provider_sku:string; cost_price:number; selling_price:number; status:string; name:string; brand?:string; category_name:string };
type Settings = { enabled: boolean; apiCenter: string; memberIdConfigured: boolean; authMode: 'sign'|'pin_password'; signConfigured: boolean; pinConfigured: boolean; passwordConfigured: boolean; pollIntervalSeconds: number; responsePatterns: Pattern[] };
async function call(path: string, init: RequestInit = {}) {
  const response = await fetch(API + path, { ...init, credentials: 'include', headers: { 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error:any = new Error(data.error || 'Permintaan gagal.'); error.details = data; throw error; }
  return data;
}
export default function OtomaxPanel({ view = 'connection' }: { view?: 'connection' | 'products' | 'patterns' | 'test' | 'balance' }) {
  const [settings, setSettings] = useState<Settings|null>(null);
  const [providerStatus, setProviderStatus] = useState<any>(null);
  const [requestLogs, setRequestLogs] = useState<any[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [productForm, setProductForm] = useState({ categoryId:'', productId:'', providerSku:'', costPrice:'', sellingPrice:'', status:'inactive' });
  const [form, setForm] = useState({ apiCenter: 'http://apirakan.com:9000/', memberId: '', authMode: 'sign' as 'sign'|'pin_password', sign: '', pin: '', password: '', enabled: false, pollIntervalSeconds: 60 });
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [sample, setSample] = useState('SUKSES');
  const [testResult, setTestResult] = useState<any>(null);
  const [reviewResult, setReviewResult] = useState<any>(null);
  const [balance, setBalance] = useState<any>(null);
  const [statusRefId, setStatusRefId] = useState('');
  const [transactionStatusResult, setTransactionStatusResult] = useState<any>(null);
  const [priceImportText, setPriceImportText] = useState('SKU,HargaModal');
  const [priceImportResult, setPriceImportResult] = useState<any>(null);
  const [transactionForm, setTransactionForm] = useState({ product: '', dest: '', qty: '1', refID: '' });
  const [transactionResult, setTransactionResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [testAcknowledged, setTestAcknowledged] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function load() {
    setBusy(true); setError('');
    try { const [data, productData, mappingData, statusData, logData] = await Promise.all([call('/api/provider/otomax/settings'), (async()=>{const all:ProductOption[]=[];for(let offset=0;offset<10000;offset+=100){const page=await call('/api/provider/otomax/products/available?limit=100&offset='+offset);const rows=page.items||[];all.push(...rows);if(rows.length<100)break;}return all;})(), call('/api/provider/otomax/products'), call('/api/provider/otomax/status'), call('/api/provider/otomax/logs?limit=20')]); setSettings(data); setProviderStatus(statusData); setRequestLogs(logData.items || []); setPatterns(data.responsePatterns || []); setProducts(productData); setMappings(mappingData.items || []); setForm(v => ({ ...v, apiCenter: data.apiCenter, authMode: data.authMode, enabled: data.enabled, pollIntervalSeconds: data.pollIntervalSeconds })); }
    catch (e:any) { setError(e.message || 'Gagal memuat pengaturan Otomax.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => { setTestOpen(false); setTestAcknowledged(false); }, [view]);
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
  function parsePriceImport(text: string) {
    return text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).filter((line,index)=>!(index===0 && /sku/i.test(line.split(/[\t,;]/)[0]))).map(line=>{
      const parts=line.split(/[\t,;]/).map(x=>x.trim().replace(/^["']|["']$/g,''));
      return {sku:parts[0]||'',costPrice:Number(String(parts[1]||'').replace(/[^0-9]/g,''))};
    });
  }
  async function previewPriceImport() {
    setBusy(true); setError(''); setPriceImportResult(null);
    try { setPriceImportResult(await call('/api/provider/otomax/products/import-pricelist',{method:'POST',body:JSON.stringify({items:parsePriceImport(priceImportText),apply:false})})); }
    catch(e:any) { setError(e.message||'Gagal memeriksa pricelist.'); setPriceImportResult(e.details||null); }
    finally { setBusy(false); }
  }
  async function applyPriceImport() {
    if (!priceImportResult?.preview || !priceImportResult.matched) return;
    setBusy(true); setError('');
    try { const result=await call('/api/provider/otomax/products/import-pricelist',{method:'POST',body:JSON.stringify({items:parsePriceImport(priceImportText),apply:true})}); setPriceImportResult(result); setMessage('Harga modal OtomaX berhasil diperbarui: '+result.updated+' produk.'); await load(); }
    catch(e:any) { setError(e.message||'Gagal menerapkan pricelist.'); }
    finally { setBusy(false); }
  }
  async function saveProduct() {
    setBusy(true); setError(''); setMessage('');
    try { await call('/api/provider/otomax/products', { method:'POST', body:JSON.stringify({ ...productForm, costPrice:Number(productForm.costPrice), sellingPrice:Number(productForm.sellingPrice) }) }); setProductForm({ categoryId:'', productId:'', providerSku:'', costPrice:'', sellingPrice:'', status:'inactive' }); setMessage('Pemetaan produk Otomax berhasil disimpan.'); await load(); } catch(e:any) { setError(e.message || 'Gagal menyimpan produk Otomax.'); } finally { setBusy(false); }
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
    try { setTransactionResult(await call('/api/provider/otomax/transaction/test', { method:'POST', body:JSON.stringify({ ...transactionForm, acknowledgeRisk: true }) })); }
    catch(e:any) { setError(e.message || 'Tes transaksi Otomax gagal.'); }
    finally { setBusy(false); }
  }
  async function checkBalance() { setBalance(null); setError(''); setBusy(true); try { const result=await call('/api/provider/otomax/balance',{method:'POST',body:JSON.stringify({})}); setBalance(result); } catch(e:any) { setBalance({ ok:false, error:e.message || 'Gagal mengecek saldo Otomax.', ...(e.details || {}) }); } finally { setBusy(false); } }
  async function checkTransactionStatus() { setTransactionStatusResult(null); setError(''); setBusy(true); try { const result=await call('/api/provider/otomax/transaction/status',{method:'POST',body:JSON.stringify({refID:statusRefId.trim()})}); setTransactionStatusResult(result); await load(); } catch(e:any) { setTransactionStatusResult({ok:false,...(e.details||{}),error:e.message||'Gagal memeriksa status transaksi.'}); } finally { setBusy(false); } }
  function reviewPattern(item: Pattern) {
    setReviewResult(null);
    if (item.example?.trim()) setSample(item.example.trim());
    const required = ['refid','tujuan','serial_number','price','balance'];
    try {
      const regex = new RegExp(item.pattern);
      const match = regex.exec(sample);
      const groupNames = [...item.pattern.matchAll(/\(\?<([A-Za-z_$][A-Za-z0-9_$]*)>/g)].map(x=>x[1]);
      const missing = required.filter(name=>!groupNames.includes(name));
      setReviewResult({ valid:true, matched:!!match, groups:groupNames, missing, captures:match?.groups || null, match:match?.[0] || null, index:match?.index ?? null });
    } catch(e:any) {
      setReviewResult({ valid:false, error:e.message || 'Format regex tidak valid.' });
    }
  }
  async function testPattern() {
    setTestResult(null); setError('');
    try { setTestResult(await call('/api/provider/otomax/patterns/test', { method: 'POST', body: JSON.stringify({ sample, responsePatterns: patterns }) })); }
    catch (e:any) { setError(e.message || 'Gagal menguji pola respons.'); }
  }
  if (!settings && busy) return <div className="panel"><p className="muted">Memuat pengaturan Otomax…</p></div>;
  return <div className="page-stack otomax-workspace">
    {error && <div className="alert error">{error}</div>}{message && <div className="alert success">{message}</div>}
    {view === 'connection' && <div className="panel">
      <div className="panel-head"><div><h3>Koneksi Otomax</h3><p className="muted tiny">Terpisah dari Digiflazz. Produk Digiflazz dan alur transaksi lama tidak diubah.</p></div><span className={settings?.enabled ? 'pill success' : 'pill warn'}>{settings?.enabled ? 'Aktif' : 'Nonaktif'}</span></div>
      {providerStatus && <div className="alert"><b>Status konfigurasi:</b> {providerStatus.configurationReady ? 'Lengkap' : 'Belum lengkap'} · {providerStatus.enabled ? 'Diaktifkan' : 'Nonaktif'}<div className="table-wrap"><table><tbody>{Object.entries(providerStatus.checks || {}).map(([key,value])=><tr key={key}><td>{key}</td><td>{value ? 'OK' : 'Belum siap'}</td></tr>)}</tbody></table></div><p className="muted tiny">{providerStatus.note}</p></div>}
      <div className="form-grid">
        <label>IP Center / Alamat Server Otomax<input value={form.apiCenter} onChange={e=>setForm({...form,apiCenter:e.target.value})} placeholder="http://apirakan.com:9000/"/></label>
        <label>Username / Member ID<input value={form.memberId} onChange={e=>setForm({...form,memberId:e.target.value})} placeholder={settings?.memberIdConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'Username akun Otomax'}/></label>
        <label>Metode autentikasi<select value={form.authMode} onChange={e=>setForm({...form,authMode:e.target.value as any})}><option value="sign">SIGN</option><option value="pin_password">PIN + Password (SW Pulsa)</option></select></label>
        {form.authMode==='sign' ? <label>SIGN<input type="password" autoComplete="new-password" value={form.sign} onChange={e=>setForm({...form,sign:e.target.value})} placeholder={settings?.signConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'Masukkan SIGN Otomax'}/></label> : <><label>PIN<input type="password" autoComplete="new-password" value={form.pin} onChange={e=>setForm({...form,pin:e.target.value})} placeholder={settings?.pinConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'PIN SW Pulsa'}/></label><label>Password<input type="password" autoComplete="new-password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder={settings?.passwordConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'Password SW Pulsa'}/></label></>}
        <label>Interval cek status (detik)<input type="number" min="30" max="300" value={form.pollIntervalSeconds} onChange={e=>setForm({...form,pollIntervalSeconds:Number(e.target.value)})}/></label>
      </div>
      <label className="check-row"><input type="checkbox" checked={form.enabled} onChange={e=>setForm({...form,enabled:e.target.checked})}/> Aktifkan koneksi Otomax</label>
      <p className="muted tiny">Gunakan hostname IP Center resmi provider: http://apirakan.com:9000/. Jangan mengganti dengan IP pengirim provider atau alamat IP lain tanpa instruksi resmi provider. Kredensial dienkripsi di server. Jangan kirim PIN, password, atau SIGN melalui chat. Interval awal minimal 30 detik untuk menghindari permintaan status terlalu sering.</p>
      <div className="actions"><button className="primary" disabled={busy} onClick={()=>void save()}>{busy?'Menyimpan…':'Simpan Pengaturan Otomax'}</button><button className="secondary" disabled={busy} onClick={()=>void load()}>Muat Ulang</button></div>
    </div>}
    {view === 'balance' && <div className="panel">
      <div className="panel-head"><div><h3>Cek Saldo Otomax</h3><p className="muted tiny">Periksa saldo akun Otomax secara manual. Halaman ini terpisah dari pengaturan koneksi dan tes transaksi.</p></div><span className={settings?.enabled ? 'pill success' : 'pill warn'}>{settings?.enabled ? 'Koneksi aktif' : 'Koneksi nonaktif'}</span></div>
      <p className="muted tiny">Pastikan Setting Otomax sudah benar. Pemeriksaan saldo tidak mengirim transaksi pembelian.</p>
      <div className="actions"><button className="primary" disabled={busy || !settings?.memberIdConfigured} onClick={()=>void checkBalance()}>{busy?'Memeriksa…':'Periksa Saldo Otomax'}</button><button className="secondary" disabled={busy} onClick={()=>void load()}>Muat Ulang Status</button></div>
      {!settings?.memberIdConfigured && <p className="muted tiny">Lengkapi Username / Member ID dan autentikasi pada halaman Setting Otomax terlebih dahulu.</p>}
      <div className="panel" style={{marginTop:12}}><div className="panel-head"><h4>Riwayat Permintaan Otomax</h4><button className="secondary" type="button" disabled={busy} onClick={()=>void load()}>Muat Ulang</button></div><div className="table-wrap"><table><thead><tr><th>Waktu</th><th>Jenis</th><th>REFID</th><th>HTTP</th><th>Durasi</th><th>Respons</th></tr></thead><tbody>{requestLogs.map(log=><tr key={log.id}><td>{log.created_at}</td><td>{log.mode}</td><td>{log.request_ref}</td><td>{log.http_status}</td><td>{log.duration_ms} ms</td><td><details><summary>Lihat</summary><pre>{log.response_body}</pre></details></td></tr>)}{!requestLogs.length&&<tr><td colSpan={6} className="muted">Belum ada riwayat permintaan.</td></tr>}</tbody></table></div></div>
      <div className="panel" style={{marginTop:12}}>
        <h4>Cek Status Transaksi Otomax</h4>
        <p className="muted tiny">Masukkan REFID transaksi yang sudah pernah dikirim. Pemeriksaan memakai check=1 dan tidak membuat transaksi baru.</p>
        <div className="form-grid">
          <label>REFID transaksi<input value={statusRefId} onChange={e=>setStatusRefId(e.target.value)} placeholder="Masukkan REFID yang sudah ada"/></label>
        </div>
        <div className="actions"><button className="primary" type="button" disabled={busy || !settings?.memberIdConfigured || !/^[A-Za-z0-9._-]{3,100}$/.test(statusRefId.trim())} onClick={()=>void checkTransactionStatus()}>{busy?'Memeriksa…':'Cek Status dengan REFID'}</button></div>
        {transactionStatusResult && <div className={transactionStatusResult.ok ? 'alert success' : 'alert error'}>
          <b>{transactionStatusResult.ok ? 'Hasil cek status Otomax' : 'Pemeriksaan status gagal'}</b>
          <p>REFID: {transactionStatusResult.refID || statusRefId} · HTTP: {transactionStatusResult.providerHttpStatus ?? '—'}</p>
          <p>Status pola: <b>{transactionStatusResult.parsed?.status || 'unknown'}</b>{transactionStatusResult.parsed?.label ? ' — '+transactionStatusResult.parsed.label : ''}</p>
          {transactionStatusResult.error && <p>{transactionStatusResult.error}</p>}
          {transactionStatusResult.warning && <p>{transactionStatusResult.warning}</p>}
          {transactionStatusResult.raw && <details><summary>Respons mentah IP Center</summary><pre>{transactionStatusResult.raw}</pre></details>}
        </div>}
      </div>
      {balance && <div className={balance.ok ? 'alert success' : 'alert error'}><b>{balance.ok ? 'Hasil pemeriksaan saldo Otomax' : 'Log diagnostik koneksi Otomax'}</b><p>{balance.error || balance.hint || 'Respons diterima dari provider.'}</p>{balance.balance !== undefined && <p><b>Saldo:</b> Rp {Number(balance.balance).toLocaleString('id-ID')}</p>}{balance.stage && <p><b>Tahap:</b> {balance.stage}</p>}{balance.relayHttpStatus !== undefined && <p><b>HTTP relay:</b> {balance.relayHttpStatus}</p>}{balance.providerHttpStatus !== undefined && <p><b>HTTP IP Center:</b> {balance.providerHttpStatus}</p>}{balance.rejectedIp && <p><b>IP yang ditolak Otomax:</b> <code>{balance.rejectedIp}</code></p>}{balance.relayContentType && <p><b>Content-Type relay:</b> {balance.relayContentType}</p>}{balance.hint && <p><b>Petunjuk:</b> {balance.hint}</p>}{balance.relayBodyPreview && <details open><summary>Respons hosting relay (cuplikan aman)</summary><pre>{balance.relayBodyPreview}</pre></details>}{balance.diagnostics && <details open><summary>Detail teknis koneksi</summary><pre>{JSON.stringify(balance.diagnostics,null,2)}</pre></details>}{balance.raw && <details open><summary>Respons mentah IP Center</summary><pre>{balance.raw}</pre></details>}</div>}
    </div>}
    {view === 'test' && <div className="panel">
      <div className="panel-head"><div><h3>Tes Transaksi Otomax</h3><p className="muted tiny">Halaman ini hanya menampilkan petunjuk. Form transaksi tidak dibuka otomatis.</p></div><span className={settings?.enabled ? 'pill success' : 'pill warn'}>{settings?.enabled ? 'Koneksi aktif' : 'Koneksi nonaktif'}</span></div>
      <div className="alert error"><b>Perhatian:</b> Tes dapat mengirim pesanan nyata dan memotong saldo Otomax. Pastikan kode produk, tujuan, dan izin pengujian sudah benar.</div>
      <div className="actions"><button className="primary" disabled={busy || !settings?.memberIdConfigured} onClick={()=>{setError('');setTransactionResult(null);setTestAcknowledged(false);setTestOpen(true);}}>Buka Form Tes Transaksi</button></div>
      {!settings?.memberIdConfigured && <p className="muted tiny">Lengkapi Setting Otomax terlebih dahulu sebelum membuka form tes.</p>}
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
      <div className="panel-head"><div><h3>Produk Otomax</h3><p className="muted tiny">Buat produk terpisah di menu Produk NcPulsa tanpa SKU Digiflazz dan biarkan statusnya Nonaktif. Produk aktif ditampilkan sebagai referensi tetapi tidak dapat dipilih. Pemetaan baru disimpan Nonaktif agar tidak mengubah alur transaksi Member. Harga modal dan jual disimpan terpisah.</p></div><span className="pill">{mappings.length} produk</span></div>
      <div className="panel" style={{marginTop:12}}>
        <h4>Impor Pricelist OtomaX</h4>
        <p className="muted tiny">Tempel data ekspor provider dengan format SKU,HargaModal, satu produk per baris. Contoh: PL20,12500. Fitur ini menggunakan data pricelist dari provider; endpoint harga otomatis Rakan belum terverifikasi.</p>
        <label>Data pricelist CSV / TSV<textarea rows={6} value={priceImportText} onChange={e=>{setPriceImportText(e.target.value);setPriceImportResult(null);}} placeholder={'SKU,HargaModal\nPL20,12500\nPL25,15000'}/></label>
        <div className="actions"><button className="secondary" type="button" disabled={busy||!priceImportText.trim()} onClick={()=>void previewPriceImport()}>Periksa Data Pricelist</button><button className="primary" type="button" disabled={busy||!priceImportResult?.preview||!priceImportResult?.matched} onClick={()=>void applyPriceImport()}>Terapkan Harga Modal</button></div>
        {priceImportResult && <div className={priceImportResult.error?'alert error':'alert'}>
          <b>{priceImportResult.error||(priceImportResult.applied?'Impor harga selesai':'Hasil pemeriksaan pricelist')}</b>
          <p>Total: {priceImportResult.total??priceImportResult.updated??0} · Cocok: {priceImportResult.matched??priceImportResult.updated??0} · Tidak cocok: {priceImportResult.unmatched??priceImportResult.unmatchedRows?.length??0} · Margin berisiko: {priceImportResult.marginWarnings??0}</p>
          {priceImportResult.note&&<p>{priceImportResult.note}</p>}
          {priceImportResult.rows?.length>0&&<div className="table-wrap"><table><thead><tr><th>SKU</th><th>Harga lama</th><th>Harga baru</th><th>Harga jual</th><th>Hasil</th></tr></thead><tbody>{priceImportResult.rows.map((r:any)=><tr key={r.row}><td>{r.sku}</td><td>{r.previousCostPrice??'—'}</td><td>{r.costPrice}</td><td>{r.sellingPrice??'—'}</td><td>{!r.matched?'SKU tidak ditemukan':r.marginWarning?'Modal melebihi harga jual':'Siap'}</td></tr>)}</tbody></table></div>}
          {priceImportResult.unmatchedRows?.length>0&&<p>SKU tidak ditemukan: {priceImportResult.unmatchedRows.map((r:any)=>r.sku).join(', ')}</p>}
        </div>}
        <p className="muted tiny">Impor hanya mengubah harga modal pada SKU yang sudah dipetakan. Harga jual, status aktif/nonaktif, dan produk Digiflazz tetap. Produk tidak otomatis diaktifkan.</p>
      </div>
      <div className="otomax-product-picker">
        <div className="otomax-picker-heading"><div><b>Pilih kategori dan produk</b><p className="muted tiny">Daftar menampilkan produk prabayar tanpa SKU provider. Produk aktif terlihat, tetapi harus dinonaktifkan dahulu agar aman dipetakan ke OtomaX.</p></div><span className="pill">{products.length} produk ditemukan</span></div>
        <div className="form-grid">
          <label>Kategori produk<select value={productForm.categoryId} onChange={e=>setProductForm({...productForm,categoryId:e.target.value,productId:''})}><option value="">Pilih kategori</option>{[...new Map(products.filter(p=>!mappings.some(m=>m.product_id===p.id)).map(p=>[p.category_id||p.category_name||'uncategorized',{id:p.category_id||p.category_name||'uncategorized',name:p.category_name||'Kategori belum diatur'}])).values()].sort((a,b)=>a.name.localeCompare(b.name)).map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label>Produk NcPulsa<select value={productForm.productId} onChange={e=>setProductForm({...productForm,productId:e.target.value})} disabled={!productForm.categoryId}><option value="">{productForm.categoryId?'Pilih produk':'Pilih kategori terlebih dahulu'}</option>{products.filter(p=>(p.category_id||p.category_name||'uncategorized')===productForm.categoryId&&!mappings.some(m=>m.product_id===p.id)).sort((a,b)=>a.name.localeCompare(b.name)).map(p=><option key={p.id} value={p.id} disabled={p.status!=='inactive'}>{p.name}{p.status==='active'?' — nonaktifkan dahulu':''}</option>)}</select></label>
        </div>
        {!products.length&&<div className="alert"><b>Belum ada produk untuk dipetakan.</b><p>Buat produk prabayar pada menu Produk, pilih kategori aktif, dan set status Nonaktif. Setelah itu tekan Muat Ulang di halaman ini.</p></div>}
        {!!products.length&&!products.some(p=>p.status==='inactive'&&!mappings.some(m=>m.product_id===p.id))&&<div className="alert"><b>Produk ditemukan, tetapi semuanya masih aktif.</b><p>Untuk menjaga produk tetap tersembunyi dari Member selama integrasi diuji, nonaktifkan produk yang ingin dipetakan melalui menu Produk. Produk aktif tidak dapat dipilih.</p></div>}
      </div>
      <div className="form-grid">
        <label>SKU / Kode Otomax<input value={productForm.providerSku} onChange={e=>setProductForm({...productForm,providerSku:e.target.value})} placeholder="Contoh: PL20"/></label>
        <label>Harga Modal Otomax (Rp)<input type="number" min="0" value={productForm.costPrice} onChange={e=>setProductForm({...productForm,costPrice:e.target.value})}/></label>
        <label>Harga Jual Member (Rp)<input type="number" min="0" value={productForm.sellingPrice} onChange={e=>setProductForm({...productForm,sellingPrice:e.target.value})}/></label>
        <label>Status<select value={productForm.status} onChange={e=>setProductForm({...productForm,status:e.target.value})}><option value="inactive">Nonaktif (aman)</option><option value="active">Aktif</option></select></label>
      </div>
      <div className="actions"><button className="primary" disabled={busy || !productForm.productId || !productForm.providerSku || productForm.costPrice==='' || productForm.sellingPrice===''} onClick={()=>void saveProduct()}>Tambah Produk Otomax</button></div>
      <div className="table-wrap"><table><thead><tr><th>Kategori</th><th>Produk NcPulsa</th><th>SKU Otomax</th><th>Modal</th><th>Jual</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{mappings.map(item=><tr key={item.id}><td>{item.category_name || '—'}</td><td>{item.name}</td><td><input value={item.provider_sku} onChange={e=>setMappings(rows=>rows.map(x=>x.id===item.id?{...x,provider_sku:e.target.value}:x))} onBlur={()=>void updateProduct(item,{provider_sku:item.provider_sku})}/></td><td><input type="number" min="0" value={item.cost_price} onChange={e=>setMappings(rows=>rows.map(x=>x.id===item.id?{...x,cost_price:Number(e.target.value)}:x))} onBlur={()=>void updateProduct(item,{cost_price:item.cost_price})}/></td><td><input type="number" min={item.cost_price} value={item.selling_price} onChange={e=>setMappings(rows=>rows.map(x=>x.id===item.id?{...x,selling_price:Number(e.target.value)}:x))} onBlur={()=>void updateProduct(item,{selling_price:item.selling_price})}/></td><td><select value={item.status} onChange={e=>void updateProduct(item,{status:e.target.value})}><option value="inactive">Nonaktif</option><option value="active">Aktif</option></select></td><td><button className="secondary" type="button" onClick={()=>void deleteProduct(item)}>Hapus</button></td></tr>)}{!mappings.length&&<tr><td colSpan={7} className="muted">Belum ada pemetaan produk Otomax.</td></tr>}</tbody></table></div>
      <p className="muted tiny">Pemetaan ini belum mengirim transaksi. Produk yang diaktifkan baru bisa digunakan setelah routing transaksi Otomax dan relay server selesai diuji.</p>
    </div>}
    {view === 'patterns' && <div className="panel">
      <div className="panel-head"><div><h3>Pola Respons Otomax</h3><p className="muted tiny">Editor dibuat seperti format Serpul: setiap pola memiliki status, catatan, kata kunci, regex (Kolom Putih), dan contoh respons asli (Kolom Hitam). Contoh harus berasal dari balasan OtomaX yang benar-benar diterima.</p></div><span className="pill">{patterns.length} pola</span></div>
      <div className="otomax-pattern-guide"><b>Cara mengedit</b><ol><li>Pilih status hasil transaksi.</li><li>Isi catatan respons sesuai keterangan yang ingin dikenali.</li><li>Isi kata kunci untuk memudahkan identifikasi.</li><li>Masukkan regex di Kolom Putih dan contoh respons asli di Kolom Hitam.</li><li>Tekan Uji Pola sebelum menyimpan.</li></ol><p className="muted tiny">Kata kunci dan contoh hitam adalah dokumentasi/panduan edit; pencocokan transaksi tetap ditentukan oleh regex dan prioritas.</p></div>
      <div className="otomax-pattern-list">{patterns.map((p,index)=><section className="otomax-pattern-card" key={p.id}>
        <div className="otomax-pattern-card-head"><div><span className={'otomax-pattern-status status-'+p.status}>{p.status==='success'?'SUKSES':p.status==='failed'?'GAGAL':p.status==='customer_error'?'KESALAHAN TUJUAN':p.status==='pending'?'PROSES':'BELUM DIKENALI'}</span><strong>{p.label||'Tanpa catatan respons'}</strong></div><label className="otomax-pattern-toggle"><input type="checkbox" checked={p.enabled} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,enabled:e.target.checked}:x))}/> Aktif</label></div>
        <div className="otomax-pattern-fields">
          <label>Status respons<select value={p.status} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,status:e.target.value}:x))}><option value="success">Sukses</option><option value="pending">Proses / Pending</option><option value="failed">Gagal</option><option value="customer_error">Kesalahan tujuan</option><option value="unknown">Belum diketahui</option></select></label>
          <label>Catatan respons<input value={p.label} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,label:e.target.value}:x))} placeholder="Contoh: Nomor tujuan salah"/></label>
          <label>Kata kunci<input value={p.keyword||''} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,keyword:e.target.value}:x))} placeholder="Contoh: GAGAL"/></label>
        </div>
        <label className="otomax-pattern-code-label">Kolom Putih — Pola Regex<textarea rows={4} spellCheck={false} value={p.pattern} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,pattern:e.target.value}:x))} placeholder="Masukkan regex pola respons"/></label>
        <label className="otomax-pattern-code-label">Kolom Hitam — Contoh Respons Provider<textarea rows={3} spellCheck={false} value={p.example||''} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,example:e.target.value}:x))} placeholder="Tempel contoh respons asli dari OtomaX"/></label>
        <details className="otomax-pattern-advanced"><summary>Pengaturan lanjutan</summary><div className="otomax-pattern-fields"><label>Prioritas (angka lebih kecil diproses dahulu)<input type="number" min="0" max="10000" value={p.priority} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,priority:Number(e.target.value)}:x))}/></label><label>Parameter balasan<input value={p.replyTemplate||''} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,replyTemplate:e.target.value}:x))} placeholder="Contoh: keterangan=[keterangan]"/></label></div></details>
        <div className="actions"><button className="secondary" type="button" onClick={()=>reviewPattern(p)}>Uji Pola Ini</button><button className="secondary" type="button" onClick={()=>setPatterns(rows=>rows.filter((_,i)=>i!==index))}>Hapus Pola</button></div>
      </section>)}</div>
      <div className="actions"><button className="secondary" type="button" onClick={()=>setPatterns(rows=>[...rows,{id:'custom_'+Date.now(),label:'Pola baru',keyword:'',pattern:'',example:'',status:'pending',enabled:true,priority:Math.max(0,...rows.map(x=>x.priority))+10,replyTemplate:''}])}>Tambah Pola</button><button className="primary" type="button" disabled={busy} onClick={()=>void save()}>Simpan Pola Respons</button></div>
      <label>Contoh respons untuk uji API<textarea rows={3} value={sample} onChange={e=>setSample(e.target.value)} placeholder="Tempel satu baris respons OtomaX yang sebenarnya"/></label>
      <p className="muted tiny">Tombol Uji Pola Ini memakai contoh pada Kolom Hitam untuk memeriksa regex dan named capture. Uji API memakai contoh di atas. Respons yang tidak cocok tetap berstatus belum diketahui.</p>
      {reviewResult && <div className={reviewResult.valid ? (reviewResult.matched ? 'alert success' : 'alert error') : 'alert error'}>
        <b>{reviewResult.valid ? (reviewResult.matched ? 'Regex valid — contoh respons cocok' : 'Regex valid — contoh respons tidak cocok') : 'Regex tidak valid'}</b>
        {reviewResult.error && <p>{reviewResult.error}</p>}
        {reviewResult.valid && <><p><b>Nama capture:</b> {reviewResult.groups.length ? reviewResult.groups.join(', ') : 'Tidak ada named capture'}</p><p><b>Capture wajib yang belum ada:</b> {reviewResult.missing.length ? reviewResult.missing.join(', ') : 'Lengkap'}</p>{reviewResult.matched && <><p><b>Teks yang cocok:</b> <code>{reviewResult.match}</code> · indeks {reviewResult.index}</p><p><b>Hasil capture:</b></p><pre>{JSON.stringify(reviewResult.captures,null,2)}</pre></>}</>}
      </div>}
      <div className="actions"><button className="secondary" onClick={()=>void testPattern()}>Uji Semua Pola di API</button></div>
      {testResult && <p className={testResult.matched?'success':'muted'}>{testResult.matched ? 'Cocok: '+testResult.label+' → '+testResult.status : 'Tidak ada pola cocok. Status: belum diketahui.'}</p>}
      <div className="panel" style={{marginTop:12}}><h4>Contoh pola sukses dengan named capture</h4><pre>{'R#(?<refid>\\d+).+\\.(?<tujuan>\\d+) SUKSES\\. SN\\/Ref: (?<serial_number>.+) Hrg (?<price>[.\\d]+)\\. Sal (?<balance>[.\\d]+)\\. (?<skip2>.+)'}</pre><p className="muted tiny">Capture utama: refid, tujuan, serial_number, price, balance. Capture skip2 bersifat tambahan. Gunakan backslash sebelum titik yang memang harus literal, bukan wildcard.</p>
      <h4>Arti setiap named capture</h4>
      <div className="table-wrap"><table><thead><tr><th>Nama capture</th><th>Bagian respons yang diambil</th><th>Tujuan</th></tr></thead><tbody>
        <tr><td><code>refid</code></td><td>Nomor referensi setelah R#</td><td>Mengaitkan balasan provider dengan transaksi yang dikirim.</td></tr>
        <tr><td><code>tujuan</code></td><td>Nomor tujuan setelah pemisah titik</td><td>Mencocokkan nomor pelanggan/tujuan transaksi.</td></tr>
        <tr><td><code>serial_number</code></td><td>Teks setelah SN/Ref:</td><td>Menyimpan serial number atau referensi bukti transaksi.</td></tr>
        <tr><td><code>price</code></td><td>Angka setelah Hrg</td><td>Mengambil harga yang dilaporkan provider.</td></tr>
        <tr><td><code>balance</code></td><td>Angka setelah Sal</td><td>Mengambil sisa saldo provider setelah transaksi.</td></tr>
        <tr><td><code>skip2</code></td><td>Sisa teks setelah saldo hingga akhir respons</td><td>Menangkap keterangan tambahan provider yang belum punya kolom khusus. Nama skip2 hanya nama variabel; bukan perintah untuk melewati transaksi, bukan status sukses/gagal, dan tidak wajib untuk pencocokan transaksi. Data ini hanya tersedia sebagai capture tambahan untuk pemeriksaan/pengembangan.</td></tr>
      </tbody></table></div>
      <h4>Arti simbol dan bagian regex</h4>
      <div className="table-wrap"><table><thead><tr><th>Potongan</th><th>Arti</th><th>Contoh penggunaan</th></tr></thead><tbody>
        <tr><td><code>R#</code></td><td>Teks tetap yang harus muncul persis sebagai awalan referensi.</td><td>Respons harus memiliki awalan R#.</td></tr>
        <tr><td><code>(?&lt;nama&gt;...)</code></td><td>Named capture: mengambil teks yang cocok di dalam kurung dan menyimpannya dengan nama tertentu.</td><td><code>(?&lt;refid&gt;\\d+)</code> menyimpan angka referensi sebagai refid.</td></tr>
        <tr><td><code>\\d</code></td><td>Satu digit angka 0 sampai 9.</td><td><code>\\d+</code> mengambil rangkaian angka.</td></tr>
        <tr><td><code>+</code></td><td>Elemen sebelumnya harus muncul minimal satu kali.</td><td><code>.+</code> mengambil satu karakter atau lebih.</td></tr>
        <tr><td><code>*</code></td><td>Elemen sebelumnya boleh tidak ada atau muncul berkali-kali.</td><td><code>.*</code> cocok meski keterangan tambahan kosong.</td></tr>
        <tr><td><code>.</code></td><td>Wildcard: satu karakter apa pun, bukan titik tanda baca.</td><td><code>.+</code> mengambil teks; gunakan <code>\\.</code> untuk titik sungguhan.</td></tr>
        <tr><td><code>\\.</code></td><td>Titik literal yang harus benar-benar ada pada respons.</td><td>Memisahkan nomor referensi dan nomor tujuan jika format provider memakai titik.</td></tr>
        <tr><td><code>[...]</code></td><td>Character class: hanya satu karakter dari pilihan di dalam kurung siku.</td><td><code>[.\\d]+</code> menerima digit dan titik pada angka harga/saldo.</td></tr>
        <tr><td><code>\\/</code></td><td>Garis miring; pada JavaScript regex slash dapat ditulis escaped.</td><td><code>SN\\/Ref</code> cocok dengan teks SN/Ref.</td></tr>
        <tr><td><code>\u0020</code></td><td>Spasi literal yang harus sesuai dengan respons.</td><td>Spasi di antara label Hrg dan angka harga.</td></tr>
        <tr><td><code>^</code> / <code>$</code></td><td>Penanda awal dan akhir teks. Tidak dipakai pada contoh saat ini.</td><td>Tambahkan jika ingin memastikan seluruh baris cocok, bukan hanya sebagian.</td></tr>
      </tbody></table></div>
      <h4>Arti pengaturan setiap pola</h4>
      <div className="table-wrap"><table><thead><tr><th>Pengaturan</th><th>Fungsi</th><th>Catatan</th></tr></thead><tbody>
        <tr><td>Nama pola</td><td>Nama yang mudah dikenali admin, misalnya Respons Sukses.</td><td>Untuk identifikasi di daftar pola.</td></tr>
        <tr><td>Regex</td><td>Aturan untuk mengenali format teks balasan Otomax.</td><td>Harus sesuai format respons provider yang sebenarnya.</td></tr>
        <tr><td>Status</td><td>Status transaksi yang ditetapkan jika pola cocok: Sukses, Proses, Gagal, Kesalahan tujuan, atau Belum diketahui.</td><td>Jangan memberi status sukses pada pola yang hanya menunjukkan proses.</td></tr>
        <tr><td>Prioritas</td><td>Urutan pemeriksaan pola; angka prioritas lebih tinggi dimaksudkan diperiksa lebih dahulu jika implementasi server mengurutkannya demikian.</td><td>Pastikan urutan server sesuai dan pola spesifik tidak tertutup pola umum.</td></tr>
        <tr><td>Parameter balasan</td><td>Template/parameter tambahan yang digunakan oleh mekanisme balasan yang mendukungnya.</td><td>Isi mengikuti format yang dipakai backend; contoh placeholder bukan jaminan semua variabel tersedia.</td></tr>
        <tr><td>Aktif</td><td>Menentukan apakah pola diikutkan dalam pengenalan respons.</td><td>Nonaktifkan pola yang belum siap tanpa menghapusnya.</td></tr>
        <tr><td>Review</td><td>Memeriksa sintaks regex dan mencoba pola pada contoh respons di browser.</td><td>Tidak mengirim transaksi dan tidak menyimpan perubahan.</td></tr>
        <tr><td>Uji Pola Respons di API</td><td>Mengirim contoh dan daftar pola ke endpoint pengujian backend.</td><td>Ini menguji parser API, bukan mengirim transaksi pembelian.</td></tr>
      </tbody></table></div>
      <div className="alert"><b>Alur membaca contoh:</b> Regex berjalan dari kiri ke kanan. Teks tetap seperti <code>SUKSES</code>, <code>SN/Ref:</code>, <code>Hrg</code>, dan <code>Sal</code> menjadi penanda. Named capture mengambil nilai yang berada setelah penanda tersebut. Jika ejaan, spasi, urutan, atau tanda baca dari provider berbeda, pola mungkin tidak cocok. Selalu tempel respons asli dari Otomax ke kolom contoh lalu tekan Review sebelum menyimpan pola.</div>
      <div className="alert"><b>Catatan penting tentang skip2:</b> Pada pola <code>(?&lt;skip2&gt;.+)</code>, tanda <code>.+</code> berarti mengambil satu karakter atau lebih sampai akhir teks yang cocok. Karena itu, seluruh keterangan sesudah bagian saldo masuk ke capture bernama <code>skip2</code>. Jika tidak ada teks tambahan, pola ini bisa gagal cocok; gunakan <code>(?&lt;skip2&gt;.*)</code> bila bagian tambahan boleh kosong.</div></div>
      <p className="muted tiny">Pola bawaan tersedia untuk SUKSES, SUDAH PERNAH SUKSES, PROSES, MASIH DALAM PROSES, GAGAL, TUJUAN SALAH, dan SUDAH PERNAH MENUNGGU JAWABAN. Atur prioritas agar pola yang lebih spesifik diperiksa lebih dahulu.</p>
    </div>}
    {view === 'connection' && <div className="panel"><h3>Catatan keamanan koneksi</h3><p className="muted tiny">Otomax yang diberikan menggunakan HTTP, bukan HTTPS. Walaupun akses dari Worker ke relay dapat memakai HTTPS, komunikasi relay menuju Otomax tetap tidak terenkripsi. Jika provider menolak akses, minta whitelist IPv4 publik OUTBOUND hosting yang statis. IP ini harus dikonfirmasi oleh penyedia hosting; jangan gunakan IP server masuk, IP lokal, atau IP Cloudflare. Log Cek Saldo menampilkan tahap dan detail koneksi tanpa membuka kredensial.</p></div>}
  </div>;
}
