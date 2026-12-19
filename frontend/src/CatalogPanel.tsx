import { useEffect, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';

const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';
async function request(path: string, body?: any) {
  const response = await fetch(API + path, {
    method: body === undefined ? 'GET' : 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const data = await response.json().catch(() => ({ error: 'Respons server tidak valid' }));
  if (!response.ok) throw new Error(data.error || 'Permintaan gagal');
  return data;
}

type PendingConfirm = { title: string; message: string; confirmLabel: string; onConfirm: () => void };

export default function CatalogPanel() {
  const [username, setUsername] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [configured, setConfigured] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [summary, setSummary] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [logPage, setLogPage] = useState(1);
  const logPageSize = 10;
  const logTotalPages = Math.max(1, Math.ceil(logs.length / logPageSize));
  const visibleLogs = logs.slice((logPage - 1) * logPageSize, logPage * logPageSize);
  async function refresh() {
    const [credentials, history] = await Promise.all([
      request('/api/provider/catalog/credentials'),
      request('/api/provider/catalog/logs')
    ]);
    setUsername(credentials.username || '');
    setConfigured(!!credentials.configured);
    setLogs(history.items || []); setLogPage(1);
  }
  useEffect(() => { refresh().catch(e => setMessage(e.message)).finally(() => setLoaded(true)); }, []);
  async function save() {
    setSaving(true); setMessage('');
    try {
      const result = await request('/api/provider/catalog/credentials', { username, apiKey });
      setConfigured(!!result.configured); setApiKey('');
      setMessage('Kredensial API katalog Production tersimpan terenkripsi.');
    } catch (e: any) { setMessage(e.message); }
    finally { setSaving(false); }
  }
  function sync() {
    setPendingConfirm({
      title: 'Sinkronkan katalog Production',
      message: 'Ambil daftar harga Production prabayar dan pascabayar sekarang? Tindakan ini hanya membaca katalog, tidak melakukan pembelian atau memotong saldo.',
      confirmLabel: 'Sinkronkan katalog',
      onConfirm: () => { void applySync(); }
    });
  }
  async function applySync() {
    setSyncing(true); setMessage('Mengambil katalog Production…'); setSummary(null);
    try {
      const result = await request('/api/provider/catalog/sync', {});
      setSummary(result.summary);
      setMessage('Sinkronisasi katalog Production berhasil.');
      await refresh();
    } catch (e: any) { setMessage(e.message); await refresh().catch(() => {}); }
    finally { setSyncing(false); }
  }
  return <section className="panel" style={{ marginTop: 24 }}>
    <h3>API Katalog Produk · Production</h3>
    <p className="muted">API ini hanya mengambil daftar harga produk dari Digiflazz Buyer. Semua request Buyer API Production NcPulsa diteruskan melalui PHP relay dengan IP hosting yang di-whitelist. Tidak ada mode Development pada fitur ini.</p>
    <div className="form-grid">
      <label>Username API Buyer<input value={username} onChange={e => setUsername(e.target.value)} autoComplete="off" /></label>
      <label>API Key Production<input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder={configured ? 'Tersimpan · isi hanya jika ingin mengganti' : 'Masukkan API Key Production'} autoComplete="new-password" /></label>
    </div>
    <div className="secret-help">
      <b>Status API katalog</b>
      <p className="muted tiny">Mode: Production · {configured ? 'Kredensial sudah tersimpan' : 'Belum dikonfigurasi'}</p>
      <p className="muted tiny">Endpoint: https://api.digiflazz.com/v1/price-list</p>
      <p className="muted tiny">API Key dienkripsi di backend dan tidak pernah ditampilkan kembali. Kredensial ini juga dipakai untuk seluruh transaksi API Production NcPulsa.</p>
    </div>
    <div className="heading-actions">
      <button className="primary" disabled={!loaded || saving || !username.trim() || (!configured && !apiKey.trim())} onClick={save}>{saving ? 'Menyimpan…' : 'Simpan API Katalog'}</button>
      <button className="primary" disabled={!loaded || !configured || saving || syncing} onClick={sync}>{syncing ? 'Mengimpor katalog…' : 'Impor / Sinkronkan Produk'}</button>
    </div>
    {message && <p className="muted tiny">{message}</p>}
    {summary && <div className="secret-help">
      <b>Hasil sinkronisasi</b>
      <div className="form-grid">
        <p>Total produk: <b>{summary.total}</b></p><p>Prabayar: <b>{summary.prepaid}</b></p>
        <p>Pascabayar: <b>{summary.postpaid}</b></p><p>Produk baru: <b>{summary.inserted}</b></p>
        <p>Diperbarui: <b>{summary.updated}</b></p><p>Nonaktif: <b>{summary.inactive}</b></p>
        <p>Dilewati: <b>{summary.skipped}</b></p>
      </div>
    </div>}
    <div className="secret-help">
      <b>Riwayat impor katalog</b>
      {logs.length ? <><div className="table-wrap"><table><thead><tr><th>Waktu</th><th>Status</th><th>Ringkasan</th></tr></thead><tbody>
        {visibleLogs.map(log => <tr key={log.id}><td>{new Date(log.created_at).toLocaleString('id-ID')}</td><td>{log.status}</td><td>{String(log.summary || '—').slice(0, 180)}</td></tr>)}
      </tbody></table></div><div className="pagination"><span className="muted tiny">Menampilkan {(logPage - 1) * logPageSize + 1}–{Math.min(logPage * logPageSize, logs.length)} dari {logs.length} riwayat</span><div className="heading-actions"><button className="mini-action" disabled={logPage <= 1} onClick={() => setLogPage(p => Math.max(1, p - 1))}>Sebelumnya</button><span className="muted tiny">Halaman {logPage} / {logTotalPages}</span><button className="mini-action" disabled={logPage >= logTotalPages} onClick={() => setLogPage(p => Math.min(logTotalPages, p + 1))}>Berikutnya</button></div></div></> : <p className="muted tiny">Belum ada riwayat sinkronisasi.</p>}
      <p className="muted tiny">Batas API daftar harga: maksimal satu sinkronisasi katalog setiap 5 menit. Harga modal diperbarui, tetapi harga jual manual dan aturan margin NcPulsa tidak ditimpa. Produk yang dinyatakan tidak aktif oleh Buyer atau Seller dinonaktifkan di NcPulsa.</p>
    </div>
    <ConfirmDialog open={!!pendingConfirm} title={pendingConfirm?.title || ''} message={pendingConfirm?.message || ''} confirmLabel={pendingConfirm?.confirmLabel || 'Konfirmasi'} busy={syncing} onCancel={() => setPendingConfirm(null)} onConfirm={() => { const action = pendingConfirm?.onConfirm; setPendingConfirm(null); action?.(); }} />
  </section>;
}
