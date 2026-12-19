import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';

type Props = { request: (path: string, options?: RequestInit) => Promise<any> };
type Transaction = {
  id: string; username: string; product_name: string; provider_sku: string | null;
  provider_ref: string; destination: string; cost_price: number; selling_price: number;
  profit: number; status: 'pending' | 'success' | 'failed'; serial_number: string | null;
  provider_message: string | null; created_at: string; updated_at: string;
};
const money = (value: number) => 'Rp ' + Number(value || 0).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',timeZone:'Asia/Jakarta'});
const stamp = (value: string) => value ? new Date(value).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',timeZone:'Asia/Jakarta'}) : '—';

export default function TransactionPanel({ request }: Props) {
  const [rows, setRows] = useState<Transaction[]>([]);
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Transaction | null>(null);
  const [copyNotice, setCopyNotice] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmAction, setConfirmAction] = useState<null | {title:string;message:string;label:string;danger?:boolean;action:'success'|'cancel'}>(null);
  const limit = 10;

  async function refresh(nextOffset = offset) {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ limit: String(limit), offset: String(nextOffset) });
      if (status) params.set('status', status);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const data = await request('/api/transactions?' + params.toString());
      setRows(data.items || []); setTotal(Number(data.total || 0)); setOffset(nextOffset);
      setSelected(current => current ? (data.items || []).find((row: Transaction) => row.id === current.id) || null : null);
    } catch (e: any) { setError(e.message || 'Gagal memuat transaksi'); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(0); }, []);
  useEffect(() => {
    const lastPageOffset = Math.max(0, Math.ceil(total / limit) - 1) * limit;
    if (offset > lastPageOffset) void refresh(lastPageOffset);
  }, [total, offset]);

  async function transactionAction(action: 'recheck' | 'success' | 'cancel') {
    if (!selected || actionBusy) return;
    if (action === 'success' || action === 'cancel') {
      setConfirmAction({title:action==='success'?'Sukseskan transaksi secara manual':'Batalkan transaksi',message:action==='success'?'Pastikan produk benar-benar sudah terkirim sebelum menandai transaksi sebagai sukses.':'Transaksi akan dibatalkan dan saldo member akan dikembalikan.',label:action==='success'?'Tandai sukses':'Batalkan transaksi',danger:action==='cancel',action});
      return;
    }
    await applyTransactionAction(action);
  }

  async function applyTransactionAction(action: 'recheck' | 'success' | 'cancel') {
    if (!selected || actionBusy) return;
    setActionBusy(true); setError(''); setNotice('');
    try {
      if (action === 'recheck') {
        const result = await request('/api/transactions/' + encodeURIComponent(selected.id) + '/recheck', { method: 'POST' });
        setNotice(result.message || 'Status Digiflazz berhasil diperiksa.');
      } else {
        const result = await request('/api/transactions/' + encodeURIComponent(selected.id) + '/decision', { method: 'POST', body: JSON.stringify({ status: action === 'success' ? 'success' : 'failed' }) });
        setNotice(result.message || 'Status transaksi diperbarui.');
      }
      await refresh(offset);
    } catch (e: any) { setError(e.message || 'Tindakan transaksi gagal'); }
    finally { setActionBusy(false); }
  }

  function applyFilter() { setSelected(null); refresh(0); }
  function changePage(next: number) { if (next >= 0 && next < total) refresh(next); }

  return <div className="panel">
    <div className="panel-head">
      <div><h3>Riwayat Transaksi</h3><p className="muted tiny">Detail status, nomor tujuan, SKU provider, harga modal, harga jual, dan pesan Digiflazz API.</p></div>
      <button className="refresh-icon-button" type="button" onClick={() => refresh()} disabled={loading} title="Muat ulang transaksi" aria-label="Muat ulang transaksi"><RefreshCw size={17} className={loading ? 'refresh-icon-spinning' : ''}/></button>
    </div>
    <div className="form-grid">
      <label>Status transaksi<select value={status} onChange={e => setStatus(e.target.value)}><option value="">Semua status</option><option value="pending">Menunggu</option><option value="success">Berhasil</option><option value="failed">Gagal</option></select></label>
      <label>Dari tanggal<input type="date" value={from} onChange={e => setFrom(e.target.value)}/></label>
      <label>Sampai tanggal<input type="date" value={to} onChange={e => setTo(e.target.value)}/></label>
      <div style={{display:'flex',alignItems:'end',gap:8}}><button className="primary" onClick={applyFilter} disabled={loading}>Terapkan filter</button><button className="mini-action" onClick={() => {setStatus('');setFrom('');setTo('');setSelected(null);setTimeout(() => refresh(0), 0);}} disabled={loading}>Reset</button></div>
    </div>
    <div className="heading-actions" style={{margin:'14px 0'}}><span className="pill">{total.toLocaleString('id-ID',{timeZone:'Asia/Jakarta',timeZone:'Asia/Jakarta'})} transaksi</span><span className="muted tiny">Menampilkan {rows.length ? offset + 1 : 0}–{offset + rows.length} dari {total}</span></div>
    {error && <div className="alert error">{error}</div>}
    {notice && <div className="alert success">{notice}</div>}
    {loading ? <div className="center" role="status" aria-label="Memuat transaksi"><span className="loading-spinner" /></div> : !rows.length ? <div className="empty">Belum ada transaksi pada filter ini.</div> :
      <div className="table-wrap"><table><thead><tr><th>ID transaksi</th><th>Waktu</th><th>Member</th><th>Produk</th><th>Tujuan</th><th>Harga jual</th><th>Status</th><th>Detail</th></tr></thead><tbody>
        {rows.map(row => <tr key={row.id}>
          <td><b>{row.provider_ref}</b></td><td>{stamp(row.created_at)}</td><td>{row.username}</td><td>{row.product_name}<small className="muted" style={{display:'block'}}>{row.provider_sku || 'SKU —'}</small></td>
          <td>{row.destination}</td><td>{money(row.selling_price)}</td>
          <td><span className={'pill ' + (row.status === 'success' ? 'success' : row.status === 'failed' ? 'danger' : 'warn')}>{row.status === 'success' ? 'Berhasil' : row.status === 'failed' ? 'Gagal' : 'Menunggu'}</span></td>
          <td><button className="mini-action" onClick={() => {setCopyNotice('');setSelected(selected?.id === row.id ? null : row);}}>{selected?.id === row.id ? 'Tutup' : 'Lihat'}</button></td>
        </tr>)}
      </tbody></table></div>}
    <div className="heading-actions" style={{justifyContent:'space-between',marginTop:14}}>
      <button className="mini-action" disabled={loading || offset <= 0} onClick={() => changePage(Math.max(0, offset - limit))}>Sebelumnya</button>
      <span className="muted tiny">Halaman {Math.floor(offset / limit) + 1} / {Math.max(1, Math.ceil(total / limit))}</span>
      <button className="mini-action" disabled={loading || offset + limit >= total} onClick={() => changePage(offset + limit)}>Berikutnya</button>
    </div>
    {selected && <div className="transaction-detail-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!actionBusy)setSelected(null);}}>
      <section className="transaction-detail-modal" role="dialog" aria-modal="true" aria-labelledby="transaction-detail-title">
        <div className="transaction-detail-head">
          <div><h3 id="transaction-detail-title">Detail transaksi</h3><p>{selected.provider_ref}</p></div>
          <div className="transaction-detail-head-actions"><span className={'pill '+(selected.status==='success'?'success':selected.status==='failed'?'danger':'warn')}>{selected.status==='success'?'Transaksi sukses':selected.status==='failed'?'Transaksi gagal':'Menunggu'}</span><button className="icon-btn" aria-label="Tutup detail" onClick={()=>setSelected(null)}>×</button></div>
        </div>
        <div className="transaction-detail-grid">
          <div><small>Referensi provider</small><b>{selected.provider_ref}</b></div>
          <div><small>Harga modal</small><b>{money(selected.cost_price)}</b></div>
          <div><small>Harga jual</small><b>{money(selected.selling_price)}</b></div>
          <div><small>Keuntungan</small><b>{money(selected.profit)}</b></div>
          <div className="serial-detail"><small>Serial number</small><b>{selected.serial_number || 'Belum tersedia'}</b></div>
          <div><small>Terakhir diperbarui</small><b>{stamp(selected.updated_at)}</b></div>
        </div>
        <div className="transaction-provider-message"><small>Pesan provider</small><p>{selected.provider_message || 'Belum ada pesan dari provider.'}</p></div>
        <div className="transaction-detail-actions">
          <button className="secondary" onClick={async()=>{const value=['Produk: '+selected.product_name,'Nomor tujuan: '+selected.destination,'Harga: '+money(selected.selling_price),'Serial number: '+(selected.serial_number||'Belum tersedia'),'Status: '+(selected.status==='success'?'Transaksi sukses':selected.status==='failed'?'Transaksi gagal':'Menunggu')].join('\n');try{await navigator.clipboard.writeText(value);setCopyNotice('Detail transaksi berhasil disalin.');}catch{setCopyNotice('Tidak dapat menyalin otomatis. Izinkan akses clipboard pada browser.');}}}>Salin Info Member</button>
          <button className="mini-action" onClick={()=>setSelected(null)}>Tutup</button>
        </div>
        {copyNotice&&<p className="transaction-copy-notice" role="status">{copyNotice}</p>}
        {selected.status === 'pending' && <>
          <p className="muted tiny">Cek Status mengirim permintaan dengan ref_id transaksi yang sama. Minimal jeda 1 menit; transaksi di atas 90 hari tidak dapat dicek ulang. Sukseskan atau Batalkan hanya jika sudah dipastikan secara manual.</p>
          <div className="heading-actions" style={{marginTop:12,flexWrap:'wrap'}}>
            <button className="mini-action" disabled={actionBusy} onClick={() => transactionAction('recheck')}>{actionBusy ? 'Memproses…' : 'Cek Status Digiflazz'}</button>
            <button className="mini-action approve" disabled={actionBusy} onClick={() => transactionAction('success')}>Sukseskan</button>
            <button className="mini-action reject" disabled={actionBusy} onClick={() => transactionAction('cancel')}>Batalkan</button>
          </div>
        </>}
      </section>
    </div>}
    <ConfirmDialog open={!!confirmAction} title={confirmAction?.title||''} message={confirmAction?.message||''} confirmLabel={confirmAction?.label||'Konfirmasi'} danger={confirmAction?.danger} busy={actionBusy} onCancel={()=>setConfirmAction(null)} onConfirm={()=>{const action=confirmAction?.action;setConfirmAction(null);if(action)void applyTransactionAction(action);}} />
  </div>;
}
