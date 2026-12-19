import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';

type Props = { request: (path: string, options?: RequestInit) => Promise<any> };
type Product = { id: string; provider_sku: string; name: string; product_type: string };
const money = (v: any) => 'Rp ' + Number(v || 0).toLocaleString('id-ID');

export default function LiveTransactionTestPanel({ request }: Props) {
  const [products, setProducts] = useState<Product[]>([]);
  const [code, setCode] = useState('');
  const [destination, setDestination] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);
  async function load() {
    setBusy(true); setError('');
    try {
      const data = await request('/api/admin/test-transactions/options');
      setProducts((data.products || []).filter((p: Product) => String(p.product_type).toLowerCase() === 'postpaid'));
    } catch (e: any) { setError(e.message || 'Gagal memuat produk pascabayar.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { load(); }, []);
  const matchingProducts = useMemo(() => products.filter(p => !code || p.provider_sku.toLowerCase().includes(code.toLowerCase()) || p.name.toLowerCase().includes(code.toLowerCase())), [products, code]);
  async function inquiry() {
    setBusy(true); setError(''); setResult(null);
    try {
      const data = await request('/api/admin/test-transactions/pln-inquiry', { method: 'POST', body: JSON.stringify({ product_code: code.trim(), destination: destination.trim() }) });
      setResult(data);
      if (data.providerError) setError(data.providerError);
    } catch (e: any) { setError(e.message || 'Inquiry gagal diproses.'); }
    finally { setBusy(false); }
  }
  const parsed = result?.parsed;
  const status = parsed?.status || (result?.providerError ? 'error' : 'unknown');
  return <div className="panel">
    <div className="panel-head"><div><h3>Testing Live · PLN Pascabayar Inquiry</h3><p className="muted tiny">Cek nama pelanggan dan tagihan melalui Digiflazz Buyer API Production, mengikuti script PHP yang sudah berhasil.</p></div><span className="pill warn">LIVE · PRODUCTION</span></div>
    <div className="alert" style={{borderColor:'var(--border)',background:'var(--surface, #f3f6fb)'}}>Mode hanya inquiry / cek tagihan. Request memakai <b>jenis=5</b>. Tidak melakukan pembayaran, tidak membuat transaksi member, dan tidak memotong wallet.</div>
    <div className="form-grid">
      <label>Kode Produk PLN / SKU Digiflazz
        <input value={code} onChange={e => { setCode(e.target.value.toUpperCase()); setResult(null); }} placeholder="Masukkan kode produk PLN" list="pln-inquiry-skus" autoComplete="off"/>
        <datalist id="pln-inquiry-skus">{matchingProducts.slice(0,40).map(p => <option key={p.id} value={p.provider_sku}>{p.name}</option>)}</datalist>
      </label>
      <label>Nomor Meter / ID Pelanggan
        <input value={destination} onChange={e => { setDestination(e.target.value.replace(/[^0-9]/g, '').slice(0,30)); setResult(null); }} placeholder="Masukkan ID pelanggan PLN" inputMode="numeric" autoComplete="off"/>
      </label>
      <div style={{display:'flex',alignItems:'end',gap:8}}><button className="primary" disabled={busy || !code.trim() || !/^[0-9]{5,30}$/.test(destination)} onClick={inquiry}>{busy ? 'Memeriksa…' : 'Cek Nama & Tagihan PLN'}</button><button className="refresh-icon-button" type="button" disabled={busy} onClick={load} title="Muat ulang data pengujian transaksi" aria-label="Muat ulang data pengujian transaksi"><RefreshCw size={17}/></button></div>
    </div>
    {error && <div className="alert error">{error}</div>}
    {result && <div className="secret-help" style={{marginTop:18}}>
      <div className="panel-head"><b>Hasil Inquiry PLN Pascabayar</b><span className={'pill ' + (status === 'success' ? 'success' : status === 'failed' || status === 'error' ? 'danger' : 'warn')}>{String(status).toUpperCase()}</span></div>
      <div className="form-grid">
        <div><small className="muted">Nama pelanggan</small><b>{parsed?.customerName || '—'}</b></div>
        <div><small className="muted">ID pelanggan</small><b>{destination}</b></div>
        <div><small className="muted">Kode produk</small><b>{code}</b></div>
        <div><small className="muted">ID inquiry</small><b>{result.idrx || '—'}</b></div>
        <div><small className="muted">Tagihan</small><b>{parsed?.billAmount == null ? '—' : money(parsed.billAmount)}</b></div>
        <div><small className="muted">Biaya admin</small><b>{parsed?.adminFee == null ? '—' : money(parsed.adminFee)}</b></div>
        <div><small className="muted">Total tagihan</small><b>{parsed?.totalAmount == null ? '—' : money(parsed.totalAmount)}</b></div>
        <div><small className="muted">Harga provider</small><b>{parsed?.providerCost == null ? '—' : money(parsed.providerCost)}</b></div>
        <div><small className="muted">HTTP status</small><b>{result.httpStatus ?? '—'}</b></div>
        <div><small className="muted">Mode</small><b>{result.mode || '—'}</b></div>
      </div>
      <p><b>Pesan provider</b></p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',padding:12,borderRadius:8,background:'var(--surface, #f3f6fb)',maxHeight:220,overflow:'auto'}}>{parsed?.message || result.providerError || 'Tidak ada pesan provider.'}</pre>
      <p><b>Respons mentah Digiflazz</b></p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',padding:12,borderRadius:8,background:'var(--surface, #f3f6fb)',maxHeight:280,overflow:'auto'}}>{result.providerRaw || result.providerError || 'Tidak ada respons mentah.'}</pre>
      <p className="muted tiny">walletChanged={String(result.walletChanged)} · transactionCreated={String(result.transactionCreated)}. Inquiry bukan pembayaran.</p>
    </div>}
  </div>;
}
