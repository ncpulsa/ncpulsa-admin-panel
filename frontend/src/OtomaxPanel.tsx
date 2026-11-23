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

export default function OtomaxPanel() {
  const [form, setForm] = useState({ id: '', user: '', developmentPin: '', developmentPass: '', productionPin: '', productionPass: '' });
  const [devSaved, setDevSaved] = useState(false), [prodSaved, setProdSaved] = useState(false);
  const [loaded, setLoaded] = useState(false), [saving, setSaving] = useState(false), [testing, setTesting] = useState(false), [testingInquiry, setTestingInquiry] = useState(false);
  const [message, setMessage] = useState(''), [testResult, setTestResult] = useState<any>(null), [inquiryResult, setInquiryResult] = useState<any>(null);
  useEffect(() => {
    request('/api/provider/otomax/credentials').then(data => {
      setForm(old => ({ ...old, id: data.id || '', user: data.user || '' }));
      setDevSaved(!!data.developmentConfigured); setProdSaved(!!data.productionConfigured);
    }).catch(e => setMessage(e.message)).finally(() => setLoaded(true));
  }, []);
  async function save() {
    setSaving(true); setMessage(''); setTestResult(null);
    try {
      const data = await request('/api/provider/otomax/credentials', form);
      setDevSaved(!!data.developmentConfigured); setProdSaved(!!data.productionConfigured);
      setForm(old => ({ ...old, developmentPin: '', developmentPass: '', productionPin: '', productionPass: '' }));
      setMessage('Kredensial Otomax tersimpan terenkripsi. Nilai rahasia tidak ditampilkan kembali.');
    } catch (e: any) { setMessage(e.message); }
    finally { setSaving(false); }
  }
  async function test() {
    setTesting(true); setMessage(''); setTestResult(null);
    try {
      const data = await request('/api/provider/otomax/test', {});
      setTestResult(data); setMessage(data.ok ? 'Respons uji Otomax diterima.' : (data.error || 'Uji koneksi belum berhasil.'));
    } catch (e: any) { setMessage(e.message); }
    finally { setTesting(false); }
  }
  async function testPostpaidInquiry() {
    setTestingInquiry(true); setMessage(''); setInquiryResult(null);
    try {
      const data = await request('/api/provider/otomax/test-postpaid-inquiry', {});
      setInquiryResult(data);
      setMessage(data.ok ? 'Inquiry pascabayar Development berhasil.' : 'Inquiry pascabayar belum berhasil diverifikasi.');
    } catch (e: any) { setMessage(e.message); }
    finally { setTestingInquiry(false); }
  }
  return <section className="panel" style={{ marginTop: 24 }}>
    <h3>Integrasi Digiflazz Otomax Buyer</h3>
    <p className="muted">Katalog produk tetap dari Digiflazz Buyer Price List. Bagian ini menyiapkan kredensial Otomax untuk jalur transaksi. Semua rahasia dienkripsi di backend dan tidak dikirim kembali ke browser.</p>
    <div className="form-grid">
      <label>ID Mitra Otomax<input value={form.id} onChange={e => setForm({ ...form, id: e.target.value })} autoComplete="off" /></label>
      <label>User Otomax<input value={form.user} onChange={e => setForm({ ...form, user: e.target.value })} autoComplete="off" /></label>
      <label>Development PIN<input type="password" value={form.developmentPin} onChange={e => setForm({ ...form, developmentPin: e.target.value })} placeholder={devSaved ? 'Tersimpan · isi untuk mengganti' : 'Masukkan Development PIN'} autoComplete="new-password" /></label>
      <label>Development Password<input type="password" value={form.developmentPass} onChange={e => setForm({ ...form, developmentPass: e.target.value })} placeholder={devSaved ? 'Tersimpan · isi untuk mengganti' : 'Masukkan Development Password'} autoComplete="new-password" /></label>
      <label>Production PIN<input type="password" value={form.productionPin} onChange={e => setForm({ ...form, productionPin: e.target.value })} placeholder={prodSaved ? 'Tersimpan · isi untuk mengganti' : 'Masukkan Production PIN'} autoComplete="new-password" /></label>
      <label>Production Password<input type="password" value={form.productionPass} onChange={e => setForm({ ...form, productionPass: e.target.value })} placeholder={prodSaved ? 'Tersimpan · isi untuk mengganti' : 'Masukkan Production Password'} autoComplete="new-password" /></label>
    </div>
    <div className="secret-help">
      <b>Status kredensial</b>
      <p className="muted tiny">Development: {devSaved ? 'Sudah tersimpan' : 'Belum tersimpan'} · Production: {prodSaved ? 'Sudah tersimpan' : 'Belum tersimpan'}</p>
      <p className="muted tiny">Endpoint: https://api.digiflazz.com/v1/buyer/otomax/transaction</p>
    </div>
    <div className="heading-actions">
      <button className="primary" disabled={!loaded || saving || !form.id.trim() || !form.user.trim()} onClick={save}>{saving ? 'Menyimpan…' : 'Simpan kredensial Otomax'}</button>
      <button className="mini-action" disabled={!loaded || testing || !devSaved} onClick={test}>{testing ? 'Menguji…' : 'Uji koneksi Development'}</button>
      <button className="mini-action" disabled={!loaded || testingInquiry || !devSaved} onClick={testPostpaidInquiry}>{testingInquiry ? 'Mengecek…' : 'Uji inquiry pascabayar'}</button>
    </div>
    {message && <p className="muted tiny">{message}</p>}
    {testResult && <div className="secret-help"><b>Hasil uji Development</b><p className="muted tiny">HTTP {testResult.http_status} · Status {testResult.status || '—'} · Ref {testResult.idtrx || '—'}</p><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{testResult.message || testResult.error || ''}</pre><p className="muted tiny">{testResult.note || ''}</p></div>}
    {inquiryResult && <div className="secret-help"><b>Hasil uji inquiry pascabayar</b><p className="muted tiny">HTTP {inquiryResult.http_status} · Status {inquiryResult.status || '—'} · Ref {inquiryResult.idtrx || '—'}</p>{inquiryResult.invoice && <p className="muted tiny">Pelanggan: {inquiryResult.invoice.customer_name || '—'} · Tagihan: {inquiryResult.invoice.total_amount ?? '—'} · Harga provider: {inquiryResult.invoice.provider_cost ?? '—'}</p>}<pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{inquiryResult.message || inquiryResult.error || ''}</pre><p className="muted tiny">{inquiryResult.note || ''}</p></div>}
    <p className="muted tiny">Uji koneksi memakai testing=true dan nomor uji resmi. Belum ada transaksi production yang diaktifkan.</p>
  </section>;
}
