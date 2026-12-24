import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';

const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';
async function api(path: string, body?: any, method?: string) {
  const response = await fetch(API + path, {
    method: method || (body === undefined ? 'GET' : 'POST'),
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const data = await response.json().catch(() => ({ error: 'Respons server tidak valid' }));
  if (!response.ok) throw new Error(data.error || 'Permintaan gagal');
  return data;
}
const rupiah = (value: any) => 'Rp ' + Number(value || 0).toLocaleString('id-ID');
function parseTicketResponse(item: any) {
  try {
    const parsed = JSON.parse(String(item?.response_body || '{}'));
    const data = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
    return { payment_method: data?.payment_method || '—', bank: data?.bank || '—', account_no: data?.account_no || '—', amount: data?.amount ?? null, notes: data?.notes || '—' };
  } catch { return { payment_method: '—', bank: '—', account_no: '—', amount: null, notes: 'Detail respons tidak tersedia.' }; }
}

export default function DigiflazzDepositPage() {
  const [deposit, setDeposit] = useState({ account_type: 'individual', amount: '200000', bank: 'Flip', owner_name: '' });
  const [production, setProduction] = useState({ enabled: false, productionKeyConfigured: false });
  const [balance, setBalance] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [detailLog, setDetailLog] = useState<any>(null);
  const [statusAction, setStatusAction] = useState<{ ref: string; status: 'success' | 'failed' } | null>(null);
  const [createConfirm, setCreateConfirm] = useState(false);

  async function refresh() {
    setBusy(true); setMessage('');
    try {
      const [gate, history, liveBalance] = await Promise.all([
        api('/api/provider/digiflazz/deposit-production'),
        api('/api/provider/digiflazz/logs?limit=50'),
        api('/api/provider/digiflazz/balance').catch((error: any) => ({ balance: null, message: error.message || 'Saldo belum dapat dibaca.' }))
      ]);
      setProduction({ enabled: !!gate.enabled, productionKeyConfigured: !!gate.productionKeyConfigured });
      setLogs((history.items || []).filter((item: any) => /^(?:deposit|deposit-ticket):nc\d{5}$/i.test(String(item.request_ref || ''))));
      setBalance(liveBalance);
      setMessage('Status, saldo, dan riwayat deposit berhasil diperbarui.');
    } catch (error: any) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);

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

  async function updateTicketStatus(ref: string, status: 'success' | 'failed') {
    setBusy(true); setMessage('');
    try {
      await api('/api/provider/digiflazz/deposit-tickets/' + encodeURIComponent(ref) + '/status', { status }, 'PATCH');
      setMessage(status === 'success' ? 'Tiket ditandai berhasil.' : 'Tiket ditandai gagal.');
      await refresh();
    } catch (error: any) { setMessage(error.message || 'Gagal memperbarui status tiket.'); }
    finally { setBusy(false); }
  }
  async function copyValue(value: string, label: string) {
    if (!value) return;
    try { await navigator.clipboard.writeText(value); setMessage(label + ' berhasil disalin.'); }
    catch { setMessage('Gagal menyalin. Silakan salin teks secara manual.'); }
  }
  const methods = deposit.account_type === 'individual' ? ['Flip', 'ShopeePay'] : ['BCA', 'MANDIRI', 'BRI', 'BNI'];
  return <div className="panel">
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
      <p className="muted tiny">Pengaturan sakelar Production tetap berada di Pengaturan Provider. Halaman ini tidak mengaktifkan Production secara otomatis.</p>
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
      <button className="primary" disabled={busy || !production.enabled || Number(deposit.amount) < 200000 || !deposit.owner_name.trim()} onClick={() => setCreateConfirm(true)}>Buat tiket deposit</button>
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
      <div className="panel-head"><h3>Riwayat tiket Deposit Buyer</h3><span className="muted tiny">{logs.length} catatan</span></div>
      {logs.length ? <div className="table-wrap"><table><thead><tr><th>Waktu</th><th>Ref ID</th><th>HTTP</th><th>Status</th><th>Detail</th><th>Aksi</th></tr></thead><tbody>{logs.map((log: any) => {
        const ref = String(log.request_ref || '').replace(/^(?:deposit|deposit-ticket):/i, '');
        const status = log.deposit_status || 'pending';
        return <tr key={log.id}>
          <td>{new Date(log.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}</td><td>{ref}</td><td>{log.http_status ?? '—'}</td>
          <td><strong>{status === 'success' ? 'Berhasil' : status === 'failed' ? 'Gagal' : 'Menunggu'}</strong></td>
          <td><button type="button" className="mini-action" onClick={() => setDetailLog(log)}>Detail</button></td>
          <td>{status === 'pending' ? <div className="heading-actions"><button type="button" className="mini-action" disabled={busy} onClick={() => setStatusAction({ ref, status: 'success' })}>Tandai berhasil</button><button type="button" className="mini-action" disabled={busy} onClick={() => setStatusAction({ ref, status: 'failed' })}>Tandai gagal</button></div> : '—'}</td>
        </tr>;
      })}</tbody></table></div> : <p className="muted tiny">Belum ada riwayat tiket deposit yang tercatat.</p>}
    </div>
    <ConfirmDialog open={createConfirm} title="Buat tiket deposit Buyer?" message="Permintaan ini akan membuat tiket deposit sungguhan di Digiflazz Production. Pastikan nominal dan metode pembayaran benar." confirmLabel="Buat tiket" busy={busy} onCancel={() => setCreateConfirm(false)} onConfirm={() => { setCreateConfirm(false); void createTicket(); }} />
    <ConfirmDialog open={!!statusAction} title={statusAction?.status === 'success' ? 'Tandai tiket berhasil?' : 'Tandai tiket gagal?'} message={statusAction?.status === 'success' ? 'Pastikan pembayaran sudah diterima dan saldo Buyer Digiflazz benar-benar bertambah. Pembuatan tiket saja bukan bukti pembayaran.' : 'Pastikan pembayaran sudah diverifikasi gagal. Status final tidak dapat diubah kembali.'} confirmLabel={statusAction?.status === 'success' ? 'Ya, tandai berhasil' : 'Ya, tandai gagal'} danger={statusAction?.status === 'failed'} busy={busy} onCancel={() => setStatusAction(null)} onConfirm={() => { const action = statusAction; setStatusAction(null); if (action) void updateTicketStatus(action.ref, action.status); }} />
    {detailLog && (() => { const details = parseTicketResponse(detailLog); const ref = String(detailLog.request_ref || '').replace(/^(?:deposit|deposit-ticket):/i, ''); return <div className="transaction-detail-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setDetailLog(null); }}><section className="transaction-detail-modal" role="dialog" aria-modal="true" aria-labelledby="buyer-ticket-detail-title"><div className="transaction-detail-head"><div><h3 id="buyer-ticket-detail-title">Detail Tiket Deposit Buyer</h3><p>{ref}</p></div><div className="transaction-detail-head-actions"><button type="button" className="secondary" onClick={() => setDetailLog(null)}>Tutup</button></div></div><div className="transaction-detail-grid"><div><small>Waktu tiket</small><b>{new Date(detailLog.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}</b></div><div><small>Status</small><b>{detailLog.deposit_status === 'success' ? 'Berhasil' : detailLog.deposit_status === 'failed' ? 'Gagal' : 'Menunggu'}</b></div><div><small>HTTP</small><b>{detailLog.http_status ?? '—'}</b></div><div><small>Metode pembayaran</small><b>{details.payment_method}</b></div><div><small>Bank / tujuan</small><b>{details.bank}</b></div><div><small>Nomor rekening / VA</small><b>{details.account_no}</b></div><div><small>Nominal transfer</small><b>{details.amount == null ? '—' : rupiah(details.amount)}</b></div><div><small>Catatan transfer</small><b>{details.notes}</b></div></div><div className="transaction-detail-actions"><button type="button" className="mini-action" disabled={!details.account_no || details.account_no === '—'} onClick={() => void copyValue(String(details.account_no), 'Nomor rekening')}>Salin rekening</button><button type="button" className="mini-action" disabled={details.amount == null} onClick={() => void copyValue(String(Math.trunc(Number(details.amount))), 'Nominal transfer')}>Salin nominal</button><button type="button" className="primary" onClick={() => setDetailLog(null)}>Selesai</button></div></section></div>; })()}
  </div>;
}
