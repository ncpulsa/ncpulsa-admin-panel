import { useState } from 'react';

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
const makeRef = () => 'NP' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 7).toUpperCase();

export default function DigiflazzOperations() {
  const [tab, setTab] = useState('balance');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<any>(null);
  const [filters, setFilters] = useState({ product_type: 'prepaid', category: '', brand: '', code: '' });
  const [prepaid, setPrepaid] = useState({ buyer_sku_code: '', customer_no: '', ref_id: '' });
  const [postpaid, setPostpaid] = useState({ buyer_sku_code: '', customer_no: '', ref_id: '' });
  const [deposit, setDeposit] = useState({ account_type: 'individual', amount: '200000', bank: 'Flip', owner_name: '' });
  const [logs, setLogs] = useState<any[]>([]);
  const [outboundIP, setOutboundIP] = useState<any>(null);
  const [depositProduction, setDepositProduction] = useState({ enabled: false, productionKeyConfigured: false });

  async function run(path: string, body: any, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true); setMessage(''); setResult(null);
    try {
      const data = await api(path, body);
      setResult(data);
      setMessage('Permintaan berhasil. Periksa respons Digiflazz di bawah.');
    } catch (error: any) {
      setMessage(error.message);
    } finally { setBusy(false); }
  }
  async function loadLogs() {
    setBusy(true); setMessage('');
    try {
      const data = await api('/api/provider/digiflazz/logs?limit=50');
      setLogs(data.items || []);
      setMessage('Riwayat API berhasil dimuat.');
    } catch (error: any) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function loadDepositProduction() {
    try {
      const data = await api('/api/provider/digiflazz/deposit-production');
      setDepositProduction({ enabled: !!data.enabled, productionKeyConfigured: !!data.productionKeyConfigured });
    } catch (error: any) { setMessage(error.message); }
  }
  async function toggleDepositProduction() {
    const enabled = !depositProduction.enabled;
    if (enabled && !depositProduction.productionKeyConfigured) { setMessage('Simpan Production Key Digiflazz terlebih dahulu.'); return; }
    if (!window.confirm(enabled ? 'Aktifkan pembuatan tiket deposit Digiflazz Production? Permintaan berikutnya dapat membuat instruksi transfer sungguhan.' : 'Nonaktifkan pembuatan tiket deposit Digiflazz Production?')) return;
    setBusy(true); setMessage('');
    try {
      const data = await api('/api/provider/digiflazz/deposit-production', { enabled });
      setDepositProduction(v => ({ ...v, enabled: !!data.enabled }));
      setMessage(enabled ? 'Mode tiket deposit Production diaktifkan.' : 'Mode tiket deposit Production dinonaktifkan.');
    } catch (error: any) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  function switchTab(id: string) {
    setTab(id); setResult(null); setMessage('');
    if (id === 'logs') void loadLogs();
    if (id === 'deposit') void loadDepositProduction();
  }
  const tabs = [
    ['balance', 'Cek saldo'], ['prices', 'Daftar harga'], ['prepaid', 'Prabayar'],
    ['postpaid', 'Pascabayar'], ['deposit', 'Tiket deposit'], ['logs', 'Riwayat API']
  ];

  return <div style={{ marginTop: 28 }}>
    <div className="panel-head"><div><h3>Operasional Digiflazz Buyer API</h3><p className="muted tiny">Katalog dan transaksi operasional tetap Development. Tiket deposit memakai Production Key dengan sakelar pengaman terpisah.</p></div></div>
    <div className="heading-actions" style={{ flexWrap: 'wrap', marginBottom: 18 }}>
      {tabs.map(([id, label]) => <button key={id} className={tab === id ? 'primary' : 'mini-action'} onClick={() => switchTab(id)}>{label}</button>)}
    </div>

    {tab === 'balance' && <div className="secret-help">
      <b>Cek saldo deposit Digiflazz</b><p className="muted tiny">Mengambil saldo akun Buyer menggunakan signature resmi.</p>
      <button className="primary" disabled={busy} onClick={() => run('/api/provider/digiflazz/balance', {})}>{busy ? 'Memproses…' : 'Cek saldo sekarang'}</button>
    </div>}

    {tab === 'prices' && <>
      <div className="form-grid">
        <label>Jenis katalog<select value={filters.product_type} onChange={e => setFilters({ ...filters, product_type: e.target.value })}><option value="prepaid">Prabayar</option><option value="postpaid">Pascabayar</option></select></label>
        <label>Kategori<input value={filters.category} onChange={e => setFilters({ ...filters, category: e.target.value })} placeholder="Contoh: Pulsa" /></label>
        <label>Brand<input value={filters.brand} onChange={e => setFilters({ ...filters, brand: e.target.value })} placeholder="Contoh: TELKOMSEL" /></label>
        <label>Kode produk<input value={filters.code} onChange={e => setFilters({ ...filters, code: e.target.value })} /></label>
      </div>
      <div className="heading-actions"><button className="primary" disabled={busy} onClick={() => run('/api/provider/digiflazz/price-list', filters)}>Ambil daftar harga</button><button className="mini-action" disabled={busy} onClick={() => run('/api/provider/digiflazz/sync', filters, 'Sinkronkan katalog Digiflazz ke database NcPulsa? Harga manual tetap dipertahankan.')}>Sinkronkan ke produk NcPulsa</button></div>
      {result?.items && <div className="table-wrap" style={{ marginTop: 16 }}><table><thead><tr><th>Produk</th><th>Kode</th><th>Kategori</th><th>Brand</th><th>Modal</th><th>Status</th></tr></thead><tbody>
        {result.items.slice(0, 100).map((p: any, i: number) => <tr key={p.buyer_sku_code || i}><td>{p.product_name}</td><td>{p.buyer_sku_code}</td><td>{p.category}</td><td>{p.brand}</td><td>{rupiah(p.price)}</td><td>{p.buyer_product_status && p.seller_product_status ? 'Aktif' : 'Nonaktif'}</td></tr>)}
      </tbody></table><p className="muted tiny">Menampilkan maksimal 100 dari {result.count} produk. Gunakan sinkronisasi katalog di menu Produk untuk menyimpan harga ke database NcPulsa.</p></div>}
    </>}

    {tab === 'prepaid' && <>
      <div className="form-grid">
        <label>Kode SKU Digiflazz<input value={prepaid.buyer_sku_code} onChange={e => setPrepaid({ ...prepaid, buyer_sku_code: e.target.value })} /></label>
        <label>Nomor tujuan<input value={prepaid.customer_no} onChange={e => setPrepaid({ ...prepaid, customer_no: e.target.value })} /></label>
        <label>Ref ID unik<input value={prepaid.ref_id} onChange={e => setPrepaid({ ...prepaid, ref_id: e.target.value })} /></label>
      </div>
      <div className="heading-actions">
        <button className="mini-action" onClick={() => setPrepaid({ ...prepaid, ref_id: makeRef() })}>Buat Ref ID</button>
        <button className="primary" disabled={busy || !prepaid.buyer_sku_code || !prepaid.customer_no || !prepaid.ref_id} onClick={() => run('/api/provider/digiflazz/prepaid', prepaid, 'Kirim transaksi ke Digiflazz Development? Gunakan nomor uji Digiflazz dan Ref ID unik.')}>Kirim transaksi Development</button>
        <button className="mini-action" disabled={busy || !prepaid.ref_id} onClick={() => run('/api/provider/digiflazz/prepaid/status', prepaid)}>Cek status</button>
      </div>
      <p className="muted tiny">Cek status mengirim ulang request dengan Ref ID yang sama. Tunggu minimal satu menit antar pengecekan.</p>
    </>}

    {tab === 'postpaid' && <>
      <div className="form-grid">
        <label>Kode SKU pascabayar<input value={postpaid.buyer_sku_code} onChange={e => setPostpaid({ ...postpaid, buyer_sku_code: e.target.value })} /></label>
        <label>Nomor pelanggan<input value={postpaid.customer_no} onChange={e => setPostpaid({ ...postpaid, customer_no: e.target.value })} /></label>
        <label>Ref ID inquiry<input value={postpaid.ref_id} onChange={e => setPostpaid({ ...postpaid, ref_id: e.target.value })} /></label>
      </div>
      <div className="heading-actions">
        <button className="mini-action" onClick={() => setPostpaid({ ...postpaid, ref_id: makeRef() })}>Buat Ref ID</button>
        <button className="primary" disabled={busy || !postpaid.buyer_sku_code || !postpaid.customer_no || !postpaid.ref_id} onClick={() => run('/api/provider/digiflazz/postpaid/inquiry', postpaid)}>Cek tagihan</button>
        <button className="primary" disabled={busy || !postpaid.buyer_sku_code || !postpaid.customer_no || !postpaid.ref_id} onClick={() => run('/api/provider/digiflazz/postpaid/pay', postpaid, 'Bayar tagihan pada Digiflazz Development? Pastikan inquiry berhasil dengan Ref ID yang sama.')}>Bayar tagihan Development</button>
        <button className="mini-action" disabled={busy || !postpaid.ref_id} onClick={() => run('/api/provider/digiflazz/postpaid/status', postpaid)}>Cek status</button>
      </div>
      <p className="muted tiny">Inquiry dan pembayaran wajib memakai Ref ID yang sama. Pembayaran hanya dapat dilakukan pada tanggal inquiry.</p>
    </>}

    {tab === 'deposit' && <>
      <div className="secret-help">
        <b>Pengaman tiket deposit Production</b>
        <p className="muted tiny">Status: <strong>{depositProduction.enabled ? 'AKTIF' : 'NONAKTIF'}</strong> · Production Key: {depositProduction.productionKeyConfigured ? 'tersimpan' : 'belum tersimpan'}</p>
        <p className="muted tiny">Pengaturan ini hanya berlaku untuk tiket deposit Buyer Digiflazz. Katalog, transaksi prabayar/pascabayar, dan deposit member tidak berubah.</p>
        <button type="button" className={depositProduction.enabled ? 'mini-action' : 'primary'} disabled={busy || (!depositProduction.enabled && !depositProduction.productionKeyConfigured)} onClick={toggleDepositProduction}>{depositProduction.enabled ? 'Nonaktifkan Production' : 'Aktifkan Production'}</button>
      </div>
      <div className="secret-help">
        <b>Jenis akun Digiflazz</b>
        <p className="muted tiny">Pilih jenis akun sesuai status akun Buyer Digiflazz. Daftar metode pembayaran akan menyesuaikan pilihan ini.</p>
        <div className="heading-actions">
          <button type="button" className={deposit.account_type === 'individual' ? 'primary' : 'mini-action'} onClick={() => setDeposit({ ...deposit, account_type: 'individual', bank: 'Flip' })}>Perorangan</button>
          <button type="button" className={deposit.account_type === 'company' ? 'primary' : 'mini-action'} onClick={() => setDeposit({ ...deposit, account_type: 'company', bank: 'BCA' })}>Perusahaan</button>
        </div>
      </div>
      <div className="form-grid">
        <label>Nominal deposit (Rp)<input type="number" min="200000" value={deposit.amount} onChange={e => setDeposit({ ...deposit, amount: e.target.value })} /></label>
        <label>Metode pembayaran<select value={deposit.bank} onChange={e => setDeposit({ ...deposit, bank: e.target.value })}>
          {(deposit.account_type === 'individual' ? ['Flip', 'ShopeePay'] : ['BCA', 'MANDIRI', 'BRI', 'BNI']).map(method => <option key={method} value={method}>{method}</option>)}
        </select></label>
        <label>Nama pemilik rekening / akun<input value={deposit.owner_name} onChange={e => setDeposit({ ...deposit, owner_name: e.target.value })} /></label>
      </div>
      <p className="muted tiny">Minimal deposit Buyer Digiflazz Rp200.000. Ref ID dibuat otomatis oleh server dengan format nc + 5 angka (contoh nc12345). Perorangan: Flip atau ShopeePay. Perusahaan: BCA, Mandiri, BRI, atau BNI. Jika permintaan timeout atau hasilnya belum pasti, periksa Riwayat API sebelum mencoba lagi.</p>
      <div className="heading-actions">
        <button className="primary" disabled={busy || !depositProduction.enabled || !deposit.owner_name.trim() || Number(deposit.amount) < 200000} onClick={() => run('/api/provider/digiflazz/deposit', deposit, 'Buat tiket deposit pada Digiflazz Production? Pastikan nominal dan metode benar.')}>Buat tiket deposit Production</button>
      </div>
    </>}

    {tab === 'logs' && <>
      <button className="primary" disabled={busy} onClick={loadLogs}>Muat ulang riwayat</button>
      {logs.length ? <div className="table-wrap" style={{ marginTop: 14 }}><table><thead><tr><th>Waktu</th><th>Request</th><th>HTTP</th><th>Durasi</th><th>Respons</th></tr></thead><tbody>
        {logs.map((log: any) => <tr key={log.id}><td>{new Date(log.created_at).toLocaleString('id-ID')}</td><td>{log.request_ref}</td><td>{log.http_status}</td><td>{log.duration_ms} ms</td><td><details><summary>Lihat</summary><pre style={{ whiteSpace: 'pre-wrap', maxWidth: 480 }}>{log.response_body}</pre></details></td></tr>)}
      </tbody></table></div> : <p className="muted">Belum ada riwayat API.</p>}
    </>}

    {message && <p className="muted tiny" style={{ marginTop: 12 }}>{message}</p>}
    {result && <div className="secret-help" style={{ marginTop: 14 }}>
      <b>{tab === 'deposit' ? 'Instruksi pembayaran tiket deposit' : 'Respons API Digiflazz'}</b>
      {result.deposit !== undefined && <h2>{rupiah(result.deposit)}</h2>}
      {tab === 'deposit' && result.data && <>
        <p className="muted tiny">Ref ID: <strong>{result.ref_id || '-'}</strong></p>
        <div className="form-grid" style={{ marginTop: 12 }}>
          <label>Metode pembayaran<input readOnly value={result.data.payment_method || deposit.bank} /></label>
          <label>Bank / tujuan<input readOnly value={result.data.bank || deposit.bank} /></label>
          <label>Nomor rekening / VA<input readOnly value={result.data.account_no || '-'} /><button type="button" className="mini-action" disabled={!result.data.account_no} onClick={async () => { try { await navigator.clipboard.writeText(String(result.data.account_no)); setMessage('Nomor rekening berhasil disalin.'); } catch { setMessage('Gagal menyalin nomor rekening.'); } }}>Salin nomor rekening</button></label>
          <label>Nominal akhir transfer<input readOnly value={rupiah(Number(result.data.amount || 0))} /><button type="button" className="mini-action" disabled={!result.data.amount} onClick={async () => { try { await navigator.clipboard.writeText(String(result.data.amount)); setMessage('Jumlah transfer berhasil disalin.'); } catch { setMessage('Gagal menyalin jumlah transfer.'); } }}>Salin jumlah bayar</button></label>
          <label>Catatan / berita transfer<input readOnly value={result.data.notes || '-'} /></label>
        </div>
        <p className="muted tiny">Pastikan transfer sesuai nominal akhir dan catatan yang tertera. Jangan gunakan nominal permintaan awal jika berbeda.</p>
      </>}
      <details style={{ marginTop: 10 }}><summary>Detail respons Digiflazz</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 360, overflow: 'auto' }}>{JSON.stringify(result.data ?? result, null, 2)}</pre></details>
    </div>}
    <div className="secret-help" style={{ marginTop: 16 }}><b>IP keluar Worker</b><p className="muted tiny">Periksa IP yang terlihat dari Worker untuk membantu pengujian whitelist. Ini bukan IP statis yang dijamin.</p><button className="mini-action" disabled={busy} onClick={async()=>{setBusy(true);try{setOutboundIP(await api('/api/provider/digiflazz/outbound-ip'));}catch(e:any){setMessage(e.message);}finally{setBusy(false);}}}>Periksa IP keluar</button>{outboundIP&&<p><b>{outboundIP.ip}</b><br/><small className="muted">{outboundIP.note}</small></p>}</div>
    <div className="secret-help" style={{ marginTop: 16 }}><b>Alamat webhook</b><p className="muted tiny">Daftarkan URL ini pada pengaturan Webhook Digiflazz:</p><code>{API}/api/provider/digiflazz/webhook</code><p className="muted tiny">Gunakan Secret webhook yang sama dengan CALLBACK_SHARED_SECRET di Worker.</p></div>
  </div>;
}
