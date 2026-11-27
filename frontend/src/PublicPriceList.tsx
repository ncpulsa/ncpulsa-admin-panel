import { useEffect, useMemo, useState } from 'react';

const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';
type PublicProduct = { id: string; name: string; brand: string; price: number; type: string };
type PublicCategory = { id: string; name: string; slug: string; products: PublicProduct[] };
const rupiah = (value: number) => 'Rp ' + Number(value || 0).toLocaleString('id-ID');

export default function PublicPriceList() {
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    fetch(API + '/api/public/catalog', { headers: { Accept: 'application/json' } })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Gagal memuat daftar harga.');
        return data;
      })
      .then(data => { if (alive) setCategories(data.categories || []); })
      .catch(e => { if (alive) setError(e.message || 'Koneksi katalog gagal.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  const visible = useMemo(() => categories
    .filter(category => selected === 'all' || category.id === selected)
    .map(category => ({ ...category, products: category.products.filter(product =>
      [product.name, product.brand, product.type].join(' ').toLowerCase().includes(query.toLowerCase())
    ) }))
    .filter(category => category.products.length > 0), [categories, selected, query]);
  const total = categories.reduce((sum, category) => sum + category.products.length, 0);
  return <main className="public-price-page">
    <header className="public-price-header">
      <div className="public-price-brand"><span className="public-price-mark">N</span><div><b>NcPulsa</b><small>DAFTAR HARGA PRODUK</small></div></div>
      <span className="public-price-live">KATALOG PUBLIK</span>
    </header>
    <section className="public-price-intro">
      <p className="public-price-eyebrow">KATALOG PRODUK NCPULSA</p>
      <h1>Daftar Harga</h1>
      <p>Lihat produk dan harga jual yang tersedia di NcPulsa.</p>
      <div className="public-price-stats"><b>{total.toLocaleString('id-ID')} produk</b><span>{categories.length} kategori</span></div>
    </section>
    <section className="public-price-content">
      <div className="public-price-controls">
        <input aria-label="Cari produk" placeholder="Cari nama produk atau operator…" value={query} onChange={e => setQuery(e.target.value)} />
        <select aria-label="Pilih kategori" value={selected} onChange={e => setSelected(e.target.value)}>
          <option value="all">Semua kategori</option>
          {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </div>
      {loading ? <div className="public-price-empty">Memuat daftar harga…</div> :
       error ? <div className="public-price-empty">{error}</div> :
       visible.length === 0 ? <div className="public-price-empty">Produk tidak ditemukan atau belum dipublikasikan.</div> :
       visible.map(category => <section className="public-price-category" key={category.id}>
         <div className="public-price-category-head"><h2>{category.name}</h2><span>{category.products.length} produk</span></div>
         <div className="public-price-table">
           {category.products.map(product => <article className="public-price-row" key={product.id}>
             <div><b>{product.name}</b><small>{product.brand || category.name} · {product.type}</small></div>
             <strong>{rupiah(product.price)}</strong>
           </article>)}
         </div>
       </section>)}
    </section>
    <footer className="public-price-footer">© {new Date().getFullYear()} NcPulsa · Informasi harga dapat berubah sewaktu-waktu.</footer>
  </main>;
}
