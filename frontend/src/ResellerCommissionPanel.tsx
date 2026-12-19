import { useEffect, useState } from 'react';
import { Activity, Pencil, RefreshCw, Save, Users, Wallet } from 'lucide-react';

type Props = { request: (path: string, options?: RequestInit) => Promise<any>; view?: 'resellers' | 'history' | 'exchange' };
type Row = Record<string, any>;
const rupiah = (value: any) => 'Rp ' + Number(value || 0).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',timeZone:'Asia/Jakarta'});

export default function ResellerCommissionPanel({ request, view = 'resellers' }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [amounts, setAmounts] = useState({ user: '0', agen: '0', reseller: '0' });
  const [settingsOpen, setSettingsOpen] = useState(false);

  async function refresh() {
    setLoading(true); setError('');
    try {
      const next = await request('/api/commissions?limit=200');
      setData(next);
      setAmounts({
        user: String(next?.commission_settings?.user ?? 0),
        agen: String(next?.commission_settings?.agen ?? 0),
        reseller: String(next?.commission_settings?.reseller ?? 0)
      });
    } catch (e: any) { setError(e.message || 'Gagal memuat data reseller dan komisi.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);

  async function saveAmounts() {
    const values = {
      user: Number(amounts.user),
      agen: Number(amounts.agen),
      reseller: Number(amounts.reseller)
    };
    if (Object.values(values).some(value => !Number.isSafeInteger(value) || value < 0 || value > 1000000000)) {
      setError('Nominal komisi harus berupa bilangan bulat non-negatif.');
      return;
    }
    setSaving('settings'); setError(''); setMessage('');
    try {
      await request('/api/commissions/settings', {
        method: 'PUT', body: JSON.stringify(values)
      });
      setMessage('Nominal komisi tetap berhasil disimpan.');
      setSettingsOpen(false);
      await refresh();
    } catch (e: any) { setError(e.message || 'Gagal menyimpan nominal komisi.'); }
    finally { setSaving(null); }
  }

  const filter = (rows: Row[]) => (rows || []).filter(row => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  const summary = data?.summary || {};
  return <div>
    {view === 'resellers' && <>
    <div className="stat-grid">
      <div className="stat"><div className="stat-top"><span>Total komisi tercatat</span><Activity size={17}/></div><strong>{summary.commission_count ?? 0}</strong><small>Semua status</small></div>
      <div className="stat"><div className="stat-top"><span>Komisi disetujui</span><Wallet size={17}/></div><strong>{rupiah(summary.approved_amount)}</strong><small>Belum dikurangi penarikan</small></div>
      <div className="stat"><div className="stat-top"><span>Komisi menunggu</span><Activity size={17}/></div><strong>{rupiah(summary.pending_amount)}</strong><small>Status pending</small></div>
      <div className="stat"><div className="stat-top"><span>Penerima komisi</span><Users size={17}/></div><strong>{summary.reseller_count ?? 0}</strong><small>Member dengan downline referral</small></div>
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head">
        <div>
          <h3>Nominal komisi per transaksi sukses</h3>
          <p className="muted tiny">Atur nominal tetap untuk setiap level. Komisi hanya diberikan jika transaksi downline sukses dengan pembelian minimal Rp5.000. Penukaran ke saldo utama dapat dilakukan berulang mulai Rp500.</p>
        </div>
        <button className="refresh-icon-button" type="button" onClick={refresh} disabled={loading} title="Muat ulang data reseller dan komisi" aria-label="Muat ulang data reseller dan komisi"><RefreshCw size={17} className={loading ? 'refresh-icon-spinning' : ''}/></button>
      </div>
      <div className="heading-actions" style={{justifyContent:"flex-end"}}><button className="icon-action" type="button" onClick={()=>setSettingsOpen(true)} title="Atur nominal komisi" aria-label="Atur nominal komisi"><Pencil size={16}/></button></div>
      {settingsOpen&&<div className="confirm-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&saving!=="settings")setSettingsOpen(false);}}><section className="panel" role="dialog" aria-modal="true" aria-label="Ubah nominal komisi" style={{width:"min(560px,calc(100vw - 28px))",maxHeight:"88dvh",overflowY:"auto",margin:0,background:"#fff"}}><div className="panel-head"><h3>Ubah nominal komisi</h3><button className="mini-action" disabled={saving==="settings"} onClick={()=>setSettingsOpen(false)}>Tutup</button></div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Level penerima komisi</th><th>Nominal per transaksi sukses</th></tr></thead>
          <tbody>
            {(['user', 'agen', 'reseller'] as const).map(level => (
              <tr key={level}>
                <td><b>{level === 'user' ? 'User' : level === 'agen' ? 'Agen' : 'Reseller'}</b></td>
                <td><div style={{ display: 'flex', alignItems: 'center', gap: 8, maxWidth: 260 }}><span>Rp</span><input aria-label={'Nominal komisi ' + level} type="number" min="0" step="1" value={amounts[level]} onChange={e => setAmounts(current => ({ ...current, [level]: e.target.value }))}/></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="heading-actions" style={{ marginTop: 12,justifyContent:"flex-end" }}>
        <button className="mini-action" onClick={()=>setSettingsOpen(false)} disabled={saving==="settings"}>Batal</button><button className="primary" disabled={saving === "settings"} onClick={saveAmounts}><Save size={14}/> {saving === "settings" ? "Menyimpan…" : "Simpan nominal komisi"}</button>
      </div></section></div>}
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><div><h3>Jaringan referral</h3><p className="muted tiny">Member User, Agen, atau Reseller yang memiliki downline referral.</p></div><span className="pill">{data?.resellers?.length || 0} member</span></div>
      <input style={{ maxWidth: 360, marginBottom: 12 }} placeholder="Cari reseller, username, atau nomor HP…" value={search} onChange={e => setSearch(e.target.value)}/>
      {loading ? <div className="center" role="status" aria-label="Memuat data komisi"><span className="loading-spinner" /></div> : <Rows resetKey={search} rows={filter(data?.resellers || [])} columns={[['username','Username'],['name','Nama'],['phone','Nomor HP'],['level','Level'],['downline_count','Downline'],['commission_total','Komisi disetujui']]} moneyColumns={['commission_total']}/>}
    </div>
    </>}
    {view === 'history' && <div className="panel" style={{ marginTop: 0 }}>
      <div className="panel-head"><div><h3>Riwayat komisi</h3><p className="muted tiny">Komisi yang tercatat dari transaksi sukses.</p></div><span className="pill">{data?.items?.length || 0} data</span></div>
      <input style={{ maxWidth: 360, marginBottom: 12 }} placeholder="Cari penerima, produk, atau referensi transaksi…" value={search} onChange={e => setSearch(e.target.value)}/>
      {loading ? <div className="center" role="status" aria-label="Memuat data komisi"><span className="loading-spinner" /></div> : <Rows resetKey={search} rows={filter(data?.items || [])} columns={ [['created_at','Tanggal'],['username','Penerima'],['user_level','Level'],['provider_ref','Ref transaksi'],['product_name','Produk'],['amount','Nominal'],['status','Status']] } moneyColumns={['amount']}/>}
    </div>}
    {view === 'exchange' && <div className="panel" style={{ marginTop: 0 }}> 
      <div className="panel-head"><div><h3>Riwayat penukaran ke saldo utama</h3><p className="muted tiny">Penukaran yang berhasil langsung dikreditkan ke wallet member. Tidak memerlukan persetujuan admin.</p></div><span className="pill">{data?.exchanges?.length || 0} penukaran</span></div>
      <input style={{ maxWidth: 360, marginBottom: 12 }} placeholder="Cari member atau nomor HP…" value={search} onChange={e => setSearch(e.target.value)}/>
      {loading ? <div className="center" role="status" aria-label="Memuat data komisi"><span className="loading-spinner" /></div> : <Rows resetKey={search} rows={filter(data?.exchanges || [])} columns={ [['created_at','Tanggal'],['username','Member'],['phone','Nomor HP'],['amount','Nominal'],['status','Status']] } moneyColumns={['amount']}/>}
    </div>}
    {error && <div className="alert error" style={{ marginTop: 14 }}>{error}</div>}
    {message && <div className="alert success" style={{ marginTop: 14 }}>{message}</div>}
  </div>;
}

function Rows({ rows, columns, moneyColumns = [], actions, resetKey }: { rows: Row[]; columns: [string,string][]; moneyColumns?: string[]; actions?: (row: Row) => React.ReactNode; resetKey: string }) {
  const [page,setPage] = useState(1); const pageSize=10; const totalPages=Math.max(1,Math.ceil(rows.length/pageSize));
  useEffect(()=>setPage(1),[resetKey]);
  useEffect(()=>{const maxPage=Math.max(1,Math.ceil(rows.length/pageSize));setPage(current=>Math.min(current,maxPage));},[rows.length]);
  if (!rows.length) return <div className="empty">Belum ada data.</div>;
  const visible=rows.slice((page-1)*pageSize,page*pageSize);
  return <><div className="table-wrap"><table><thead><tr>{columns.map(([key,label]) => <th key={key}>{label}</th>)}{actions && <th>Aksi</th>}</tr></thead><tbody>{visible.map((row: Row) => <tr key={row.id}>{columns.map(([key]) => <td key={key}>{moneyColumns.includes(key) ? rupiah(row[key]) : String(row[key] ?? '—')}</td>)}{actions && <td>{actions(row)}</td>}</tr>)}</tbody></table></div><div className="heading-actions" style={{justifyContent:'space-between',marginTop:12,flexWrap:'wrap'}}><span className="muted tiny">Menampilkan {(page-1)*pageSize+1}–{Math.min(page*pageSize,rows.length)} dari {rows.length} data</span><div className="heading-actions" style={{gap:8}}><button className="mini-action" disabled={page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))}>Sebelumnya</button><span className="pill">Halaman {page} / {totalPages}</span><button className="mini-action" disabled={page>=totalPages} onClick={()=>setPage(p=>Math.min(totalPages,p+1))}>Berikutnya</button></div></div></>;
}
