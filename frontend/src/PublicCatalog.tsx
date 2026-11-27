import { useEffect, useState } from 'react';

const PREVIEW_PAGE_HOST = 'fix-public-catalog-effective.ncpulsa-admin-panel.pages.dev';
const PREVIEW_API = 'https://fix-public-catalog-effective-prices-ncpulsa-api.ncpulsa.workers.dev';
const PRODUCTION_API = 'https://ncpulsa-api.ncpulsa.workers.dev';
const configuredApi = import.meta.env.VITE_API_BASE_URL;
const API = configuredApi || (window.location.hostname === PREVIEW_PAGE_HOST ? PREVIEW_API : PRODUCTION_API);
type Category = { name: string; slug: string };
type Product = { id: string; provider_sku?: string; name: string; brand?: string; selling_price: number; product_type: string; provider_stock?: number | null; provider_unlimited_stock?: number; category_name: string; category_slug: string };
const money = (value: number) => 'Rp ' + Number(value || 0).toLocaleString('id-ID');

export default function PublicCatalog() {
  const [items, setItems] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const limit = 50;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (search.trim()) params.set('search', search.trim());
    if (category) params.set('category', category);
    fetch(API + '/api/public/catalog?' + params.toString())
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Katalog gagal dimuat');
        return data;
      })
      .then(data => {
        if (active) {
          setItems(data.items || []);
          setCategories(data.categories || []);
          setTotal(Number(data.total || 0));
        }
      })
      .catch(e => { if (active) setError(e.message || 'Koneksi gagal'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search, category, offset]);

  function chooseCategory(value: string) {
    setCategory(value);
    setOffset(0);
  }

  return <main className="catalog-page">
    <style>{`
      .catalog-page{height:100vh;height:100dvh;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior-y:contain;-webkit-overflow-scrolling:touch;background:#f3f6fb;color:#18263d;font-family:Arial,Helvetica,sans-serif}
      .catalog-header{position:sticky;top:0;z-index:5;background:#0755a5;color:#fff;box-shadow:0 2px 9px #102b4a20}
      .catalog-header-inner{max-width:920px;margin:auto;padding:17px 16px 15px}
      .catalog-brand{display:flex;align-items:center;gap:10px}
      .catalog-logo{width:38px;height:38px;display:grid;place-items:center;border-radius:10px;background:#ffffff20;font-size:17px;font-weight:800}
      .catalog-brand-name{font-size:19px;font-weight:800;letter-spacing:.2px}
      .catalog-subtitle{font-size:11px;color:#d5e8ff;margin-top:3px}
      .catalog-content{max-width:920px;margin:0 auto;padding:15px 12px 32px}
      .catalog-tools{display:grid;grid-template-columns:minmax(0,1fr) minmax(135px,190px);gap:8px;margin-bottom:13px}
      .catalog-tools input,.catalog-tools select{width:100%;height:43px;min-width:0;border:1px solid #d7e0ec;border-radius:8px;background:#fff;color:#24364e;padding:0 12px;font-size:13px;outline:none}
      .catalog-tools input:focus,.catalog-tools select:focus{border-color:#3985d5;box-shadow:0 0 0 2px #3985d51a}
      .catalog-list-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 13px;background:#fff;border:1px solid #e1e8f1;border-bottom:0;border-radius:9px 9px 0 0}
      .catalog-list-head strong{font-size:14px;color:#1c2e48}
      .catalog-list-head span{font-size:11px;color:#718198}
      .catalog-list{background:#fff;border:1px solid #e1e8f1;border-radius:0 0 9px 9px;overflow:hidden}
      .catalog-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;padding:13px;border-bottom:1px solid #edf1f6}
      .catalog-row:last-child{border-bottom:0}
      .catalog-product-name{font-size:13px;line-height:1.4;font-weight:700;color:#20334e;overflow-wrap:anywhere}
      .catalog-product-meta{font-size:10px;color:#8190a4;margin-top:4px;line-height:1.4}
      .catalog-price{font-size:14px;font-weight:800;color:#075db8;text-align:right;white-space:nowrap}
      .catalog-stock{font-size:10px;color:#1b9867;text-align:right;margin-top:4px}
      .catalog-empty,.catalog-loading,.catalog-error{padding:28px 14px;text-align:center;font-size:12px;color:#74849a}
      .catalog-error{color:#b42332;background:#fff0f0}
      .catalog-pagination{display:flex;align-items:center;justify-content:center;gap:12px;margin:15px 0}
      .catalog-pagination button{height:36px;padding:0 14px;border:1px solid #d5dfec;border-radius:8px;background:#fff;color:#24405f;font-size:12px;font-weight:700}
      .catalog-pagination button:disabled{opacity:.4}
      .catalog-pagination span{font-size:11px;color:#6d7d93}
      .catalog-footer{text-align:center;color:#96a2b2;font-size:10px;padding:10px 0 5px}
      @media(max-width:520px){.catalog-header-inner{padding:14px 13px}.catalog-content{padding:12px 9px 25px}.catalog-tools{grid-template-columns:1fr;gap:7px}.catalog-tools input,.catalog-tools select{height:42px}.catalog-row{padding:12px 10px;gap:8px}.catalog-product-name{font-size:12px}.catalog-price{font-size:13px}.catalog-list-head{padding:11px 10px}}
    `}</style>
    <header className="catalog-header">
      <div className="catalog-header-inner">
        <div className="catalog-brand">
          <div className="catalog-logo">N</div>
          <div><div className="catalog-brand-name">NcPulsa</div><div className="catalog-subtitle">Daftar produk dan harga terbaru</div></div>
        </div>
      </div>
    </header>
    <section className="catalog-content">
      <div className="catalog-tools">
        <input aria-label="Cari produk" placeholder="Cari nama produk atau kode…" value={search} onChange={e => { setSearch(e.target.value); setOffset(0); }} />
        <select aria-label="Pilih kategori" value={category} onChange={e => chooseCategory(e.target.value)}>
          <option value="">Semua kategori</option>
          {categories.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
      </div>
      <div className="catalog-list-head"><strong>Daftar Harga Produk</strong><span>{total.toLocaleString('id-ID')} produk</span></div>
      <div className="catalog-list">
        {error ? <div className="catalog-error" role="alert">{error}</div> :
          loading ? <div className="catalog-loading">Memuat daftar produk…</div> :
          items.length === 0 ? <div className="catalog-empty">Produk tidak ditemukan.</div> :
          items.map(p => <article className="catalog-row" key={p.id}>
            <div>
              <div className="catalog-product-name">{p.name}</div>
              <div className="catalog-product-meta">{p.provider_sku || 'Produk NcPulsa'} · {p.category_name}{p.brand ? ' · ' + p.brand : ''}</div>
              <div className="catalog-product-meta">{p.product_type === 'postpaid' ? 'Pascabayar' : 'Prabayar'}</div>
            </div>
            <div>
              <div className="catalog-price">{money(p.selling_price)}</div>
              <div className="catalog-stock">{p.provider_unlimited_stock === 1 || Number(p.provider_stock || 0) > 0 ? 'Tersedia' : 'Stok terbatas'}</div>
            </div>
          </article>)}
      </div>
      <div className="catalog-pagination">
        <button disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - limit))}>Sebelumnya</button>
        <span>{total ? Math.floor(offset / limit) + 1 : 0} / {Math.max(1, Math.ceil(total / limit))}</span>
        <button disabled={offset + limit >= total || loading} onClick={() => setOffset(offset + limit)}>Berikutnya</button>
      </div>
      <div className="catalog-footer">© {new Date().getFullYear()} NcPulsa</div>
    </section>
  </main>;
}
