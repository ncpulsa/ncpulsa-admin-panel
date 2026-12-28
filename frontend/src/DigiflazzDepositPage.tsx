import { useEffect, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';
import { RefreshCw } from 'lucide-react';

const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';
async function api(path: string, body?: any) {
  const response = await fetch(API + path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const data = await response.json().catch(() => ({ error: 'Respons server tidak valid' }));
  if (!response.ok) throw new Error(data.error || 'Permintaan gagal');
  return data;
}
const rupiah = (value: any) => 'Rp ' + Number(value || 0).toLocaleString('id-ID');

export default function DigiflazzDepositPage({ canManage = false }: { canManage?: boolean }) {
  const [deposit, setDeposit] = useState({ account_type: 'individual', amount: '200000', bank: 'Flip', owner_name: '' });
  const [production, setProduction] = useState({ enabled: false, productionKeyConfigured: false });
  const [balance, setBalance] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [gateConfirm, setGateConfirm] = useState<boolean | null>(null);
  const [message, setMessage] = useState('');

  async function refresh() {
    setBusy(true); setMessage('');
    try {
      const [gate, history, liveBalance] = await Promise.all([
        api('/api/provider/digiflazz/deposit-production'),
        api('/api/provider/digiflazz/logs?limit=50'),
        api('/api/provider/digiflazz/balance').catch((error: any) => ({ balance: null, message: error.message || 'Saldo belum dapat dibaca.' }))
      ]);
      setProduction({ enabled: !!gate.enabled, productionKeyConfigured: !!gate.productionKeyConfigured });
      setLogs((history.items || []).filter((item: any) => /^nc\d{5}$/i.test(String(item.request_ref || ''))));
      setBalance(liveBalance);
      setMessage('Status, saldo, dan riwayat deposit berhasil diperbarui.');
    } catch (error: any) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);

  async function changeDepositGate(enabled: boolean) {
    setBusy(true); setMessage('');
    try {
      const result = await api('/api/provider/digiflazz/deposit-production', { enabled });
      setProduction((current) => ({ ...current, enabled: !!result.enabled }));
      setMessage(enabled ? 'Tiket deposit Buyer Digiflazz berhasil diaktifkan.' : 'Tiket deposit Buyer Digiflazz berhasil dinonaktifkan.');
    } catch (error: any) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  async function createTicket() {
    if (!production.enabled) { setMessage('Mode tiket deposit Production masih nonaktif. Aktifkan melalui pengaturan provider.'); return; }
    if (Number(deposit.amount) < 200000 || !deposit.owner_name.trim()) return;
    setBusy(true); setMessage(''); setResult(null);
    try {
      const data = await api('/api/provider/digiflazz/deposit', deposit);
      setResult(data);
      setMessage('Permintaan tiket berhasil diproses. Ikuti nominal akhir dan catatan transfer dari Digiflazz.');
      await refresh();
    } catch (error: any) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  const methods = deposit.account_type === 'individual' ? ['Flip', 'ShopeePay'] : ['BCA', 'MANDIRI', 'BRI', 'BNI'];
  return <><div className="panel">
    <div className="panel-head">
      <div><h3>Deposit Saldo Buyer Digiflazz</h3><p className="muted tiny">Halaman khusus pengisian saldo akun Buyer Digiflazz. Terpisah dari deposit saldo member NcPulsa.</p></div>
      <button className="refresh-icon-button" type="button" disabled={busy} onClick={() => void refresh()} title="Muat ulang saldo dan riwayat deposit" aria-label="Muat ulang saldo dan riwayat deposit"><RefreshCw size={17} className={busy ? 'refresh-icon-spinning' : ''}/></button>
    </div>
    <div className="secret-help">
      <div className="panel-head"><b>Saldo Digiflazz (live)</b><span className="muted tiny">Saldo akun Buyer</span></div>
      {balance?.balance !== null && balance?.balance !== undefined
        ? <><h2>{rupiah(Number(balance.balance))}</h2><p className="muted tiny">Saldo provider diperiksa melalui endpoint cek-saldo lewat PHP relay pada {balance.observed_at ? new Date(balance.observed_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : '—'}.</p></>
        : <p className="muted tiny">{balance?.message || 'Saldo belum dapat dibaca. Tekan ikon muat ulang untuk mencoba lagi.'}</p>}
    </div>
    <div className="secret-help">
      <b>Status keamanan Production</b>
      <p className="muted tiny">Tiket Production: <strong>{production.enabled ? 'AKTIF' : 'NONAKTIF'}</strong> · Production Key: {production.productionKeyConfigured ? 'tersimpan' : 'belum tersimpan'}</p>
      <p className="muted tiny">Sakelar ini khusus untuk pembuatan tiket deposit Buyer Digiflazz. Sakelar ini tidak mengubah Mode Production transaksi member.</p>
      {canManage && <button type="button" className={production.enabled ? 'mini-action reject' : 'mini-action approve'} disabled={busy || (!production.enabled && !production.productionKeyConfigured)} onClick={() => setGateConfirm(!production.enabled)}>{production.enabled ? 'Nonaktifkan Tiket Production' : 'Aktifkan Tiket Production'}</button>}
    </div>
    <div className="secret-help">
      <b>Jenis akun Digiflazz</b>
      <p className="muted tiny">Pilih jenis akun Buyer agar pilihan metode pembayaran sesuai dengan data akun.</p>
      <div className="heading-actions">
        <button type="button" className={deposit.account_type === 'individual' ? 'primary' : 'mini-action'} onClick={() => { setDeposit({ ...deposit, account_type: 'individual', bank: 'Flip' }); setResult(null); }}>Perorangan</button>
        <button type="button" className={deposit.account_type === 'company' ? 'primary' : 'mini-action'} onClick={() => { setDeposit({ ...deposit, account_type: 'company', bank: 'BCA' }); setResult(null); }}>Perusahaan</button>
      </div>
    </div>
    <div className="form-grid">
      <label>Nominal deposit (Rp)<input type="number" min="200000" step="1" value={deposit.amount} onChange={e => setDeposit({ ...deposit, amount: e.target.value })} /></label>
      <label>Metode pembayaran<select value={deposit.bank} onChange={e => setDeposit({ ...deposit, bank: e.target.value })}>{methods.map(method => <option key={method} value={method}>{method}</option>)}</select></label>
      <label>Nama pemilik rekening / akun<input value={deposit.owner_name} onChange={e => setDeposit({ ...deposit, owner_name: e.target.value })} maxLength={100} /></label>
    </div>
    <p className="muted tiny">Minimal deposit Buyer Digiflazz Rp200.000. Ref ID dibuat otomatis oleh server dengan format nc + 5 angka. Perorangan: Flip atau ShopeePay. Perusahaan: BCA, Mandiri, BRI, atau BNI.</p>
    <div className="heading-actions">
      <button className="primary" disabled={busy || !production.enabled || Number(deposit.amount) < 200000 || !deposit.owner_name.trim()} onClick={() => setConfirmOpen(true)}>Buat tiket deposit</button>
    </div>
    {message && <p className="muted tiny" style={{ marginTop: 12 }}>{message}</p>}
    {result?.data && <div className="secret-help" style={{ marginTop: 14 }}>
      <b>Instruksi pembayaran</b>
      <p className="muted tiny">Ref ID: <strong>{result.ref_id || '-'}</strong></p>
      <div className="form-grid">
        <label>Metode pembayaran<input readOnly value={result.data.payment_method || deposit.bank} /></label>
        <label>Bank / tujuan<input readOnly value={result.data.bank || deposit.bank} /></label>
        <label>Nomor rekening / VA<input readOnly value={result.data.account_no || '-'} /><button type="button" className="mini-action" disabled={!result.data.account_no} onClick={async () => { try { await navigator.clipboard.writeText(String(result.data.account_no)); setMessage('Nomor rekening berhasil disalin.'); } catch { setMessage('Gagal menyalin nomor rekening.'); } }}>Salin nomor rekening</button></label>
        <label>Nominal akhir transfer<input readOnly value={rupiah(result.data.amount)} /><button type="button" className="mini-action" disabled={!result.data.amount} onClick={async () => { try { await navigator.clipboard.writeText(String(result.data.amount)); setMessage('Jumlah bayar berhasil disalin.'); } catch { setMessage('Gagal menyalin jumlah bayar.'); } }}>Salin jumlah bayar</button></label>
        <label>Catatan transfer<input readOnly value={result.data.notes || '-'} /></label>
      </div>
      <p className="muted tiny">Transfer sesuai nominal akhir dan catatan dari Digiflazz. Jangan gunakan nominal awal jika berbeda.</p>
    </div>}
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><h3>Riwayat permintaan Deposit Digiflazz</h3><span className="muted tiny">{logs.length} catatan</span></div>
      {logs.length ? <div className="table-wrap"><table><thead><tr><th>Ref ID</th><th>Waktu</th><th>HTTP</th><th>Durasi</th></tr></thead><tbody>{logs.map((log: any) => <tr key={log.id}><td>{log.request_ref}</td><td>{new Date(log.created_at).toLocaleString('id-ID')}</td><td>{log.http_status ?? '-'}</td><td>{log.duration_ms ?? '-'} ms</td></tr>)}</tbody></table></div> : <p className="muted tiny">Belum ada riwayat deposit yang tercatat.</p>}
    </div>
  </div><ConfirmDialog open={gateConfirm !== null} title={gateConfirm ? 'Aktifkan tiket deposit?' : 'Nonaktifkan tiket deposit?'} message={gateConfirm ? 'Pembuatan tiket deposit Buyer akan diizinkan. Mode Production transaksi member tidak berubah.' : 'Pembuatan tiket deposit Buyer akan dihentikan. Riwayat yang sudah ada tetap tersimpan.'} confirmLabel={gateConfirm ? 'Aktifkan tiket' : 'Nonaktifkan tiket'} busy={busy} onCancel={() => setGateConfirm(null)} onConfirm={() => { const enabled = gateConfirm === true; setGateConfirm(null); void changeDepositGate(enabled); }} /><ConfirmDialog open={confirmOpen} title="Buat tiket deposit Digiflazz?" message="Pastikan nominal, jenis akun, dan metode pembayaran sudah benar. Permintaan ini akan dikirim ke Digiflazz Production." confirmLabel="Buat tiket deposit" busy={busy} onCancel={() => setConfirmOpen(false)} onConfirm={() => { setConfirmOpen(false); void createTicket(); }} /></>;
}
