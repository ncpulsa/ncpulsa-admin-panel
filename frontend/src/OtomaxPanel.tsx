import { Component, useEffect, useRef, useState } from 'react';

function OtomaxConnectionToggle({ initialEnabled, onChange }: { initialEnabled: boolean; onChange: (enabled: boolean) => void }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  useEffect(() => { setEnabled(initialEnabled); }, [initialEnabled]);
  function toggle() {
    const next = !enabled;
    setEnabled(next);
    onChange(next);
  }
  return <section className={'otomax-connection-toggle ' + (enabled ? 'is-enabled' : 'is-disabled')}>
    <div className="otomax-connection-toggle-copy"><b>Aktifkan koneksi OtomaX</b><span>{enabled ? 'Koneksi akan diaktifkan setelah pengaturan disimpan.' : 'Koneksi OtomaX saat ini dinonaktifkan.'}</span></div>
    <div className="otomax-switch">
      <button type="button" className="otomax-switch-control" role="switch" aria-checked={enabled} aria-label="Aktifkan koneksi OtomaX" onClick={toggle}>
        <span className="otomax-switch-track" aria-hidden="true"><span className="otomax-switch-thumb"/></span>
      </button>
      <span className="otomax-switch-state" aria-live="polite">{enabled ? 'AKTIF' : 'NONAKTIF'}</span>
    </div>
  </section>;
}
import type { ErrorInfo } from 'react';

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
function OtomaxPanelContent({ view = 'connection' }: { view?: 'connection' | 'products' | 'patterns' | 'test' | 'balance' }) {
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
  const [patternModalOpen, setPatternModalOpen] = useState(false);
  const [patternDraft, setPatternDraft] = useState<Pattern>({id:'',label:'Pola Respon Baru',keyword:'',pattern:'',example:'',status:'failed',enabled:true,priority:10,replyTemplate:''});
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
  const enabledTouchedRef = useRef(false);
  const enabledDraftRef = useRef(false);
  async function load() {
    setBusy(true); setError('');
    try {
      // Load the required connection settings first; optional panels must not block the switch.
      const data = await call('/api/provider/otomax/settings');
      setSettings(data);
      const enabledFromApi = data.enabled === true || data.enabled === 1 || data.enabled === '1' || data.enabled === 'true';
      if (!enabledTouchedRef.current) enabledDraftRef.current = enabledFromApi;
      setForm(v => ({ ...v, apiCenter: data.apiCenter || v.apiCenter, authMode: data.authMode || v.authMode, pollIntervalSeconds: Number(data.pollIntervalSeconds) || v.pollIntervalSeconds }));
      setPatterns(Array.isArray(data.responsePatterns) ? data.responsePatterns : []);
      const optionalResults = await Promise.allSettled([
        (async()=>{const all:ProductOption[]=[];for(let offset=0;offset<10000;offset+=100){const page=await call('/api/provider/otomax/products/available?limit=100&offset='+offset);const rows=Array.isArray(page.items)?page.items:[];all.push(...rows);if(rows.length<100)break;}return all;})(),
        call('/api/provider/otomax/products'),
        call('/api/provider/otomax/status'),
        call('/api/provider/otomax/logs?limit=20')
      ]);
      const [availableResult, mappingResult, statusResult, logsResult] = optionalResults;
      if (availableResult.status === 'fulfilled') setProducts(availableResult.value);
      if (mappingResult.status === 'fulfilled') setMappings(Array.isArray(mappingResult.value.items) ? mappingResult.value.items : []);
      if (statusResult.status === 'fulfilled') setProviderStatus(statusResult.value);
      if (logsResult.status === 'fulfilled') setRequestLogs(Array.isArray(logsResult.value.items) ? logsResult.value.items : []);
      const failedOptional = optionalResults.filter(result => result.status === 'rejected').length;
      if (failedOptional) setError(failedOptional + ' data pendukung OtomaX gagal dimuat. Pengaturan koneksi tetap tersedia; tekan Muat Ulang untuk mencoba lagi.');
    }
    catch (e:any) { setError(e.message || 'Gagal memuat pengaturan Otomax.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => { setTestOpen(false); setTestAcknowledged(false); }, [view]);
  async function save() {
    setBusy(true); setError(''); setMessage('');
    try {
      await call('/api/provider/otomax/settings', { method: 'PUT', body: JSON.stringify({ ...form, enabled: enabledDraftRef.current, responsePatterns: patterns, memberId: form.memberId || undefined, sign: form.sign || undefined, pin: form.pin || undefined, password: form.password || undefined }) });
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
  function openPatternModal() {
    setPatternDraft({id:'custom_'+Date.now(),label:'Pola Respon Baru',keyword:'',pattern:'',example:'',status:'failed',enabled:true,priority:Math.max(0,...patterns.map(x=>x.priority))+10,replyTemplate:''});
    setReviewResult(null);
    setPatternModalOpen(true);
  }
  function addPatternDraft() {
    if(!patternDraft.label.trim()||!patternDraft.pattern.trim()) { setError('Isi Catatan Respon dan Pola Regex terlebih dahulu.'); return; }
    setPatterns(rows=>[...rows,{...patternDraft,label:patternDraft.label.trim(),keyword:patternDraft.keyword?.trim()||''}]);
    setPatternModalOpen(false);setReviewResult(null);setError('');
  }
  function reviewPattern(item: Pattern) {
    setReviewResult(null);
    const regexText = String(item.pattern || '').trim();
    const responseText = String(item.example || '').trim();
    if (!regexText) {
      setReviewResult({ valid:false, error:'Isi Kolom Hitam dengan regex sebelum Review Respon.' });
      return;
    }
    try {
      const regex = new RegExp(regexText, 'i');
      const groupNames = [...regexText.matchAll(/\(\?<([A-Za-z_$][A-Za-z0-9_$]*)>/g)].map(x=>x[1]);
      const template = Object.fromEntries(groupNames.map(name=>[name,'']));
      const match = responseText ? regex.exec(responseText) : null;
      setReviewResult({
        valid:true, matched:!!match, groups:groupNames, template,
        captures:match?.groups || null, match:match?.[0] || null,
        index:match?.index ?? null, testedLabel:item.label, testedStatus:item.status,
        hasSample:!!responseText
      });
    } catch(e:any) {
      setReviewResult({ valid:false, error:e.message || 'Format regex tidak valid.', testedLabel:item.label });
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
      <div className="panel-head otomax-connection-head"><div><h3>Koneksi OtomaX</h3><p className="muted tiny">Pengaturan provider terpisah. Produk Digiflazz dan alur transaksi yang sudah berjalan tetap tidak berubah.</p></div></div>
      {providerStatus && <section className="otomax-status-panel"><div className="otomax-status-summary"><div className="otomax-status-summary-item"><span>Kelengkapan konfigurasi</span><strong className={providerStatus.configurationReady ? 'is-ready' : 'is-missing'}>{providerStatus.configurationReady ? 'Lengkap' : 'Belum lengkap'}</strong></div><div className="otomax-status-summary-item"><span>Status koneksi</span><strong className={providerStatus.enabled ? 'is-ready' : 'is-missing'}>{providerStatus.enabled ? 'Aktif' : 'Nonaktif'}</strong></div></div><div className="otomax-status-checks">{Object.entries(providerStatus.checks || {}).map(([key,value])=><div className="otomax-status-check" key={key}><span>{key.replace(/([A-Z])/g,' $1').replace(/^./,s=>s.toUpperCase())}</span><strong className={value ? 'is-ready' : 'is-missing'}>{value ? 'OK' : 'Belum siap'}</strong></div>)}</div><p className="muted tiny">{providerStatus.note}</p></section>}
      <div className="form-grid">
        <label>IP Center / Alamat Server Otomax<input value={form.apiCenter} onChange={e=>setForm({...form,apiCenter:e.target.value})} placeholder="http://apirakan.com:9000/"/></label>
        <label>Username / Member ID<input value={form.memberId} onChange={e=>setForm({...form,memberId:e.target.value})} placeholder={settings?.memberIdConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'Username akun Otomax'}/></label>
        <label>Metode autentikasi<select value={form.authMode} onChange={e=>setForm({...form,authMode:e.target.value as any})}><option value="sign">SIGN</option><option value="pin_password">PIN + Password (SW Pulsa)</option></select></label>
        {form.authMode==='sign' ? <label>SIGN<input type="password" autoComplete="new-password" value={form.sign} onChange={e=>setForm({...form,sign:e.target.value})} placeholder={settings?.signConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'Masukkan SIGN Otomax'}/></label> : <><label>PIN<input type="password" autoComplete="new-password" value={form.pin} onChange={e=>setForm({...form,pin:e.target.value})} placeholder={settings?.pinConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'PIN SW Pulsa'}/></label><label>Password<input type="password" autoComplete="new-password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder={settings?.passwordConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'Password SW Pulsa'}/></label></>}
        <label>Interval cek status (detik)<input type="number" min="30" max="300" value={form.pollIntervalSeconds} onChange={e=>setForm({...form,pollIntervalSeconds:Number(e.target.value)})}/></label>
      </div>
      <OtomaxConnectionToggle initialEnabled={settings?.enabled === true || settings?.enabled === 1 || settings?.enabled === '1' || settings?.enabled === 'true'} onChange={enabled => { enabledTouchedRef.current = true; enabledDraftRef.current = enabled; }}/>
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
        <div className="otomax-picker-heading"><div><b>Pilih kategori dan produk</b><p className="muted tiny">Pilih langsung kategori dan produk prabayar dari katalog NcPulsa yang juga digunakan Digiflazz. Pemetaan OtomaX disimpan terpisah dan berstatus Nonaktif secara default; SKU serta alur Digiflazz tidak diubah.</p></div><span className="pill">{products.length} produk ditemukan</span></div>
        <div className="form-grid">
          <label>Kategori produk<select value={productForm.categoryId} onChange={e=>setProductForm({...productForm,categoryId:e.target.value,productId:''})}><option value="">Pilih kategori</option>{[...new Map(products.filter(p=>!mappings.some(m=>m.product_id===p.id)).map(p=>[p.category_id||p.category_name||'uncategorized',{id:p.category_id||p.category_name||'uncategorized',name:p.category_name||'Kategori belum diatur'}])).values()].sort((a,b)=>a.name.localeCompare(b.name)).map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select><small>Mengikuti kategori katalog NcPulsa / Digiflazz.</small></label>
          <label>Produk NcPulsa<select value={productForm.productId} onChange={e=>setProductForm({...productForm,productId:e.target.value})} disabled={!productForm.categoryId}><option value="">{productForm.categoryId?'Pilih produk':'Pilih kategori terlebih dahulu'}</option>{products.filter(p=>(p.category_id||p.category_name||'uncategorized')===productForm.categoryId&&!mappings.some(m=>m.product_id===p.id)).sort((a,b)=>a.name.localeCompare(b.name)).map(p=><option key={p.id} value={p.id}>{p.name}{p.status==='active'?' — produk aktif':''}</option>)}</select></label>
        </div>
        {!products.length&&<div className="alert"><b>Belum ada produk prabayar yang tersedia.</b><p>Periksa apakah katalog produk NcPulsa sudah memiliki produk prabayar pada kategori aktif. Setelah data tersedia, tekan Muat Ulang.</p></div>}
        {!!products.length&&!products.some(p=>!mappings.some(m=>m.product_id===p.id))&&<div className="alert"><b>Semua produk sudah memiliki pemetaan OtomaX.</b><p>Jika ingin menambahkan SKU OtomaX lain, periksa pemetaan yang sudah tersimpan terlebih dahulu.</p></div>}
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
    {view === 'patterns' && <div className="panel otomax-serpul-editor">
      <div className="panel-head"><div><h3>Pola Respon Prabayar</h3><p className="muted tiny">Format pengaturan mengikuti susunan H2H Serpul.</p></div><span className="pill">{patterns.length} pola</span></div>
      <div className="otomax-serpul-guide"><b>Susunan pola respon H2H</b><span>Setiap pola memiliki Status Respon, Catatan Respon, Kata Kunci, Kolom Putih (contoh respons), dan Kolom Hitam (regex). Tambahkan beberapa pola GAGAL untuk keterangan yang berbeda.</span></div>
      <div className="otomax-serpul-list">{[
        {key:'success',title:'SUKSES',hint:'Respons transaksi sukses dari provider.'},
        {key:'pending',title:'PROSES / BERHASIL',hint:'Respons yang menandakan transaksi masih diproses atau selesai sesuai format provider.'},
        {key:'failed',title:'GAGAL',hint:'Buat pola terpisah untuk setiap catatan gagal, misalnya Nomor Tujuan Salah, Transaksi Gagal, Operator Cut-Off, dan lainnya.'},
        {key:'customer_error',title:'KESALAHAN TUJUAN',hint:'Kesalahan nomor atau tujuan pelanggan.'},
        {key:'unknown',title:'BELUM DIKETAHUI',hint:'Respons yang belum dapat diklasifikasikan.'}
      ].map(group=>{const rows=patterns.map((item,index)=>({item,index})).filter(row=>row.item.status===group.key);return <section className={'otomax-serpul-group status-'+group.key} key={group.key}>
        <div className="otomax-serpul-group-head"><div><b>{group.title}</b><small>{group.hint}</small></div><span>{rows.length} pola</span></div>
        {rows.map(({item:p,index})=><article className="otomax-serpul-item" key={p.id}>
          <div className="otomax-serpul-heading"><b>{p.label||'Pola Respons Baru'}</b><label className="otomax-serpul-enabled"><input type="checkbox" checked={p.enabled} onChange={e=>setPatterns(all=>all.map(x=>x.id===p.id?{...x,enabled:e.target.checked}:x))}/> Aktif</label></div>
          <label className="otomax-serpul-label">Status Respon<select value={p.status} onChange={e=>setPatterns(all=>all.map(x=>x.id===p.id?{...x,status:e.target.value}:x))}><option value="success">SUKSES</option><option value="pending">PROSES / BERHASIL</option><option value="failed">GAGAL</option><option value="customer_error">KESALAHAN TUJUAN</option><option value="unknown">BELUM DIKETAHUI</option></select></label>
          <label className="otomax-serpul-label">Catatan Respon<input value={p.label} onChange={e=>setPatterns(all=>all.map(x=>x.id===p.id?{...x,label:e.target.value}:x))} placeholder="Contoh: Nomor Tujuan Salah"/></label>
          <label className="otomax-serpul-label">Kata Kunci<input value={p.keyword||''} onChange={e=>setPatterns(all=>all.map(x=>x.id===p.id?{...x,keyword:e.target.value}:x))} placeholder="Contoh: SUKSES / BERHASIL / GAGAL"/></label>
          <div className="otomax-serpul-columns">
            <label className="otomax-serpul-label otomax-serpul-white">Kolom Putih — Contoh Respon<textarea rows={5} spellCheck={false} value={p.example||''} onChange={e=>setPatterns(all=>all.map(x=>x.id===p.id?{...x,example:e.target.value}:x))} placeholder="Tempel respons asli dari OtomaX untuk mengisi nilai JSON"/></label>
            <label className="otomax-serpul-label otomax-serpul-black">Kolom Hitam — Pola Regex<textarea rows={5} spellCheck={false} value={p.pattern} onChange={e=>setPatterns(all=>all.map(x=>x.id===p.id?{...x,pattern:e.target.value}:x))} placeholder={String.raw`R#(?<refid>\d+).+\.(?<tujuan>\d+) SUKSES. SN/Ref: (?<serial_number>.+) Hrg (?<price>[.\d]+). Sal (?<balance>[.\d]+). (?<skip2>.+)`}/></label>
          </div>
          <div className="actions"><button className="secondary" type="button" onClick={()=>reviewPattern(p)}>Review Respon</button></div>
          <details className="otomax-serpul-advanced"><summary>Pengaturan Lanjutan</summary><div className="otomax-serpul-footer"><label className="otomax-serpul-label">Prioritas<input type="number" min="0" max="10000" value={p.priority} onChange={e=>setPatterns(all=>all.map(x=>x.id===p.id?{...x,priority:Number(e.target.value)}:x))}/></label><label className="otomax-serpul-label">Parameter Balasan<input value={p.replyTemplate||''} onChange={e=>setPatterns(all=>all.map(x=>x.id===p.id?{...x,replyTemplate:e.target.value}:x))} placeholder="Opsional"/></label></div></details>
          <div className="actions"><button className="secondary" type="button" onClick={()=>reviewPattern(p)}>Uji Pola</button><button className="secondary" type="button" onClick={()=>setPatterns(all=>all.filter(x=>x.id!==p.id))}>Hapus Pola</button></div>
        </article>)}
        {!rows.length&&<div className="otomax-serpul-empty">Belum ada pola pada status ini. Tekan Tambah Pola Respon untuk membuatnya.</div>}
      </section>})}</div>
      <div className="actions otomax-pattern-toolbar"><button className="primary" type="button" onClick={openPatternModal}>＋ Tambah Pola Respon</button><button className="secondary" type="button" disabled={busy} onClick={()=>void save()}>Simpan Pola Respon</button></div>
      <p className="muted tiny">Kolom Putih berisi contoh respons asli, sedangkan Kolom Hitam berisi regex. Review Respon menghasilkan template JSON dari named capture dan nilai JSON jika contoh respons cocok. Sesuaikan pola dengan format respons OtomaX.</p>
      {patternModalOpen&&<div className="otomax-modal-backdrop otomax-pattern-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget){setPatternModalOpen(false);setReviewResult(null);}}}><section className="otomax-modal otomax-pattern-modal" role="dialog" aria-modal="true" aria-labelledby="otomax-pattern-title"><div className="otomax-modal-head"><div><h3 id="otomax-pattern-title">Tambah Pola Respon</h3><p className="muted tiny">Isi contoh asli dan regex. Periksa hasilnya sebelum menambahkan ke daftar.</p></div><button className="icon-btn" type="button" onClick={()=>{setPatternModalOpen(false);setReviewResult(null);}} aria-label="Tutup form pola">×</button></div><div className="otomax-pattern-form-grid"><label className="otomax-serpul-label">Status Respon<select value={patternDraft.status} onChange={e=>setPatternDraft({...patternDraft,status:e.target.value})}><option value="success">SUKSES</option><option value="pending">PROSES / BERHASIL</option><option value="failed">GAGAL</option><option value="customer_error">KESALAHAN TUJUAN</option><option value="unknown">BELUM DIKETAHUI</option></select></label><label className="otomax-serpul-label">Catatan Respon<input value={patternDraft.label} onChange={e=>setPatternDraft({...patternDraft,label:e.target.value})} placeholder="Contoh: Nomor Tujuan Salah"/></label><label className="otomax-serpul-label">Kata Kunci<input value={patternDraft.keyword||''} onChange={e=>setPatternDraft({...patternDraft,keyword:e.target.value})} placeholder="Contoh: GAGAL"/></label></div><div className="otomax-serpul-columns otomax-pattern-code-columns"><label className="otomax-serpul-label otomax-serpul-white">Kolom Putih — Contoh Respon<textarea rows={7} spellCheck={false} value={patternDraft.example||''} onChange={e=>setPatternDraft({...patternDraft,example:e.target.value})} placeholder="Tempel respons asli OtomaX di sini"/></label><label className="otomax-serpul-label otomax-serpul-black">Kolom Hitam — Pola Regex<textarea rows={7} spellCheck={false} value={patternDraft.pattern} onChange={e=>setPatternDraft({...patternDraft,pattern:e.target.value})} placeholder={String.raw`\D*(?<tujuan>\d+) GAGAL. KET:(?<keterangan>.+) Saldo`}/></label></div><details className="otomax-serpul-advanced"><summary>Pengaturan Lanjutan</summary><div className="otomax-serpul-footer"><label className="otomax-serpul-label">Prioritas<input type="number" min="0" max="10000" value={patternDraft.priority} onChange={e=>setPatternDraft({...patternDraft,priority:Number(e.target.value)})}/></label><label className="otomax-serpul-label">Parameter Balasan<input value={patternDraft.replyTemplate||''} onChange={e=>setPatternDraft({...patternDraft,replyTemplate:e.target.value})} placeholder="Opsional"/></label></div></details><label className="otomax-pattern-enabled"><input type="checkbox" checked={patternDraft.enabled} onChange={e=>setPatternDraft({...patternDraft,enabled:e.target.checked})}/> Aktifkan pola setelah ditambahkan</label><div className="actions"><button className="secondary" type="button" onClick={()=>reviewPattern(patternDraft)}>Preview / Review Respon</button><button className="secondary" type="button" onClick={()=>setPatternModalOpen(false)}>Batal</button><button className="primary" type="button" onClick={addPatternDraft}>Tambahkan Pola</button></div></section></div>}{reviewResult&&<div className="otomax-modal-backdrop otomax-preview-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setReviewResult(null);}}><section className="otomax-modal otomax-preview-modal" role="dialog" aria-modal="true" aria-labelledby="otomax-preview-title"><div className="otomax-modal-head"><div><h3 id="otomax-preview-title">Preview / Review Respon</h3><p className="muted tiny">{reviewResult.testedLabel||'Pola Respon'} · Hasil pemeriksaan regex dan JSON</p></div><button className="icon-btn" type="button" onClick={()=>setReviewResult(null)} aria-label="Tutup preview">×</button></div><div className={reviewResult.valid?(reviewResult.matched?'alert success':'alert error'):'alert error'}><b>{reviewResult.valid?(reviewResult.matched?'Regex valid — contoh cocok':'Regex valid — contoh tidak cocok'):'Regex tidak valid'}</b>{reviewResult.error&&<p>{reviewResult.error}</p>}{reviewResult.valid&&<><p>Named capture: <b>{reviewResult.groups.join(', ')||'Tidak ada'}</b></p>{!reviewResult.hasSample&&<p className="muted tiny">Template JSON dibuat dari nama capture. Isi Kolom Putih dengan respons asli untuk melihat nilai hasil parsing.</p>}<h4>Template JSON</h4><pre>{JSON.stringify(reviewResult.template,null,2)}</pre>{reviewResult.hasSample&&<><p>{reviewResult.matched?'Contoh respons berhasil diparsing.':'Contoh respons tidak cocok dengan regex.'}</p>{reviewResult.matched&&<><h4>Hasil Review JSON</h4><pre>{JSON.stringify(reviewResult.captures,null,2)}</pre></>}</>}</>}</div><div className="actions"><button className="primary" type="button" onClick={()=>setReviewResult(null)}>Kembali ke Pola</button></div></section></div>}
    </div>}
    {view === 'connection' && <div className="panel"><h3>Catatan keamanan koneksi</h3><p className="muted tiny">Otomax yang diberikan menggunakan HTTP, bukan HTTPS. Walaupun akses dari Worker ke relay dapat memakai HTTPS, komunikasi relay menuju Otomax tetap tidak terenkripsi. Jika provider menolak akses, minta whitelist IPv4 publik OUTBOUND hosting yang statis. IP ini harus dikonfirmasi oleh penyedia hosting; jangan gunakan IP server masuk, IP lokal, atau IP Cloudflare. Log Cek Saldo menampilkan tahap dan detail koneksi tanpa membuka kredensial.</p></div>}
  </div>;
}


type OtomaxPanelProps = { view?: 'connection' | 'products' | 'patterns' | 'test' | 'balance' };
type OtomaxPanelBoundaryState = { hasError: boolean; error: string };

class OtomaxPanelBoundary extends Component<OtomaxPanelProps, OtomaxPanelBoundaryState> {
  state: OtomaxPanelBoundaryState = { hasError: false, error: '' };

  static getDerivedStateFromError(error: Error): OtomaxPanelBoundaryState {
    return { hasError: true, error: error?.message || 'Kesalahan tidak diketahui.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[NcPulsa] OtomaX panel render error:', error, info.componentStack);
  }

  componentDidUpdate(previousProps: OtomaxPanelProps) {
    if (previousProps.view !== this.props.view && this.state.hasError) {
      this.setState({ hasError: false, error: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return <div className="panel otomax-render-error" role="alert">
        <h3>Halaman OtomaX mengalami kesalahan tampilan</h3>
        <p className="muted">Bagian OtomaX gagal dirender, tetapi halaman Admin Panel lainnya tetap dapat digunakan.</p>
        <p className="alert error">Detail: {this.state.error}</p>
        <button className="primary" type="button" onClick={() => this.setState({ hasError: false, error: '' })}>Coba Muat Ulang Halaman OtomaX</button>
      </div>;
    }
    return <OtomaxPanelContent view={this.props.view} />;
  }
}

export default function OtomaxPanel(props: OtomaxPanelProps) {
  return <OtomaxPanelBoundary view={props.view} />;
}
