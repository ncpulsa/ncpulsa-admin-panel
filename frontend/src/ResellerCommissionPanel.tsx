import { useEffect, useState } from 'react';
import { Activity, RefreshCw, Save, Users, Wallet } from 'lucide-react';

type Props = { request: (path: string, options?: RequestInit) => Promise<any> };
type Row = Record<string, any>;
const rupiah = (value: any) => 'Rp ' + Number(value || 0).toLocaleString('id-ID');

export default function ResellerCommissionPanel({ request }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  async function refresh() {
    setLoading(true); setError('');
    try { setData(await request('/api/commissions?limit=200')); }
    catch (e: any) { setError(e.message || 'Gagal memuat data reseller dan komisi.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);

  async function saveRate(level: Row, rate: string) {
    const value = Number(rate);
    if (!Number.isFinite(value) || value < 0 || value > 100) { setError('Komisi harus antara 0 sampai 100%.'); return; }
    setSaving(level.id); setError(''); setMessage('');
    try {
      await request('/api/commissions/levels/' + encodeURIComponent(level.id), {
        method: 'PATCH', body: JSON.stringify({ commission_rate: value })
      });
      setMessage('Aturan komisi ' + level.name + ' berhasil disimpan.');
      await refresh();
    } catch (e: any) { setError(e.message || 'Gagal menyimpan aturan komisi.'); }
    finally { setSaving(null); }
  }

  async function createDefaults() {
    setSaving('defaults'); setError(''); setMessage('');
    try {
      const existing = new Set((data?.levels || []).map((x: Row) => x.name));
      for (const name of ['reseller', 'agen']) {
        if (!existing.has(name)) await request('/api/commissions/levels', {
          method: 'POST', body: JSON.stringify({ name, rank: name === 'reseller' ? 1 : 2, commission_rate: 0 })
        });
      }
      setMessage('Aturan level standar dibuat dengan komisi 0%. Silakan atur persentase sesuai kebijakan bisnis.');
      await refresh();
    } catch (e: any) { setError(e.message || 'Gagal membuat aturan level.'); }
    finally { setSaving(null); }
  }

  async function decideWithdrawal(row: Row, decision: 'approved' | 'rejected' | 'paid') {
    const label = decision === 'approved' ? 'setujui' : decision === 'rejected' ? 'tolak' : 'tandai sudah dibayar';
    const note = window.prompt('Catatan admin (opsional) untuk ' + label + ' penarikan ' + rupiah(row.amount) + ':');
    if (note === null) return;
    setSaving(row.id); setError(''); setMessage('');
    try {
      await request('/api/commissions/withdrawals/' + encodeURIComponent(row.id) + '/decision', {
        method: 'POST', body: JSON.stringify({ decision, note })
      });
      setMessage('Penarikan berhasil diperbarui: ' + (decision === 'paid' ? 'dibayar' : decision === 'approved' ? 'disetujui' : 'ditolak') + '.');
      await refresh();
    } catch (e: any) { setError(e.message || 'Gagal memproses penarikan.'); }
    finally { setSaving(null); }
  }

  const filter = (rows: Row[]) => (rows || []).filter(row => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  const summary = data?.summary || {};
  return <div>
    <div className="stat-grid">
      <div className="stat"><div className="stat-top"><span>Total komisi tercatat</span><Activity size={17}/></div><strong>{summary.commission_count ?? 0}</strong><small>Semua status</small></div>
      <div className="stat"><div className="stat-top"><span>Komisi disetujui</span><Wallet size={17}/></div><strong>{rupiah(summary.approved_amount)}</strong><small>Belum dikurangi penarikan</small></div>
      <div className="stat"><div className="stat-top"><span>Komisi menunggu</span><Activity size={17}/></div><strong>{rupiah(summary.pending_amount)}</strong><small>Status pending</small></div>
      <div className="stat"><div className="stat-top"><span>Reseller & agen</span><Users size={17}/></div><strong>{summary.reseller_count ?? 0}</strong><small>Member level reseller/agen</small></div>
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><div><h3>Aturan komisi per level</h3><p className="muted tiny">Persentase dihitung dari profit transaksi downline yang berhasil. Perubahan berlaku untuk transaksi yang diselesaikan setelah aturan diperbarui.</p></div><button className="mini-action" onClick={refresh} disabled={loading}><RefreshCw size={14}/> Muat ulang</button></div>
      {data?.levels?.length ? <div className="table-wrap"><table><thead><tr><th>Level</th><th>Rank</th><th>Komisi (%)</th><th>Aksi</th></tr></thead><tbody>{data.levels.map((level: Row) => <LevelRow key={level.id} level={level} saving={saving === level.id} onSave={rate => saveRate(level, rate)}/>)}</tbody></table></div> : <div className="empty"><p>Belum ada aturan komisi reseller.</p><button className="primary" disabled={saving === 'defaults'} onClick={createDefaults}>{saving === 'defaults' ? 'Membuat…' : 'Buat aturan reseller & agen (0%)'}</button></div>}
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><div><h3>Jaringan reseller</h3><p className="muted tiny">Ringkasan member yang memiliki level reseller atau agen.</p></div><span className="pill">{data?.resellers?.length || 0} member</span></div>
      <input style={{ maxWidth: 360, marginBottom: 12 }} placeholder="Cari reseller, username, atau nomor HP…" value={search} onChange={e => setSearch(e.target.value)}/>
      {loading ? <div className="center">Memuat data…</div> : <Rows rows={filter(data?.resellers || [])} columns={[['username','Username'],['name','Nama'],['phone','Nomor HP'],['level','Level'],['downline_count','Downline'],['commission_total','Komisi disetujui']]} moneyColumns={['commission_total']}/>}
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><div><h3>Riwayat komisi</h3><p className="muted tiny">Komisi yang tercatat dari transaksi sukses.</p></div><span className="pill">{data?.items?.length || 0} data</span></div>
      <Rows rows={filter(data?.items || [])} columns={[['created_at','Tanggal'],['username','Reseller'],['user_level','Level'],['provider_ref','Ref transaksi'],['product_name','Produk'],['amount','Nominal'],['status','Status']]} moneyColumns={['amount']}/>
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><div><h3>Penarikan komisi</h3><p className="muted tiny">Setujui, tolak, atau tandai penarikan yang sudah dibayarkan.</p></div><span className="pill">{data?.withdrawals?.filter((x: Row) => x.status === 'pending').length || 0} menunggu</span></div>
      <Rows rows={filter(data?.withdrawals || [])} columns={[['created_at','Tanggal'],['username','Reseller'],['phone','Nomor HP'],['amount','Nominal'],['status','Status'],['admin_note','Catatan']]} moneyColumns={['amount']} actions={(row: Row) => <div className="heading-actions" style={{ gap: 6, flexWrap: 'wrap' }}>
        {row.status === 'pending' && <><button className="mini-action approve" disabled={!!saving} onClick={() => decideWithdrawal(row,'approved')}>Setujui</button><button className="mini-action reject" disabled={!!saving} onClick={() => decideWithdrawal(row,'rejected')}>Tolak</button></>}
        {row.status === 'approved' && <button className="mini-action approve" disabled={!!saving} onClick={() => decideWithdrawal(row,'paid')}>Tandai dibayar</button>}
      </div>}/>
    </div>
    {error && <div className="alert error" style={{ marginTop: 14 }}>{error}</div>}
    {message && <div className="alert success" style={{ marginTop: 14 }}>{message}</div>}
  </div>;
}

function LevelRow({ level, saving, onSave }: { level: Row; saving: boolean; onSave: (rate: string) => void }) {
  const [rate, setRate] = useState(String(level.commission_rate ?? 0));
  useEffect(() => setRate(String(level.commission_rate ?? 0)), [level.commission_rate]);
  return <tr><td><b>{level.name}</b></td><td>{level.rank}</td><td><input aria-label={'Komisi ' + level.name} type="number" min="0" max="100" step="0.01" value={rate} onChange={e => setRate(e.target.value)} style={{ maxWidth: 110 }}/></td><td><button className="mini-action" disabled={saving} onClick={() => onSave(rate)}><Save size={14}/> Simpan</button></td></tr>;
}

function Rows({ rows, columns, moneyColumns = [], actions }: { rows: Row[]; columns: [string,string][]; moneyColumns?: string[]; actions?: (row: Row) => React.ReactNode }) {
  if (!rows.length) return <div className="empty">Belum ada data.</div>;
  return <div className="table-wrap"><table><thead><tr>{columns.map(([key,label]) => <th key={key}>{label}</th>)}{actions && <th>Aksi</th>}</tr></thead><tbody>{rows.map((row: Row) => <tr key={row.id}>{columns.map(([key]) => <td key={key}>{moneyColumns.includes(key) ? rupiah(row[key]) : String(row[key] ?? '—')}</td>)}{actions && <td>{actions(row)}</td>}</tr>)}</tbody></table></div>;
}
