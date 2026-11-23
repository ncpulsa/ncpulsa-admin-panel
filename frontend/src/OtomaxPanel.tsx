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
  async function loadBalance() {
    setBalanceLoading(true);
    try { setBalance(await request('/api/provider/otomax/balance')); }
    catch (e: any) { setMessage(e.message); }
    finally { setBalanceLoading(false); }
  }
  useEffect(() => {
    Promise.all([request('/api/provider/otomax/credentials'), request('/api/provider/otomax/balance')])
      .then(([credentials, latestBalance]) => {
        setForm(old => ({ ...old, id: credentials.id || '', user: credentials.user || '' }));
        setProdSaved(!!credentials.productionConfigured);
        setBalance(latestBalance);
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
      setMessage('Kredensial Otomax Production tersimpan terenkripsi. Nilai rahasia tidak ditampilkan kembali.');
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
      <b>Katalog produk</b>
      <p className="muted tiny">Otomax Buyer tidak menyediakan endpoint daftar harga/katalog. Produk yang dijual dibaca dari database NcPulsa dan harus dimasukkan atau diimpor dari data katalog Otomax yang tersedia pada akun/sistem Anda. SKU produk harus sama persis dengan kode Otomax.</p>
    </div>
  </section>;
}
