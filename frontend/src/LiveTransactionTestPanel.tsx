import { useEffect, useMemo, useState } from 'react';

type Props = { request: (path: string, options?: RequestInit) => Promise<any> };
type Member = { id: string; username: string; name: string; balance: number };
type Product = { id: string; provider_sku: string; name: string; brand?: string; cost_price: number; selling_price: number; product_type: string };
const money = (v: any) => 'Rp ' + Number(v || 0).toLocaleString('id-ID');

export default function LiveTransactionTestPanel({ request }: Props) {
  const [members, setMembers] = useState<Member[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [memberId, setMemberId] = useState('');
  const [code, setCode] = useState('');
  const [destination, setDestination] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function load() {
    setBusy(true); setError('');
    try {
      const data = await request('/api/admin/test-transactions/options');
      setMembers(data.members || []); setProducts(data.products || []);
      if (!memberId && data.members?.length) setMemberId(data.members[0].id);
    } catch (e: any) { setError(e.message || 'Gagal memuat member dan produk.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { load(); }, []);
  const selectedMember = members.find(m => m.id === memberId);
  const matchingProducts = useMemo(() => products.filter(p => !code || p.provider_sku.toLowerCase().includes(code.toLowerCase()) || p.name.toLowerCase().includes(code.toLowerCase())), [products, code]);

  async function calculate() {
    setBusy(true); setError(''); setResult(null); setPreview(null);
    try {
      const data = await request('/api/admin/test-transactions/preview', { method: 'POST', body: JSON.stringify({ member_id: memberId, product_code: code.trim() }) });
      setPreview(data);
    } catch (e: any) { setError(e.message || 'Gagal memeriksa produk.'); }
    finally { setBusy(false); }
  }
  async function submit() {
    setConfirmOpen(false); setBusy(true); setError('');
    try {
      const data = await request('/api/admin/test-transactions/submit', { method: 'POST', body: JSON.stringify({ member_id: memberId, product_code: code.trim(), destination: destination.trim(), confirm: true, request_id: requestId }) });
      setResult(data);
    } catch (e: any) {
      setError((e.message || 'Request gagal/timeout.') + ' Jika request sempat terkirim, jangan buat ID pengujian baru atau mengirim ulang transaksi. Periksa riwayat transaksi terlebih dahulu.');
    } finally { setBusy(false); }
  }
  function newTest() {
    setResult(null); setPreview(null); setError(''); setRequestId(crypto.randomUUID());
  }
  const status = result?.transaction?.status || result?.diagnostics?.providerStatus || '—';

  return <div className="panel">
    <div className="panel-head"><div><h3>Testing Transaksi Live · Otomax Production</h3><p className="muted tiny">Memakai alur transaksi normal, wallet member terpilih, nomor ID berurutan, dan catatan transaksi di D1.</p></div><span className="pill warn">LIVE · PRODUCTION</span></div>
    <div className="alert error">PERHATIAN: tombol kirim akan melakukan pembelian sungguhan. Harga jual dipotong dari wallet member. Jangan gunakan produk/nomor pelanggan tanpa izin.</div>
    <div className="form-grid">
      <label>Member yang ditagih
        <select value={memberId} onChange={e => { setMemberId(e.target.value); setPreview(null); }}>
          <option value="">Pilih member</option>{members.map(m => <option key={m.id} value={m.id}>{m.username} · {m.name || '—'} · Wallet {money(m.balance)}</option>)}
        </select>
      </label>
      <label>Kode Produk / SKU Otomax
        <input value={code} onChange={e => { setCode(e.target.value.toUpperCase()); setPreview(null); }} placeholder="Contoh: PULSA10" list="live-test-skus" autoComplete="off"/>
        <datalist id="live-test-skus">{matchingProducts.slice(0,30).map(p => <option key={p.id} value={p.provider_sku}>{p.name}</option>)}</datalist>
      </label>
      <label>Nomor Tujuan
        <input value={destination} onChange={e => setDestination(e.target.value)} placeholder="Masukkan nomor HP / ID pelanggan" inputMode="tel" autoComplete="off"/>
      </label>
      <div style={{display:'flex',alignItems:'end',gap:8}}><button className="primary" disabled={busy || !memberId || !code.trim()} onClick={calculate}>{busy ? 'Memeriksa…' : 'Cek Produk & Harga'}</button><button className="mini-action" disabled={busy} onClick={load}>Muat ulang</button></div>
    </div>
    {selectedMember && <p className="muted tiny">Saldo wallet saat daftar dimuat: <b>{money(selectedMember.balance)}</b>. Saldo terbaru diperiksa lagi server sebelum transaksi.</p>}
    {preview && <div className="secret-help">
      <b>Preview transaksi (belum dikirim)</b>
      <div className="form-grid">
        <div><small className="muted">Produk</small><b>{preview.product?.name}</b></div>
        <div><small className="muted">SKU</small><b>{preview.product?.code}</b></div>
        <div><small className="muted">Harga modal</small><b>{money(preview.cost)}</b></div>
        <div><small className="muted">Harga jual / potongan wallet</small><b>{money(preview.selling)}</b></div>
        <div><small className="muted">Margin</small><b>{money(preview.profit)}</b></div>
        <div><small className="muted">Saldo wallet</small><b>{money(preview.balance)}</b></div>
      </div>
      <p className={preview.sufficient ? 'green' : 'error'}>{preview.sufficient ? 'Saldo mencukupi.' : 'Saldo member tidak mencukupi.'}</p>
      <p className="muted tiny">Mode: {preview.mode}. Preview tidak menghubungi provider dan tidak memotong saldo.</p>
      <button className="primary" disabled={!preview.sufficient || !destination.trim() || destination.trim().length < 5 || busy} onClick={() => setConfirmOpen(true)}>Kirim Transaksi Live</button>
    </div>}
    {error && <div className="alert error">{error}</div>}
    {confirmOpen && <div className="secret-help" role="dialog" aria-modal="true">
      <div className="panel-head"><b>Konfirmasi pembelian sungguhan</b><button className="mini-action" onClick={() => setConfirmOpen(false)}>Batal</button></div>
      <p>Anda akan mengirim SKU <b>{code}</b> ke nomor <b>{destination}</b> atas member <b>{selectedMember?.username}</b>.</p>
      <p>Wallet akan dipotong sebesar <b>{money(preview?.selling)}</b>. Provider yang digunakan adalah Otomax Production.</p>
      <div className="heading-actions"><button className="primary" disabled={busy} onClick={submit}>Ya, Kirim Sekarang</button><button className="mini-action" onClick={() => setConfirmOpen(false)}>Jangan Kirim</button></div>
    </div>}
    {result && <div className="secret-help" style={{marginTop:18}}>
      <div className="panel-head"><b>Jendela Hasil Testing</b><span className={'pill ' + (status === 'success' ? 'success' : status === 'failed' ? 'danger' : 'warn')}>{String(status).toUpperCase()}</span></div>
      <div className="form-grid">
        <div><small className="muted">ID transaksi provider</small><b>{result.transaction?.provider_ref || result.diagnostics?.transactionId || '—'}</b></div>
        <div><small className="muted">Status transaksi</small><b>{result.transaction?.status || '—'}</b></div>
        <div><small className="muted">HTTP status relay/provider</small><b>{result.diagnostics?.httpStatus ?? '—'}</b></div>
        <div><small className="muted">Tahap diagnosis</small><b>{result.diagnostics?.stage || '—'}</b></div>
        <div><small className="muted">Status relay</small><b>{result.diagnostics?.relayRequest || '—'}</b></div>
        <div><small className="muted">Saldo wallet setelah proses</small><b>{money(result.diagnostics?.walletBalanceAfter)}</b></div>
      </div>
      <p><b>Pesan provider tersimpan</b></p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',padding:12,borderRadius:8,background:'var(--surface, #f3f6fb)',maxHeight:220,overflow:'auto'}}>{result.transaction?.provider_message || 'Belum ada pesan provider.'}</pre>
      <p><b>Respons mentah provider</b></p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',padding:12,borderRadius:8,background:'var(--surface, #f3f6fb)',maxHeight:280,overflow:'auto'}}>{result.diagnostics?.providerRaw || result.diagnostics?.relayError || 'Tidak ada respons mentah.'}</pre>
      <p className="muted tiny">Jika status pending/unknown atau terjadi timeout, jangan kirim ulang. Gunakan ID transaksi di atas untuk pemeriksaan pada Riwayat Transaksi.</p>
      {(status === 'success' || status === 'failed') ? <button className="mini-action" onClick={newTest}>Siapkan pengujian baru (ID baru)</button> : <p className="error tiny">Tombol pengujian baru dikunci karena status belum final. Selesaikan rekonsiliasi transaksi ini terlebih dahulu.</p>}
    </div>}
  </div>;
}
