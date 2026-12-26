import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ConfirmDialog from './ConfirmDialog';
import { RefreshCw, Pencil, Power, Trash2 } from 'lucide-react';

const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';
async function request(path: string, options: RequestInit = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const response = await fetch(API + path, {
    ...options, credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({ error: 'Respons server tidak valid' }));
  const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  if (!response.ok || data?.ok === false || data?.success === false) {
    const message = data.error || data.message || 'Permintaan gagal';
    if (mutating) window.dispatchEvent(new CustomEvent('ncpulsa:toast', { detail: { type: 'error', message } }));
    throw new Error(message);
  }
  if (mutating) window.dispatchEvent(new CustomEvent('ncpulsa:toast', { detail: { type: 'success', message: method === 'DELETE' ? 'Produk berhasil dihapus' : 'Perubahan produk berhasil disimpan' } }));
  return data;
}
const rupiah = (value: unknown) => 'Rp ' + Number(value || 0).toLocaleString('id-ID');

type PendingConfirm = { title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => void };

type Product = {
  id: string; provider_sku?: string; name: string; category_id: string; brand?: string;
  cost_price: number; selling_price: number; effective_selling_price?: number; effective_margin?: number; pricing_mode: string; status: string;
  product_type: string; requires_identity_verification?: number; is_promo?: number; last_synced_at?: string; provider_active?: number;
  availability_status?: 'normal' | 'gangguan' | 'stok_habis' | 'tidak_diketahui' | null;
  availability_message?: string | null; availability_checked_at?: string | null; availability_stock?: number | null;
};

export default function ProductPanel() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;
  const [statusFilter, setStatusFilter] = useState('all');
  const [availabilityFilter, setAvailabilityFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [message, setMessage] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [summary, setSummary] = useState<any>(null);
  const [editing, setEditing] = useState<Product | null>(null);
  const [editForm, setEditForm] = useState({ name: '', brand: '', cost_price: '', selling_price: '', pricing_mode: 'automatic', status: 'active', requires_identity_verification: false, is_promo: false });

  async function refresh() {
    setLoading(true); setMessage('');
    try {
      const [productPages, categoryData, credentials] = await Promise.all([
        (async () => {
          const all: Product[] = [];
          for (let offset = 0; offset < 10000; offset += 100) {
            const page = await request('/api/products?limit=100&offset=' + offset);
            const rows = page.items || [];
            all.push(...rows);
            if (rows.length < 100) break;
          }
          return all;
        })(),
        request('/api/categories?limit=100'),
        request('/api/provider/catalog/credentials')
      ]);
      setProducts(productPages);
      setCategories(categoryData.items || []);
      setConfigured(!!credentials.configured);
    } catch (e: any) { setMessage(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);
  // Keep the admin's health indicators in sync with the five-minute provider monitor.
  useEffect(() => {
    const timer = window.setInterval(() => { refresh().catch(() => undefined); }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  const categoryNames = useMemo(() => new Map(categories.map(c => [c.id, c.name])), [categories]);
  const categoryNumbers = useMemo(() => new Map(categories.map((c, i) => [c.id, i + 1])), [categories]);
  const productNumbers = useMemo(() => new Map(products.map((p, i) => [p.id, i + 1])), [products]);
  const visible = useMemo(() => products.filter(p => {
    const text = [p.name, p.provider_sku, p.brand, categoryNames.get(p.category_id)].join(' ').toLowerCase();
    return text.includes(query.toLowerCase()) &&
      (statusFilter === 'all' || p.status === statusFilter) &&
      (availabilityFilter === 'all' || (p.availability_status || 'tidak_diketahui') === availabilityFilter) &&
      (typeFilter === 'all' || p.product_type === typeFilter) &&
      (categoryFilter === 'all' || p.category_id === categoryFilter);
  }), [products, query, statusFilter, availabilityFilter, typeFilter, categoryFilter, categoryNames]);
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const pageProducts = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const rangeStart = visible.length ? (currentPage - 1) * pageSize + 1 : 0;
  const rangeEnd = Math.min(currentPage * pageSize, visible.length);
  useEffect(() => { setCurrentPage(1); }, [query, statusFilter, availabilityFilter, typeFilter, categoryFilter]);
  useEffect(() => { if (currentPage > pageCount) setCurrentPage(pageCount); }, [currentPage, pageCount]);
  const activeCount = products.filter(p => p.status === 'active').length;
  const healthCount = (status: string) => products.filter(p => (p.availability_status || 'tidak_diketahui') === status).length;
  const healthLabel = (status?: string | null) => status === 'normal' ? 'Normal' : status === 'gangguan' ? 'Gangguan' : status === 'stok_habis' ? 'Stok habis' : 'Belum diperiksa';
  const healthClass = (status?: string | null) => status === 'normal' ? 'is-active' : status === 'gangguan' || status === 'stok_habis' ? 'is-inactive' : '';
  const openEdit = (p: Product) => {
    setEditing(p);
    setEditForm({ name: p.name || '', brand: p.brand || '', cost_price: String(p.cost_price ?? 0),
      // Match the effective price shown in the product list; retain the stored base price when unchanged.
      selling_price: String(p.effective_selling_price ?? p.selling_price ?? 0), pricing_mode: p.pricing_mode || 'automatic', status: p.status || 'active', requires_identity_verification: Number(p.requires_identity_verification || 0) === 1, is_promo: Number(p.is_promo || 0) === 1 });
  };
  async function saveEdit() {
    if (!editing) return;
    setSaving(true); setMessage('');
    try {
      await request('/api/products/' + encodeURIComponent(editing.id), {
        method: 'PATCH',
        body: JSON.stringify({ name: editForm.name.trim(), brand: editForm.brand.trim(),
          cost_price: Number(editForm.cost_price),
          selling_price: editForm.selling_price === String(editing.effective_selling_price ?? editing.selling_price)
            ? Number(editing.selling_price) : Number(editForm.selling_price),
          pricing_mode: editForm.pricing_mode, status: editForm.status, requires_identity_verification: editForm.requires_identity_verification, is_promo: editForm.is_promo })
      });
      setEditing(null); setMessage('Perubahan produk berhasil disimpan.'); await refresh();
    } catch (e: any) { setMessage(e.message); }
    finally { setSaving(false); }
  }
  function toggleProductStatus(product: Product) {
    const next = product.status === 'active' ? 'inactive' : 'active';
    setPendingConfirm({
      title: next === 'active' ? 'Aktifkan produk' : 'Nonaktifkan produk',
      message: (next === 'active' ? 'Aktifkan ' : 'Nonaktifkan ') + 'produk "' + product.name + '"?',
      confirmLabel: next === 'active' ? 'Aktifkan' : 'Nonaktifkan',
      danger: next === 'inactive',
      onConfirm: () => { void applyProductStatus(product, next); }
    });
  }
  async function applyProductStatus(product: Product, next: string) {
    try {
      await request('/api/products/' + encodeURIComponent(product.id), {
        method: 'PATCH', body: JSON.stringify({ status: next })
      });
      setMessage('Status produk berhasil diperbarui.');
      await refresh();
    } catch (e: any) { setMessage(e.message); }
  }

  function setAllProductStatus(status: 'active' | 'inactive') {
    const label = status === 'active' ? 'mengaktifkan' : 'menonaktifkan';
    setPendingConfirm({
      title: status === 'active' ? 'Aktifkan semua produk' : 'Nonaktifkan semua produk',
      message: 'Yakin ' + label + ' SEMUA produk yang tersedia dari Digiflazz dan produk manual?',
      confirmLabel: status === 'active' ? 'Aktifkan semua' : 'Nonaktifkan semua',
      danger: status === 'inactive',
      onConfirm: () => { void applyAllProductStatus(status); }
    });
  }
  async function applyAllProductStatus(status: 'active' | 'inactive') {
    setBulkBusy(true); setMessage('');
    try {
      const result = await request('/api/products/bulk-status', { method: 'PATCH', body: JSON.stringify({ status }) });
      await refresh();
      setMessage((status === 'active' ? 'Berhasil mengaktifkan ' : 'Berhasil menonaktifkan ') + Number(result.affected || 0) + ' produk.');
    } catch (e: any) { setMessage(e.message); }
    finally { setBulkBusy(false); }
  }

  function deleteProduct(product: Product) {
    setPendingConfirm({
      title: 'Hapus produk',
      message: 'Hapus produk "' + product.name + '" secara permanen? Produk yang masih memiliki transaksi atau inquiry pascabayar akan dipertahankan.',
      confirmLabel: 'Hapus produk',
      danger: true,
      onConfirm: () => { void applyDeleteProduct(product); }
    });
  }
  async function applyDeleteProduct(product: Product) {
    setBulkBusy(true); setMessage('');
    try {
      await request('/api/products/' + encodeURIComponent(product.id), { method: 'DELETE' });
      await refresh(); setMessage('Produk berhasil dihapus.');
    } catch (e: any) { setMessage(e.message); }
    finally { setBulkBusy(false); }
  }

  function deleteAllProducts() {
    setPendingConfirm({
      title: 'Hapus semua produk',
      message: 'PERINGATAN: Hapus SEMUA produk dari database panel? Produk yang memiliki riwayat transaksi atau inquiry pascabayar akan dipertahankan agar histori tetap aman. Tindakan ini tidak dapat dibatalkan.',
      confirmLabel: 'Hapus semua produk',
      danger: true,
      onConfirm: () => { void applyDeleteAllProducts(); }
    });
  }
  async function applyDeleteAllProducts() {
    setBulkBusy(true); setMessage('');
    try {
      const result = await request('/api/products', { method: 'DELETE' });
      await refresh();
      setMessage('Hapus semua selesai: ' + Number(result.deleted || 0) + ' produk dihapus; ' + Number(result.protected || 0) + ' produk dipertahankan karena masih memiliki transaksi atau inquiry pascabayar.');
    } catch (e: any) { setMessage(e.message); }
    finally { setBulkBusy(false); }
  }

  function syncCatalog() {
    if (!configured) {
      setMessage('Kredensial katalog Production belum disimpan. Buka Pengaturan Provider untuk mengisinya terlebih dahulu.');
      return;
    }
    setPendingConfirm({
      title: 'Sinkronkan katalog Production',
      message: 'Sinkronkan katalog Production sekarang? Hanya daftar produk dan harga modal yang diperbarui. Tidak ada transaksi pembelian dan tidak ada pemotongan saldo.',
      confirmLabel: 'Sinkronkan katalog',
      onConfirm: () => { void applySyncCatalog(); }
    });
  }
  async function applySyncCatalog() {
    setSyncing(true); setMessage('Mengambil katalog Production…'); setSummary(null);
    try {
      const result = await request('/api/provider/catalog/sync', { method: 'POST', body: '{}' });
      setSummary(result.summary); setMessage('Katalog Production berhasil disinkronkan.'); await refresh();
    } catch (e: any) { setMessage(e.message); }
    finally { setSyncing(false); }
  }

  return <div className="panel">
    <div className="panel-head">
      <div><h3>Database Produk · Production</h3><p className="muted tiny">Data langsung dari Cloudflare D1, bukan daftar contoh atau mode testing.</p></div>
      <div className="heading-actions">
        <a className="mini-action" href="/katalog" target="_blank" rel="noreferrer">Lihat Katalog Publik</a>
        <button className="refresh-icon-button" type="button" disabled={loading || syncing} onClick={refresh} title="Muat ulang produk" aria-label="Muat ulang produk"><RefreshCw size={17} className={loading ? 'refresh-icon-spinning' : ''}/></button>
        <button className="primary" disabled={loading || syncing} onClick={syncCatalog}>{syncing ? 'Mengimpor…' : 'Impor Katalog Production'}</button>
      </div>
    </div>
    <div className="heading-actions" style={{ margin: '14px 0', flexWrap: 'wrap' }}>
      <button className="mini-action" disabled={loading || syncing || bulkBusy || products.length===0} onClick={() => setAllProductStatus('active')}>Aktifkan Semua</button>
      <button className="mini-action" disabled={loading || syncing || bulkBusy || products.length===0} onClick={() => setAllProductStatus('inactive')}>Nonaktifkan Semua</button>
      <button className="mini-action" disabled={loading || syncing || bulkBusy || products.length===0} onClick={deleteAllProducts}>{bulkBusy ? 'Memproses…' : 'Hapus Semua'}</button>
    </div>
    <div className="stat-grid">
      <div className="stat"><div className="stat-top"><span>Total produk</span></div><strong>{products.length}</strong><small>Database D1</small></div>
      <div className="stat"><div className="stat-top"><span>Produk aktif</span></div><strong>{activeCount}</strong><small>Status internal panel</small></div>
      <div className="stat"><div className="stat-top"><span>Gangguan</span></div><strong>{healthCount('gangguan')}</strong><small>Deteksi otomatis provider</small></div>
      <div className="stat"><div className="stat-top"><span>Stok habis</span></div><strong>{healthCount('stok_habis')}</strong><small>Tidak dapat dibeli member</small></div>
      <div className="stat"><div className="stat-top"><span>Normal</span></div><strong>{healthCount('normal')}</strong><small>Hasil pemeriksaan terakhir</small></div>
      <div className="stat"><div className="stat-top"><span>Mode katalog</span></div><strong>LIVE</strong><small>{configured ? 'Kredensial Production tersimpan' : 'Kredensial perlu diatur'}</small></div>
    </div>
    <div className="product-filters">
      <input aria-label="Cari produk" placeholder="Cari nama produk atau SKU…" value={query} onChange={e => setQuery(e.target.value)} />
      <select aria-label="Filter kategori" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}><option value="all">Semua kategori</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select aria-label="Filter status panel" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">Semua status panel</option><option value="active">Aktif</option><option value="inactive">Nonaktif</option></select>
      <select aria-label="Filter kesehatan provider" value={availabilityFilter} onChange={e => setAvailabilityFilter(e.target.value)}><option value="all">Semua kesehatan provider</option><option value="normal">Normal</option><option value="gangguan">Gangguan</option><option value="stok_habis">Stok habis</option><option value="tidak_diketahui">Belum diperiksa</option></select>
      <select aria-label="Filter tipe" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}><option value="all">Semua tipe</option><option value="prepaid">Prabayar</option><option value="postpaid">Pascabayar</option></select>
    </div>
    {message && <div className="alert">{message}</div>}
    {summary && <div className="secret-help"><b>Hasil impor Production</b><p className="muted tiny">Prabayar {summary.prepaid} · Pascabayar {summary.postpaid} · Baru {summary.inserted} · Diperbarui {summary.updated} · Nonaktif di Digiflazz {summary.inactive} · Dilewati {summary.skipped}</p></div>}
    <div className="product-results">
      {loading ? (
        <div className="center" role="status" aria-label="Memuat katalog"><span className="loading-spinner" /></div>
      ) : visible.length === 0 ? (
        <div className="empty">Belum ada produk yang cocok. Atur kredensial katalog Production di Pengaturan Provider, lalu impor katalog.</div>
      ) : (
        <div className="product-results-content">
          <div className="product-list-head"><b>Daftar Produk</b><span>Menampilkan {rangeStart}–{rangeEnd} dari {visible.length} produk</span></div>
          <div className="table-wrap product-table-wrap">
            <table>
              <thead><tr><th>ID Produk</th><th>Produk / SKU</th><th>ID Kategori</th><th>Kategori</th><th>Brand</th><th>Tipe</th><th>Harga modal</th><th>Harga jual</th><th>Margin</th><th>Kesehatan provider</th><th>Status panel</th><th>Aksi</th></tr></thead>
              <tbody>{pageProducts.map(p => <tr key={p.id}>
                <td>{productNumbers.get(p.id) || '—'}</td>
                <td><b>{p.name}</b><small style={{ display: 'block' }}>{p.provider_sku || 'SKU manual'}</small></td>
                <td>{categoryNumbers.get(p.category_id) ? `#${categoryNumbers.get(p.category_id)}` : '—'}</td>
                <td>{categoryNames.get(p.category_id) || '—'}</td>
                <td>{p.brand || '—'}</td>
                <td>{p.product_type === 'postpaid' ? 'Pascabayar' : 'Prabayar'}{Number(p.requires_identity_verification || 0) === 1 && <small style={{ display: 'block' }}>Khusus Premium</small>}</td>
                <td>{rupiah(p.cost_price)}</td>
                <td>{rupiah(p.effective_selling_price ?? p.selling_price)}<small style={{ display: 'block' }}>{p.pricing_mode === 'manual' ? 'Manual' : 'Efektif dari aturan harga'}</small></td>
                <td>{rupiah(p.effective_margin ?? (Number(p.selling_price) - Number(p.cost_price)))}</td>
                <td><span className={`pill ${healthClass(p.availability_status)}`}>{healthLabel(p.availability_status)}</span><small style={{ display: 'block' }}>{p.availability_checked_at ? 'Dicek ' + new Date(p.availability_checked_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}) : 'Belum ada pemeriksaan'}</small>{p.availability_message && <small style={{ display: 'block' }}>{p.availability_message}</small>}</td>
                <td><span className="pill">{p.status === 'active' ? 'Aktif' : 'Nonaktif'}</span></td>
                <td><div className="heading-actions product-row-actions"><button className="icon-action" type="button" disabled={bulkBusy} onClick={() => openEdit(p)} title="Edit produk" aria-label="Edit produk"><Pencil size={16}/></button><button className="icon-action" type="button" disabled={bulkBusy} onClick={() => toggleProductStatus(p)} title={p.status === 'active' ? 'Nonaktifkan produk' : 'Aktifkan produk'} aria-label={p.status === 'active' ? 'Nonaktifkan produk' : 'Aktifkan produk'}><Power size={16}/></button><button className="icon-action danger" type="button" disabled={bulkBusy} onClick={() => deleteProduct(p)} title="Hapus produk" aria-label="Hapus produk"><Trash2 size={16}/></button></div></td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className="product-cards">
            {pageProducts.map(p => (
              <article className="product-card" key={p.id}>
                <div className="product-card-top">
                  <div><span className="product-card-id">ID #{productNumbers.get(p.id) || '—'}</span><h4>{p.name}</h4><small>{p.provider_sku || 'SKU manual'}</small></div>
                  <span className={`product-status ${p.status === 'active' ? 'is-active' : 'is-inactive'}`}>{p.status === 'active' ? 'Aktif' : 'Nonaktif'}</span>
                </div>
                <div className="product-card-meta"><span>{categoryNames.get(p.category_id) || 'Tanpa kategori'}</span><span>{p.product_type === 'postpaid' ? 'Pascabayar' : 'Prabayar'}</span><span>Kondisi: {healthLabel(p.availability_status)}</span>{p.brand && <span>{p.brand}</span>}</div>
                <div className="product-card-prices">
                  <div><small>Harga modal</small><b>{rupiah(p.cost_price)}</b></div>
                  <div><small>Harga jual</small><b>{rupiah(p.effective_selling_price ?? p.selling_price)}</b></div>
                  <div><small>Margin</small><b>{rupiah(p.effective_margin ?? (Number(p.selling_price) - Number(p.cost_price)))}</b></div>
                </div>
                <div className="product-card-actions">
                  <button className="icon-action" type="button" disabled={bulkBusy} onClick={() => openEdit(p)} title="Edit produk" aria-label="Edit produk"><Pencil size={16}/></button>
                  <button className="icon-action" type="button" disabled={bulkBusy} onClick={() => toggleProductStatus(p)} title={p.status === 'active' ? 'Nonaktifkan produk' : 'Aktifkan produk'} aria-label={p.status === 'active' ? 'Nonaktifkan produk' : 'Aktifkan produk'}><Power size={16}/></button>
                  <button className="icon-action danger" type="button" disabled={bulkBusy} onClick={() => deleteProduct(p)} title="Hapus produk" aria-label="Hapus produk"><Trash2 size={16}/></button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
    {!loading && visible.length > 0 && <div className="product-pagination"><span>Halaman {currentPage} dari {pageCount}</span><div><button disabled={currentPage===1} onClick={()=>setCurrentPage(1)} aria-label="Halaman pertama">«</button><button disabled={currentPage===1} onClick={()=>setCurrentPage(v=>v-1)} aria-label="Sebelumnya">‹</button><button className="current">{currentPage}</button><button disabled={currentPage===pageCount} onClick={()=>setCurrentPage(v=>v+1)} aria-label="Berikutnya">›</button><button disabled={currentPage===pageCount} onClick={()=>setCurrentPage(pageCount)} aria-label="Halaman terakhir">»</button></div></div>}
    <p className="muted tiny">Menampilkan {rangeStart}–{rangeEnd} dari {visible.length} hasil filter ({products.length} produk total). Status kesehatan provider berasal dari pemantauan daftar harga Digiflazz dan diperbarui otomatis setiap lima menit setelah fitur produksi aktif. Status internal panel dan status provider ditampilkan terpisah.</p>
    {editing && createPortal(<div className="product-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !saving) setEditing(null); }}>
      <section className="product-modal" role="dialog" aria-modal="true" aria-labelledby="product-modal-title">
        <div className="product-modal-head"><div><h3 id="product-modal-title">Edit Produk</h3><p>Perbarui informasi produk tanpa meninggalkan daftar</p></div><button className="icon-btn" disabled={saving} onClick={() => setEditing(null)} aria-label="Tutup">×</button></div>
        <div className="product-modal-form">
          <label>SKU Provider (Digiflazz)<input value={editing.provider_sku || 'SKU tidak tersedia'} readOnly aria-readonly="true" /></label>
          <label>ID Produk Internal<input value={editing.id} readOnly aria-readonly="true" /></label>
          <label>Nama produk<input value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })}/></label>
          <label>Brand<input value={editForm.brand} onChange={e => setEditForm({ ...editForm, brand: e.target.value })}/></label>
          <label>Harga modal<input type="number" min="0" value={editForm.cost_price} onChange={e => setEditForm({ ...editForm, cost_price: e.target.value })}/></label>
          <label>Harga jual{editing.pricing_mode !== 'manual' ? ' (efektif)' : ''}<input type="number" min="0" value={editForm.selling_price} onChange={e => setEditForm({ ...editForm, selling_price: e.target.value })}/></label>
          <label>Mode harga<select value={editForm.pricing_mode} onChange={e => setEditForm({ ...editForm, pricing_mode: e.target.value })}><option value="automatic">Otomatis</option><option value="manual">Manual</option></select></label>
          <label>Status<select value={editForm.status} onChange={e => setEditForm({ ...editForm, status: e.target.value })}><option value="active">Aktif</option><option value="inactive">Nonaktif</option></select></label>
        </div>
        <label className="identity-verification-toggle"><input type="checkbox" checked={editForm.requires_identity_verification} onChange={e => setEditForm({ ...editForm, requires_identity_verification: e.target.checked })}/><span><strong>Wajib verifikasi identitas</strong><small>Khusus member Premium — aktifkan agar produk e-wallet ini hanya dapat dibeli setelah identitas diverifikasi.</small></span></label>
        <label className="identity-verification-toggle"><input type="checkbox" checked={editForm.is_promo} onChange={e => setEditForm({ ...editForm, is_promo: e.target.checked })}/><span><strong>Buat produk promo</strong><small>Tampilkan label PROMO pada produk yang sama di APK Member. Harga tidak berubah.</small></span></label>
        <div className="product-modal-actions"><button className="secondary" disabled={saving} onClick={() => setEditing(null)}>Batal</button><button className="primary" disabled={saving || !editForm.name.trim()} onClick={saveEdit}>{saving ? 'Menyimpan…' : 'Simpan perubahan'}</button></div>
      </section>
    </div>, document.body)}
    <ConfirmDialog
      open={!!pendingConfirm}
      title={pendingConfirm?.title || ''}
      message={pendingConfirm?.message || ''}
      confirmLabel={pendingConfirm?.confirmLabel || 'Konfirmasi'}
      danger={pendingConfirm?.danger}
      busy={bulkBusy || syncing}
      onCancel={() => setPendingConfirm(null)}
      onConfirm={() => {
        const action = pendingConfirm?.onConfirm;
        action?.();
        setPendingConfirm(null);
      }}
    />
  </div>;
}
