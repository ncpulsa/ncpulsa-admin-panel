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
  const [amounts, setAmounts] = useState({ user: '0', agen: '0', reseller: '0' });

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
      await refresh();
    } catch (e: any) { setError(e.message || 'Gagal menyimpan nominal komisi.'); }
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
      <div className="stat"><div className="stat-top"><span>Penerima komisi</span><Users size={17}/></div><strong>{summary.reseller_count ?? 0}</strong><small>Member dengan downline referral</small></div>
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head">
        <div>
          <h3>Nominal komisi per transaksi sukses</h3>
          <p className="muted tiny">Atur nominal tetap untuk setiap level. Komisi hanya diberikan jika transaksi downline sukses dengan pembelian minimal Rp5.000. Penukaran ke saldo utama dapat dilakukan berulang mulai Rp500.</p>
        </div>
        <button className="mini-action" onClick={refresh} disabled={loading}><RefreshCw size={14}/> Muat ulang</button>
      </div>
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
      <div className="heading-actions" style={{ marginTop: 12 }}>
        <button className="primary" disabled={saving === 'settings'} onClick={saveAmounts}><Save size={14}/> {saving === 'settings' ? 'Menyimpan…' : 'Simpan nominal komisi'}</button>
      </div>
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><div><h3>Jaringan referral</h3><p className="muted tiny">Member User, Agen, atau Reseller yang memiliki downline referral.</p></div><span className="pill">{data?.resellers?.length || 0} member</span></div>
      <input style={{ maxWidth: 360, marginBottom: 12 }} placeholder="Cari reseller, username, atau nomor HP…" value={search} onChange={e => setSearch(e.target.value)}/>
      {loading ? <div className="center">Memuat data…</div> : <Rows rows={filter(data?.resellers || [])} columns={[['username','Username'],['name','Nama'],['phone','Nomor HP'],['level','Level'],['downline_count','Downline'],['commission_total','Komisi disetujui']]} moneyColumns={['commission_total']}/>}
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><div><h3>Riwayat komisi</h3><p className="muted tiny">Komisi yang tercatat dari transaksi sukses.</p></div><span className="pill">{data?.items?.length || 0} data</span></div>
      <Rows rows={filter(data?.items || [])} columns={[['created_at','Tanggal'],['username','Penerima'],['user_level','Level'],['provider_ref','Ref transaksi'],['product_name','Produk'],['amount','Nominal'],['status','Status']]} moneyColumns={['amount']}/>
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><div><h3>Riwayat penukaran komisi</h3><p className="muted tiny">Penukaran baru langsung masuk ke wallet member. Pengajuan lama tetap dapat diproses admin seperti biasa.</p></div><span className="pill">{data?.withdrawals?.filter((x: Row) => x.status === 'pending').length || 0} menunggu</span></div>
      <Rows rows={filter(data?.withdrawals || [])} columns={[['created_at','Tanggal'],['username','Member'],['phone','Nomor HP'],['amount','Nominal'],['status','Status'],['admin_note','Catatan']]} moneyColumns={['amount']} actions={(row: Row) => <div className="heading-actions" style={{ gap: 6, flexWrap: 'wrap' }}>
        {row.status === 'pending' && <><button className="mini-action approve" disabled={!!saving} onClick={() => decideWithdrawal(row,'approved')}>Setujui</button><button className="mini-action reject" disabled={!!saving} onClick={() => decideWithdrawal(row,'rejected')}>Tolak</button></>}
        {row.status === 'approved' && <button className="mini-action approve" disabled={!!saving} onClick={() => decideWithdrawal(row,'paid')}>Tandai dibayar</button>}
      </div>}/>
    </div>
    {error && <div className="alert error" style={{ marginTop: 14 }}>{error}</div>}
    {message && <div className="alert success" style={{ marginTop: 14 }}>{message}</div>}
  </div>;
}

function Rows({ rows, columns, moneyColumns = [], actions }: { rows: Row[]; columns: [string,string][]; moneyColumns?: string[]; actions?: (row: Row) => React.ReactNode }) {
  if (!rows.length) return <div className="empty">Belum ada data.</div>;
  return <div className="table-wrap"><table><thead><tr>{columns.map(([key,label]) => <th key={key}>{label}</th>)}{actions && <th>Aksi</th>}</tr></thead><tbody>{rows.map((row: Row) => <tr key={row.id}>{columns.map(([key]) => <td key={key}>{moneyColumns.includes(key) ? rupiah(row[key]) : String(row[key] ?? '—')}</td>)}{actions && <td>{actions(row)}</td>}</tr>)}</tbody></table></div>;
}
