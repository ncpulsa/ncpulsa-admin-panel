import { useEffect, useState } from 'react';

const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';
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
    setLoading(true); setError('');
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (search.trim()) params.set('search', search.trim());
    if (category) params.set('category', category);
    fetch(API + '/api/public/catalog?' + params.toString())
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Katalog gagal dimuat');
        return data;
      })
      .then(data => { if (active) { setItems(data.items || []); setCategories(data.categories || []); setTotal(Number(data.total || 0)); } })
      .catch(e => { if (active) setError(e.message || 'Koneksi gagal'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search, category, offset]);

  function chooseCategory(value: string) { setCategory(value); setOffset(0); }
  return <main style={{ minHeight: '100vh', background: '#f4f7fb', color: '#172033', fontFamily: 'Inter,system-ui,sans-serif' }}>
    <header style={{ background: '#0b4f9c', color: '#fff', padding: '24px max(18px, calc((100% - 1120px)/2))' }}>
      <div style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div><div style={{ fontSize: 12, letterSpacing: 2, opacity: .8 }}>KATALOG PRODUK RESMI</div><h1 style={{ margin: '6px 0', fontSize: 28 }}>NcPulsa</h1><div style={{ opacity: .85, fontSize: 14 }}>Daftar produk dan harga jual yang tersedia</div></div>
        <a href="/" style={{ color: '#fff', border: '1px solid #ffffff88', borderRadius: 10, padding: '9px 14px', textDecoration: 'none', fontSize: 13 }}>Panel Admin</a>
      </div>
    </header>
    <section style={{ maxWidth: 1120, margin: '0 auto', padding: '22px 16px 48px' }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
        <input aria-label="Cari produk" placeholder="Cari nama produk, kode, atau operator…" value={search} onChange={e => { setSearch(e.target.value); setOffset(0); }} style={{ flex: '1 1 260px', minWidth: 0, padding: 13, border: '1px solid #d5deea', borderRadius: 10, background: '#fff', fontSize: 14 }} />
        <select aria-label="Pilih kategori" value={category} onChange={e => chooseCategory(e.target.value)} style={{ flex: '0 1 220px', padding: 13, border: '1px solid #d5deea', borderRadius: 10, background: '#fff', fontSize: 14 }}>
          <option value="">Semua kategori</option>{categories.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 12 }}><b>Daftar Produk</b><span style={{ color: '#64748b', fontSize: 13 }}>{total.toLocaleString('id-ID')} produk</span></div>
      {error && <div role="alert" style={{ padding: 14, background: '#fee2e2', borderRadius: 10, color: '#991b1b' }}>{error}</div>}
      {loading ? <div style={{ padding: 36, textAlign: 'center', color: '#64748b' }}>Memuat daftar produk…</div> :
        items.length === 0 ? <div style={{ padding: 36, textAlign: 'center', background: '#fff', borderRadius: 12, color: '#64748b' }}>Belum ada produk yang dipublikasikan.</div> :
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,260px),1fr))', gap: 12 }}>
          {items.map(p => <article key={p.id} style={{ background: '#fff', border: '1px solid #e1e8f0', borderRadius: 12, padding: 15, boxShadow: '0 2px 8px #14213d08' }}>
            <div style={{ color: '#64748b', fontSize: 11, marginBottom: 7 }}>{p.category_name} · {p.product_type === 'postpaid' ? 'Pascabayar' : 'Prabayar'}</div>
            <b style={{ display: 'block', fontSize: 15, lineHeight: 1.4 }}>{p.name}</b>
            <div style={{ color: '#64748b', fontSize: 12, marginTop: 5 }}>{p.provider_sku || 'Produk NcPulsa'}{p.brand ? ' · ' + p.brand : ''}</div>
            <div style={{ color: '#0b4f9c', fontWeight: 800, fontSize: 19, marginTop: 14 }}>{money(p.selling_price)}</div>
            <div style={{ color: '#64748b', fontSize: 11, marginTop: 6 }}>{p.provider_unlimited_stock === 1 ? 'Status: Tersedia' : 'Stok: ' + Number(p.provider_stock || 0)}</div>
          </article>)}
        </div>}
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 22 }}>
        <button disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - limit))} style={{ padding: '9px 16px', border: '1px solid #cbd5e1', borderRadius: 9, background: '#fff' }}>Sebelumnya</button>
        <span style={{ fontSize: 13, color: '#64748b' }}>{total ? Math.floor(offset / limit) + 1 : 0} / {Math.max(1, Math.ceil(total / limit))}</span>
        <button disabled={offset + limit >= total || loading} onClick={() => setOffset(offset + limit)} style={{ padding: '9px 16px', border: '1px solid #cbd5e1', borderRadius: 9, background: '#fff' }}>Berikutnya</button>
      </div>
      <footer style={{ textAlign: 'center', color: '#94a3b8', fontSize: 12, marginTop: 36 }}>© {new Date().getFullYear()} NcPulsa · Katalog harga publik</footer>
    </section>
  </main>;
}
