import { useEffect, useState } from 'react';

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
function rupiah(value: number) {
  return 'Rp ' + value.toLocaleString('id-ID');
}

export default function OtomaxPanel() {
  const [form, setForm] = useState({ id: '', user: '', productionPin: '', productionPass: '' });
  const [prodSaved, setProdSaved] = useState(false);
  const [loaded, setLoaded] = useState(false), [saving, setSaving] = useState(false), [balanceLoading, setBalanceLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [balance, setBalance] = useState<any>(null);
  const [callbackReport, setCallbackReport] = useState<any>(null);
  const [providerStatus, setProviderStatus] = useState<any>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [callbackLoading, setCallbackLoading] = useState(false);
  async function loadProviderStatus() {
    setStatusLoading(true);
    try { setProviderStatus(await request('/api/provider/otomax/status')); }
    catch (e: any) { setMessage(e.message); }
    finally { setStatusLoading(false); }
  }
  async function loadCallbackReport() {
    setCallbackLoading(true);
    try { setCallbackReport(await request('/api/provider/otomax/callback/status')); }
    catch (e: any) { setMessage(e.message); }
    finally { setCallbackLoading(false); }
  }
  async function loadBalance() {
    setBalanceLoading(true);
    try { setBalance(await request('/api/provider/otomax/balance')); }
    catch (e: any) { setMessage(e.message); }
    finally { setBalanceLoading(false); }
  }
  useEffect(() => {
    Promise.all([request('/api/provider/otomax/credentials'), request('/api/provider/otomax/balance'), request('/api/provider/otomax/callback/status'), request('/api/provider/otomax/status')])
      .then(([credentials, latestBalance, callback, status]) => {
        setForm(old => ({ ...old, id: credentials.id || '', user: credentials.user || '' }));
        setProdSaved(!!credentials.productionConfigured);
        setBalance(latestBalance);
        setCallbackReport(callback);
        setProviderStatus(status);
      })
      .catch(e => setMessage(e.message))
      .finally(() => setLoaded(true));
  }, []);
  async function save() {
    setSaving(true); setMessage('');
    try {
      const data = await request('/api/provider/otomax/credentials', form);
      setProdSaved(!!data.productionConfigured);
      setForm(old => ({ ...old, productionPin: '', productionPass: '' }));
      setMessage('Kredensial Otomax Production tersimpan terenkripsi. Nilai rahasia tidak ditampilkan kembali.');\n      await loadProviderStatus();
    } catch (e: any) { setMessage(e.message); }
    finally { setSaving(false); }
  }
  return <section className="panel" style={{ marginTop: 24 }}>
    <h3>Pengaturan Otomax Buyer Production</h3>
    <p className="muted">Otomax adalah satu-satunya jalur transaksi NcPulsa. Semua pembelian prabayar, inquiry dan pembayaran pascabayar, serta pemeriksaan status memakai kredensial Production. Tidak ada mode Development atau integrasi Digiflazz Buyer API langsung.</p>
    <div className="form-grid">
      <label>ID Mitra Otomax<input value={form.id} onChange={e => setForm({ ...form, id: e.target.value })} autoComplete="off" /></label>
      <label>User Otomax<input value={form.user} onChange={e => setForm({ ...form, user: e.target.value })} autoComplete="off" /></label>
      <label>Production PIN<input type="password" value={form.productionPin} onChange={e => setForm({ ...form, productionPin: e.target.value })} placeholder={prodSaved ? 'Tersimpan · isi untuk mengganti' : 'Masukkan Production PIN'} autoComplete="new-password" /></label>
      <label>Production Password<input type="password" value={form.productionPass} onChange={e => setForm({ ...form, productionPass: e.target.value })} placeholder={prodSaved ? 'Tersimpan · isi untuk mengganti' : 'Masukkan Production Password'} autoComplete="new-password" /></label>
    </div>
    <div className="secret-help">
      <div className="panel-head">
        <b>Status jalur provider utama</b>
        <button className="mini-action" disabled={statusLoading} onClick={loadProviderStatus}>{statusLoading ? 'Memeriksa…' : 'Periksa ulang'}</button>
      </div>
      <p><b>{providerStatus?.workerChecksReady ? 'Konfigurasi Worker lengkap' : 'Belum siap'}</b></p>
      {[
        ['Pengunci Production Worker', providerStatus?.checks?.workerProductionGate],
        ['ID Mitra dan User', providerStatus?.checks?.partnerIdAndUser],
        ['PIN dan Password Production', providerStatus?.checks?.productionCredentials],
        ['URL relay HTTPS', providerStatus?.checks?.relayHttpsUrl],
        ['Kunci autentikasi relay', providerStatus?.checks?.relaySharedSecret],
        ['Keamanan callback', providerStatus?.checks?.callbackSecurity]
      ].map(([label, ready]: any) => <p className="muted tiny" key={label}>{label}: <b>{ready ? 'Siap' : 'Belum siap'}</b></p>)}
      <p className="muted tiny">{providerStatus?.message || 'Status belum diperiksa.'}</p>
      <p className="muted tiny">Pengunci PHP relay tidak dapat dibaca dari Worker. Periksa variabel <code>$NCPULSA_RELAY_ALLOW_PRODUCTION</code> pada server relay secara terpisah. Pemeriksaan ini tidak mengirim transaksi.</p>
    </div>
    <div className="secret-help">
      <b>Status kredensial</b>
      <p className="muted tiny">Otomax Production: {prodSaved ? 'Sudah tersimpan' : 'Belum tersimpan'}</p>
      <p className="muted tiny">Endpoint Otomax Buyer: https://api.digiflazz.com/v1/buyer/otomax/transaction</p>
    </div>
    <div className="heading-actions">
      <button className="primary" disabled={!loaded || saving || !form.id.trim() || !form.user.trim()} onClick={save}>{saving ? 'Menyimpan…' : 'Simpan kredensial Otomax'}</button>
    </div>
    <div className="secret-help">
      <div className="panel-head"><b>Saldo provider terakhir terlapor</b><button className="mini-action" disabled={balanceLoading} onClick={loadBalance}>{balanceLoading ? 'Memuat…' : 'Muat ulang'}</button></div>
      {balance?.balance !== null && balance?.balance !== undefined
        ? <><h2>{rupiah(Number(balance.balance))}</h2><p className="muted tiny">Diterima dari respons transaksi/inquiry Otomax pada {balance.observed_at ? new Date(balance.observed_at).toLocaleString('id-ID') : '—'}.</p></>
        : <p className="muted tiny">{balance?.message || 'Belum ada saldo yang dilaporkan dari respons Otomax.'}</p>}
      <p className="muted tiny">Catatan: angka ini bukan pengecekan saldo live. Dokumentasi Otomax Buyer tidak menyediakan endpoint saldo mandiri; saldo hanya bisa diperbarui ketika Otomax menyertakannya pada respons transaksi atau inquiry.</p>
    </div>
    {message && <p className="muted tiny">{message}</p>}
    <div className="secret-help">
      <div className="panel-head">
        <b>Callback / Report transaksi Otomax</b>
        <button className="mini-action" disabled={callbackLoading} onClick={loadCallbackReport}>{callbackLoading ? 'Memuat…' : 'Muat ulang laporan'}</button>
      </div>
      <p className="muted tiny">URL callback dasar untuk didaftarkan di Digiflazz/Otomax (format URL langsung seperti contoh):</p>
      <code style={{ display: 'block', overflowWrap: 'anywhere', padding: 10, borderRadius: 8, background: 'var(--surface, #f3f6fb)' }}>{callbackReport?.endpoint || API + '/api/provider/otomax/callback'}</code>
      <p className="muted tiny">Kesiapan callback: <b>{callbackReport?.callbackReady ? 'Pengamanan sudah dikonfigurasi' : 'BELUM SIAP · token atau whitelist IP wajib dikonfigurasi'}</b>. Mode: <b>{callbackReport?.authMode === 'ip_allowlist' ? 'Whitelist IP' : callbackReport?.authMode === 'token+ip' ? 'Token + Whitelist IP' : callbackReport?.authMode === 'token' ? 'Token URL' : 'Belum dikonfigurasi'}</b>.</p>
      <p className="muted tiny">Agar URL dasar dapat dipakai tanpa parameter token, atur <code>OTOMAX_CALLBACK_IPS</code> di Cloudflare Worker memakai IP resmi Digiflazz <code>52.74.250.133</code> yang tercantum pada dokumentasi Otomax Buyer untuk di-whitelist di sistem mitra. Pastikan request Development benar-benar terlihat oleh Worker dengan IP tersebut sebelum Production. Jika <code>OTOMAX_CALLBACK_TOKEN</code> aktif, parameter token tetap diwajibkan; jika whitelist juga aktif, kedua pemeriksaan berlaku.</p>
      <p className="muted tiny">Whitelist IP: <b>{callbackReport?.ipWhitelistEnabled ? 'Aktif (' + callbackReport.allowedIpCount + ' IP)' : 'Tidak aktif'}</b>. Callback memakai HTTP GET dan tetap memvalidasi ID transaksi, SKU, nomor tujuan, serta status. Daftarkan URL Production hanya setelah uji Development berhasil.</p>
      <div className="form-grid">
        <div><b>{callbackReport?.last24Hours?.total ?? '—'}</b><p className="muted tiny">Callback diterima · 24 jam</p></div>
        <div><b>{callbackReport?.last24Hours?.success ?? '—'}</b><p className="muted tiny">Laporan sukses</p></div>
        <div><b>{callbackReport?.last24Hours?.failed ?? '—'}</b><p className="muted tiny">Laporan gagal</p></div>
        <div><b>{callbackReport?.last24Hours?.lastReceived ? new Date(callbackReport.last24Hours.lastReceived).toLocaleString('id-ID') : 'Belum ada'}</b><p className="muted tiny">Callback terakhir</p></div>
      </div>
      <b>Riwayat callback terbaru</b>
      {!callbackReport?.recent?.length ? <p className="muted tiny">Belum ada callback yang diterima.</p> :
        <div className="table-wrap"><table><thead><tr><th>Waktu</th><th>ID Transaksi</th><th>SKU</th><th>Tujuan</th><th>Status</th><th>SN / Pesan</th></tr></thead><tbody>
          {callbackReport.recent.map((item: any) => <tr key={item.id}>
            <td>{new Date(item.created_at).toLocaleString('id-ID')}</td><td>{item.clientid}</td><td>{item.kp}</td><td>{item.msisdn}</td>
            <td><span className="pill">{item.statuscode === '1' ? 'Sukses' : item.statuscode === '2' ? 'Gagal' : item.statuscode}</span></td>
            <td>{item.sn || '—'}{item.msg ? ' · ' + item.msg : ''}</td>
          </tr>)}
        </tbody></table></div>}
      <p className="muted tiny">Callback hanya dianggap sah setelah autentikasi token atau whitelist IP (sesuai konfigurasi), ID transaksi, SKU, dan tujuan cocok. Pemeriksaan ini tidak mengirim transaksi percobaan.</p>
    </div>
    <div className="secret-help">
      <b>Katalog produk</b>
      <p className="muted tiny">Otomax Buyer tidak menyediakan endpoint daftar harga/katalog. Produk yang dijual dibaca dari database NcPulsa dan harus dimasukkan atau diimpor dari data katalog Otomax yang tersedia pada akun/sistem Anda. SKU produk harus sama persis dengan kode Otomax.</p>
    </div>
  </section>;
}
