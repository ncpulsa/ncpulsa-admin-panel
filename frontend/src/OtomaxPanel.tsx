import { useEffect, useState } from 'react';

const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';
type Pattern = { id: string; label: string; pattern: string; status: string; enabled: boolean; priority: number };
type Settings = { enabled: boolean; apiCenter: string; memberIdConfigured: boolean; authMode: 'sign'|'pin_password'; signConfigured: boolean; pinConfigured: boolean; passwordConfigured: boolean; pollIntervalSeconds: number; responsePatterns: Pattern[] };
async function call(path: string, init: RequestInit = {}) {
  const response = await fetch(API + path, { ...init, credentials: 'include', headers: { 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Permintaan gagal.');
  return data;
}
export default function OtomaxPanel() {
  const [settings, setSettings] = useState<Settings|null>(null);
  const [form, setForm] = useState({ apiCenter: 'http://apirakan.com:9000/', memberId: '', authMode: 'sign' as 'sign'|'pin_password', sign: '', pin: '', password: '', enabled: false, pollIntervalSeconds: 60 });
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [sample, setSample] = useState('SUKSES');
  const [testResult, setTestResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function load() {
    setBusy(true); setError('');
    try { const data = await call('/api/provider/otomax/settings'); setSettings(data); setPatterns(data.responsePatterns || []); setForm(v => ({ ...v, apiCenter: data.apiCenter, authMode: data.authMode, enabled: data.enabled, pollIntervalSeconds: data.pollIntervalSeconds })); }
    catch (e:any) { setError(e.message || 'Gagal memuat pengaturan Otomax.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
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
  async function testPattern() {
    setTestResult(null); setError('');
    try { setTestResult(await call('/api/provider/otomax/patterns/test', { method: 'POST', body: JSON.stringify({ sample, responsePatterns: patterns }) })); }
    catch (e:any) { setError(e.message || 'Gagal menguji pola respons.'); }
  }
  if (!settings && busy) return <div className="panel"><p className="muted">Memuat pengaturan Otomax…</p></div>;
  return <div className="page-stack">
    <div className="panel">
      <div className="panel-head"><div><h3>Koneksi Otomax</h3><p className="muted tiny">Terpisah dari Digiflazz. Produk Digiflazz dan alur transaksi lama tidak diubah.</p></div><span className={settings?.enabled ? 'pill success' : 'pill warn'}>{settings?.enabled ? 'Aktif' : 'Nonaktif'}</span></div>
      {error && <div className="alert error">{error}</div>}{message && <div className="alert success">{message}</div>}
      <div className="form-grid">
        <label>IP Center<input value={form.apiCenter} onChange={e=>setForm({...form,apiCenter:e.target.value})} placeholder="http://apirakan.com:9000/"/></label>
        <label>Member ID<input value={form.memberId} onChange={e=>setForm({...form,memberId:e.target.value})} placeholder={settings?.memberIdConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':''}/></label>
        <label>Metode autentikasi<select value={form.authMode} onChange={e=>setForm({...form,authMode:e.target.value as any})}><option value="sign">SIGN</option><option value="pin_password">PIN + Password (SW Pulsa)</option></select></label>
        {form.authMode==='sign' ? <label>SIGN<input type="password" autoComplete="new-password" value={form.sign} onChange={e=>setForm({...form,sign:e.target.value})} placeholder={settings?.signConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'Masukkan SIGN Otomax'}/></label> : <><label>PIN<input type="password" autoComplete="new-password" value={form.pin} onChange={e=>setForm({...form,pin:e.target.value})} placeholder={settings?.pinConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'PIN SW Pulsa'}/></label><label>Password<input type="password" autoComplete="new-password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder={settings?.passwordConfigured?'Sudah tersimpan — isi hanya jika ingin mengganti':'Password SW Pulsa'}/></label></>}
        <label>Interval cek status (detik)<input type="number" min="30" max="300" value={form.pollIntervalSeconds} onChange={e=>setForm({...form,pollIntervalSeconds:Number(e.target.value)})}/></label>
      </div>
      <label className="check-row"><input type="checkbox" checked={form.enabled} onChange={e=>setForm({...form,enabled:e.target.checked})}/> Aktifkan koneksi Otomax</label>
      <p className="muted tiny">Kredensial dienkripsi di server. Jangan kirim PIN, password, atau SIGN melalui chat. Interval awal minimal 30 detik untuk menghindari permintaan status terlalu sering.</p>
      <div className="actions"><button className="primary" disabled={busy} onClick={()=>void save()}>{busy?'Menyimpan…':'Simpan Pengaturan Otomax'}</button><button className="secondary" disabled={busy} onClick={()=>void load()}>Muat Ulang</button></div>
    </div>
    <div className="panel">
      <div className="panel-head"><div><h3>Pola Respons Otomax</h3><p className="muted tiny">Uji contoh teks secara lokal di API. Respons yang tidak cocok harus tetap dianggap belum diketahui.</p></div></div>
      <div className="table-wrap"><table><thead><tr><th>Nama pola</th><th>Regex</th><th>Status</th><th>Prioritas</th><th>Aktif</th><th></th></tr></thead><tbody>{patterns.map((p,index)=><tr key={p.id}><td><input aria-label="Nama pola" value={p.label} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,label:e.target.value}:x))}/></td><td><input aria-label="Regex pola" value={p.pattern} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,pattern:e.target.value}:x))}/></td><td><select value={p.status} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,status:e.target.value}:x))}><option value="success">Sukses</option><option value="pending">Proses</option><option value="failed">Gagal</option><option value="customer_error">Kesalahan tujuan</option><option value="unknown">Belum diketahui</option></select></td><td><input type="number" min="0" max="10000" value={p.priority} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,priority:Number(e.target.value)}:x))}/></td><td><input type="checkbox" checked={p.enabled} onChange={e=>setPatterns(rows=>rows.map((x,i)=>i===index?{...x,enabled:e.target.checked}:x))}/></td><td><button className="secondary" type="button" onClick={()=>setPatterns(rows=>rows.filter((_,i)=>i!==index))}>Hapus</button></td></tr>)}</tbody></table></div>
      <div className="actions"><button className="secondary" type="button" onClick={()=>setPatterns(rows=>[...rows,{id:'custom_'+Date.now(),label:'Pola baru',pattern:'KATA KUNCI',status:'pending',enabled:true,priority:Math.max(0,...rows.map(x=>x.priority))+10}])}>Tambah Pola</button><button className="primary" type="button" disabled={busy} onClick={()=>void save()}>Simpan Koneksi & Pola Respons</button></div>
      <label>Contoh respons<textarea rows={3} value={sample} onChange={e=>setSample(e.target.value)} placeholder="Tempel respons Otomax untuk menguji pola"/></label>
      <div className="actions"><button className="secondary" onClick={()=>void testPattern()}>Uji Pola Respons</button></div>
      {testResult && <p className={testResult.matched?'success':'muted'}>{testResult.matched ? 'Cocok: '+testResult.label+' → '+testResult.status : 'Tidak ada pola cocok. Status: belum diketahui.'}</p>}
      <p className="muted tiny">Pola bawaan tersedia untuk SUKSES, SUDAH PERNAH SUKSES, PROSES, MASIH DALAM PROSES, GAGAL, TUJUAN SALAH, dan SUDAH PERNAH MENUNGGU JAWABAN. Atur prioritas agar pola yang lebih spesifik diperiksa lebih dahulu.</p>
    </div>
    <div className="panel"><h3>Catatan keamanan koneksi</h3><p className="muted tiny">Otomax yang diberikan menggunakan HTTP, bukan HTTPS. Walaupun akses dari Worker ke relay dapat memakai HTTPS, komunikasi relay menuju Otomax tetap tidak terenkripsi. IP whitelist harus memakai IPv4 outbound hosting yang statis dan sudah dikonfirmasi provider hosting.</p></div>
  </div>;
}
