import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';

type Props = { kind: 'categories' | 'members'; request: (path: string, options?: RequestInit) => Promise<any>; isSuperAdmin?: boolean };
type Row = Record<string, any>;
type PendingConfirm = { title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => void };

export default function AdminManagementPanel({ kind, request, isSuperAdmin = false }: Props) {
  const isCategory = kind === 'categories';
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<any>({});
  const [newPassword, setNewPassword] = useState('');
  const [passwordTarget, setPasswordTarget] = useState<Row | null>(null);
  const [balanceTarget, setBalanceTarget] = useState<Row | null>(null);
  const [balanceDirection, setBalanceDirection] = useState<'credit' | 'debit'>('credit');
  const [balanceAmount, setBalanceAmount] = useState('');
  const [balanceReason, setBalanceReason] = useState('');
  const [balanceSaving, setBalanceSaving] = useState(false);
  const [pinSavingId, setPinSavingId] = useState('');
  const [deleteSavingId, setDeleteSavingId] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [openActionId, setOpenActionId] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      const all: Row[] = [];
      for (let offset = 0; offset < 10000; offset += 100) {
        const result = await request('/api/' + (isCategory ? 'categories' : 'users') + '?limit=100&offset=' + offset);
        const page = result.items || [];
        all.push(...page);
        if (page.length < 100) break;
      }
      setRows(all);
    } catch (e: any) { setMessage(e.message || 'Gagal memuat data'); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, [kind]);

  async function normalizeCategoryOrder() {
    if (!isCategory || saving || loading || !orderedRows.length) return;
    setSaving(true); setMessage('');
    try {
      for (let index = 0; index < orderedRows.length; index++) {
        const row = orderedRows[index];
        const nextOrder = index + 1;
        if (Number(row.sort_order ?? 0) !== nextOrder) {
          await request('/api/categories/' + encodeURIComponent(row.id), {
            method: 'PATCH', body: JSON.stringify({ sort_order: nextOrder })
          });
        }
      }
      setMessage('Urutan ' + orderedRows.length + ' kategori berhasil dirapikan.');
      await refresh();
    } catch (e: any) {
      setMessage(e.message || 'Gagal merapikan urutan kategori. Periksa kembali urutan data.');
      await refresh();
    } finally { setSaving(false); }
  }

  const orderedRows = isCategory ? [...rows].sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0) || String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.name || '').localeCompare(String(b.name || ''), 'id')) : rows;
  const filtered = orderedRows.filter(row => JSON.stringify(row).toLowerCase().includes(query.toLowerCase()));
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  useEffect(() => { setCurrentPage(1); }, [query, kind]);
  useEffect(() => { setCurrentPage(page => Math.min(page, totalPages)); }, [totalPages]);
  function openEdit(row: Row) {
    setEditing(row);
    setForm(isCategory
      ? { name: row.name || '', slug: row.slug || '', icon: row.icon || '', icon_url: row.icon_url || '', parent_id: row.parent_id || '', provider_key: row.provider_key || '', sort_order: String(row.sort_order ?? 0), status: row.status || 'active' }
      : { username: row.username || '', name: row.name || '', email: row.email || '', phone: row.phone || '', level: row.level || 'user', status: row.status || 'active' });
    setMessage('');
  }
  async function save() {
    if (!editing) return;
    setSaving(true); setMessage('');
    try {
      const original = isCategory
        ? (editing.id === '__new__' ? { name: '', slug: '', icon: '', icon_url: '', parent_id: '', provider_key: '', sort_order: '0', status: 'active' } : { name: editing.name || '', slug: editing.slug || '', icon: editing.icon || '', icon_url: editing.icon_url || '', parent_id: editing.parent_id || '', provider_key: editing.provider_key || '', sort_order: String(editing.sort_order ?? 0), status: editing.status || 'active' })
        : { username: editing.username || '', name: editing.name || '', email: editing.email || '', phone: editing.phone || '', level: editing.level || 'user', status: editing.status || 'active' };
      const fields = isCategory
        ? ['name', 'slug', 'icon', 'icon_url', 'parent_id', 'provider_key', 'sort_order', ...(isSuperAdmin ? ['status'] : [])]
        : ['username', 'name', 'email', 'phone', 'level', 'status'];
      const changes: Record<string, unknown> = {};
      for (const field of fields) {
        const nextValue = String(form[field] ?? '');
        const previousValue = String((original as any)[field] ?? '');
        if (nextValue !== previousValue) {
          changes[field] = field === 'sort_order' ? Number(nextValue) : nextValue;
        }
      }
      if (Object.keys(changes).length === 0) {
        setEditing(null);
        setMessage('Tidak ada perubahan untuk disimpan.');
        return;
      }
      if (isCategory && editing.id === '__new__') {
        await request('/api/categories', { method: 'POST', body: JSON.stringify({ ...form, sort_order: Number(form.sort_order || 0) }) });
      } else {
        await request('/api/' + (isCategory ? 'categories/' : 'users/') + encodeURIComponent(editing.id), {
          method: 'PATCH', body: JSON.stringify(changes)
        });
      }
      setEditing(null); setMessage(isCategory ? (editing.id === '__new__' ? 'Kategori berhasil ditambahkan.' : 'Kategori berhasil diperbarui.') : 'Data member berhasil diperbarui.');
      await refresh();
    } catch (e: any) { setMessage(e.message || 'Gagal menyimpan perubahan'); }
    finally { setSaving(false); }
  }
  function deleteCategory(row: Row) {
    setPendingConfirm({
      title: 'Hapus kategori',
      message: 'Hapus kategori "' + row.name + '"? Penghapusan ditolak otomatis jika masih dipakai produk atau memiliki subkategori. Riwayat transaksi tidak akan dihapus.',
      confirmLabel: 'Hapus kategori',
      danger: true,
      onConfirm: () => { void (async () => {
        setDeleteSavingId(row.id); setMessage('');
        try {
          await request('/api/categories/' + encodeURIComponent(row.id), { method: 'DELETE' });
          setMessage('Kategori berhasil dihapus.'); await refresh();
        } catch (e: any) { setMessage(e.message || 'Kategori tidak dapat dihapus.'); }
        finally { setDeleteSavingId(''); setPendingConfirm(null); }
      })(); }
    });
  }

  function toggleStatus(row: Row) {
    const next = row.status === 'active' ? 'inactive' : 'active';
    const label = isCategory ? 'kategori' : 'akun member';
    setPendingConfirm({
      title: next === 'active' ? 'Aktifkan ' + label : 'Nonaktifkan ' + label,
      message: (next === 'active' ? 'Yakin ingin mengaktifkan ' : 'Yakin ingin menonaktifkan ') + label + (isCategory ? ' ini?' : ' @' + row.username + '?'),
      confirmLabel: next === 'active' ? 'Aktifkan' : 'Nonaktifkan',
      danger: next !== 'active',
      onConfirm: () => { void applyToggleStatus(row, next); }
    });
  }
  async function applyToggleStatus(row: Row, next: string) {
    try {
      await request('/api/' + (isCategory ? 'categories/' : 'users/') + encodeURIComponent(row.id), {
        method: 'PATCH', body: JSON.stringify({ status: next })
      });
      setMessage((isCategory ? 'Kategori' : 'Akun member') + (next === 'active' ? ' diaktifkan.' : ' dinonaktifkan.'));
      await refresh();
    } catch (e: any) { setMessage(e.message || 'Gagal mengubah status'); }
  }
  async function savePassword() {
    if (!passwordTarget) return;
    if (newPassword.length < 8) { setMessage('Password baru minimal 8 karakter.'); return; }
    setSaving(true); setMessage('');
    try {
      await request('/api/users/' + encodeURIComponent(passwordTarget.id) + '/password', {
        method: 'POST', body: JSON.stringify({ password: newPassword })
      });
      setPasswordTarget(null); setNewPassword('');
      setMessage('Password member berhasil diperbarui. Password lama tidak ditampilkan.');
    } catch (e: any) { setMessage(e.message || 'Gagal mengganti password'); }
    finally { setSaving(false); }
  }

  function manageTransactionPin(row: Row, action: 'unlock' | 'reset') {
    const isReset = action === 'reset';
    const prompt = isReset
      ? 'Reset PIN transaksi untuk @' + row.username + '? PIN yang tersimpan akan dihapus, perlindungan PIN dinonaktifkan, dan biometrik lokal akan dicabut saat aplikasi memeriksa status berikutnya. Member perlu mengatur PIN baru melalui OTP email. Saldo dan transaksi tidak berubah.'
      : 'Buka kunci PIN transaksi @' + row.username + '? PIN lama tetap berlaku.';
    setPendingConfirm({
      title: isReset ? 'Reset PIN transaksi' : 'Buka kunci PIN transaksi',
      message: prompt,
      confirmLabel: isReset ? 'Reset PIN' : 'Buka kunci',
      danger: isReset,
      onConfirm: () => { void applyManageTransactionPin(row, action); }
    });
  }
  async function applyManageTransactionPin(row: Row, action: 'unlock' | 'reset') {
    const isReset = action === 'reset';
    setPinSavingId(row.id);
    setMessage('');
    try {
      await request('/api/users/' + encodeURIComponent(row.id) + '/transaction-pin/' + action, {
        method: 'POST', body: JSON.stringify({})
      });
      setMessage(isReset
        ? 'PIN transaksi direset dan biometrik dicabut. Member dapat mengatur PIN baru melalui OTP email.'
        : 'Kunci PIN transaksi berhasil dibuka. PIN lama tetap berlaku.');
      await refresh();
    } catch (e: any) {
      setMessage(e.message || (isReset ? 'Gagal mereset PIN transaksi.' : 'Gagal membuka kunci PIN.'));
    } finally {
      setPinSavingId('');
    }
  }


  function deleteMember(row: Row) {
    setPendingConfirm({
      title: 'Hapus Akun',
      message: 'Yakin ingin menghapus akun @' + row.username + ' secara permanen? Seluruh data akun terkait akan dihapus dari database. Penghapusan hanya diizinkan jika saldo Rp0 dan tidak ada riwayat transaksi atau catatan keuangan.',
      confirmLabel: 'Hapus',
      danger: true,
      onConfirm: () => { void applyPermanentDelete(row); }
    });
  }
  async function applyPermanentDelete(row: Row) {
    setDeleteSavingId(row.id);
    setMessage('');
    try {
      await request('/api/users/' + encodeURIComponent(row.id) + '/permanent', { method: 'DELETE' });
      setMessage('Akun @' + row.username + ' berhasil dihapus permanen.');
      await refresh();
    } catch (e: any) {
      setMessage(e.message || 'Akun gagal dihapus permanen.');
    } finally {
      setDeleteSavingId('');
    }
  }

  function openBalance(row: Row, direction: 'credit' | 'debit') {
    setBalanceTarget(row);
    setBalanceDirection(direction);
    setBalanceAmount('');
    setBalanceReason('');
    setMessage('');
  }
  async function saveBalance() {
    if (!balanceTarget) return;
    const amount = Number(balanceAmount);
    const reason = balanceReason.trim();
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setMessage('Nominal harus berupa angka bulat lebih dari 0.');
      return;
    }
    if (reason.length < 5 || reason.length > 180) {
      setMessage('Alasan wajib diisi 5 sampai 180 karakter.');
      return;
    }
    const actionLabel = balanceDirection === 'credit' ? 'menambah' : 'mengurangi';
    const target = balanceTarget;
    const direction = balanceDirection;
    setPendingConfirm({
      title: direction === 'credit' ? 'Konfirmasi tambah saldo' : 'Konfirmasi kurangi saldo',
      message: 'Yakin ' + actionLabel + ' saldo @' + target.username + ' sebesar Rp' + amount.toLocaleString('id-ID') + '? Alasan: ' + reason,
      confirmLabel: direction === 'credit' ? 'Tambah saldo' : 'Kurangi saldo',
      danger: direction === 'debit',
      onConfirm: () => { void commitBalance(target, direction, amount, reason); }
    });
  }
  async function commitBalance(target: Row, direction: 'credit' | 'debit', amount: number, reason: string) {
    setBalanceSaving(true);
    setMessage('');
    try {
      const result = await request('/api/wallet/adjust', {
        method: 'POST',
        body: JSON.stringify({ user_id: target.id, amount, direction, reason })
      });
      setBalanceTarget(null);
      setBalanceAmount('');
      setBalanceReason('');
      setMessage('Saldo member berhasil diperbarui. Saldo terbaru: ' + new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(result.balance || 0)));
      await refresh();
    } catch (e: any) {
      setMessage(e.message || 'Gagal mengubah saldo member.');
    } finally {
      setBalanceSaving(false);
    }
  }

  return <div className="panel">
    <div className="panel-head">
      <div><h3>{isCategory ? 'Manajemen Kategori & Penyedia' : 'Manajemen Member'}</h3><p className="muted tiny">{isCategory ? 'Atur kategori utama dan submenu E-Wallet/Game: ubah nama, ikon, urutan, status, serta kode provider (contoh DANA, OVO, FFMAX, PUBG Mobile).' : 'Kelola profil, status akun, password, serta PIN transaksi member. Reset PIN dan buka kunci hanya tersedia untuk Super Admin.'}</p></div>
      <div className="heading-actions">{isCategory && <button className="primary" type="button" onClick={() => { setEditing({id:'__new__'}); setForm({name:'',slug:'',icon:'',icon_url:'',parent_id:'',provider_key:'',sort_order:'0',status:'active'}); setMessage(''); }}>Tambah kategori / penyedia</button>}<button className="refresh-icon-button" type="button" onClick={refresh} disabled={loading} title={isCategory ? "Muat ulang kategori" : "Muat ulang data member"} aria-label={isCategory ? "Muat ulang kategori" : "Muat ulang data member"}><RefreshCw size={17} className={loading ? "refresh-icon-spinning" : ""}/></button></div>
    </div>
    {isCategory && <div className="heading-actions" style={{ justifyContent: 'flex-end', margin: '12px 0' }}><button className="mini-action" type="button" disabled={saving || loading || !rows.length} onClick={normalizeCategoryOrder}>{saving ? 'Merapikan…' : 'Rapikan nomor urut'}</button></div>}
    <div className="heading-actions" style={{ margin: '12px 0', flexWrap: 'wrap' }}>
      <input placeholder={isCategory ? 'Cari kategori' : 'Cari member'} value={query} onChange={e => setQuery(e.target.value)} />
      <span className="pill">{filtered.length.toLocaleString('id-ID')} data</span>
    </div>
    {message && <div className="alert">{message}</div>}
    {loading ? <div className="center" role="status" aria-label="Memuat data"><span className="loading-spinner" /></div> : !visible.length ? <div className="empty">Data tidak ditemukan.</div> :
      <div className="table-wrap"><table><thead><tr>
        {isCategory ? <><th>Nama kategori</th><th>Slug</th><th>Ikon</th><th>Urutan</th></> : <><th>Username</th><th>Nama</th><th>Email / HP</th><th>Level</th></>}
        {!isCategory && <><th>Saldo</th><th>PIN Transaksi</th></>}<th>Status</th><th>Aksi</th>
      </tr></thead><tbody>{visible.map((row, index) => <tr key={row.id}>
        
        {isCategory ? <><td><b>{row.name}</b></td><td>{row.slug}</td><td>
          {row.icon_url ? <div title={row.icon_url} style={{display:'flex',alignItems:'center',gap:8,minWidth:96}}>
            <img src={row.icon_url} alt={'Ikon ' + row.name} loading="lazy" referrerPolicy="no-referrer"
              onError={e => { e.currentTarget.style.display='none'; }}
              style={{width:38,height:38,objectFit:'contain',padding:3,background:'#f8fafc',border:'1px solid #dbe4ee',borderRadius:9,flexShrink:0}} />
            <span className="muted tiny">{row.icon || 'Ikon gambar'}</span>
          </div> : <span>{row.icon || '—'}</span>}
        </td><td>{row.sort_order ?? 0}</td></> :
          <><td><b>{row.username}</b></td><td>{row.name}</td><td>{row.email || row.phone || '—'}</td><td>{row.level}</td><td><b>{new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(row.balance || 0))}</b></td></>}
        {!isCategory && <td>
          <span className="pill">{(Number(row.transaction_pin_failed_attempts || 0) >= 5 || (row.transaction_pin_locked_until && Date.parse(row.transaction_pin_locked_until) > Date.now())) ? 'Terkunci' : row.transaction_pin_configured ? (row.transaction_pin_enabled ? 'Aktif' : 'Nonaktif') : 'Belum diatur'}</span>
          {row.transaction_pin_configured ? <small className="muted" style={{display:'block'}}>Gagal: {Number(row.transaction_pin_failed_attempts || 0)}/5</small> : null}
        </td>}
        <td><span className="pill">{row.status === 'active' ? 'Aktif' : row.status === 'blocked' ? 'Diblokir' : 'Nonaktif'}</span></td>
        <td><div className="member-action-menu" onMouseLeave={() => {}}>
          <button type="button" className="member-action-trigger" aria-haspopup="menu" aria-expanded={openActionId === String(row.id)} onClick={() => setOpenActionId(current => current === String(row.id) ? null : String(row.id))}>
            <span>Aksi</span><span className="member-action-chevron">⌄</span>
          </button>
          {openActionId === String(row.id) && <><button type="button" className="member-action-dismiss" aria-label="Tutup menu aksi" onClick={() => setOpenActionId(null)} />
            <div className="member-action-popover" role="menu">
              <button type="button" role="menuitem" onClick={() => { setOpenActionId(null); openEdit(row); }}><span className="member-action-icon">✎</span><span>Edit</span></button>
              {(!isCategory || isSuperAdmin) && <button type="button" role="menuitem" onClick={() => { setOpenActionId(null); toggleStatus(row); }}><span className="member-action-icon">◉</span><span>{row.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}</span></button>}
              {isCategory && isSuperAdmin && <button type="button" role="menuitem" onClick={() => { setOpenActionId(null); deleteCategory(row); }}><span className="member-action-icon">⌫</span><span>Hapus (jika aman)</span></button>}
              {!isCategory && <>
                <button type="button" role="menuitem" onClick={() => { setOpenActionId(null); openBalance(row, 'credit'); }}><span className="member-action-icon">＋</span><span>Tambah Saldo</span></button>
                <button type="button" role="menuitem" onClick={() => { setOpenActionId(null); openBalance(row, 'debit'); }}><span className="member-action-icon">－</span><span>Kurangi Saldo</span></button>
                <button type="button" role="menuitem" onClick={() => { setOpenActionId(null); setPasswordTarget(row); setNewPassword(''); }}><span className="member-action-icon">⌑</span><span>Ganti Password</span></button>
                {isSuperAdmin && row.transaction_pin_configured && <>
                  {(Number(row.transaction_pin_failed_attempts || 0) > 0 || row.transaction_pin_locked_until) && <button type="button" role="menuitem" disabled={pinSavingId === row.id} onClick={() => { setOpenActionId(null); manageTransactionPin(row, 'unlock'); }}><span className="member-action-icon">↗</span><span>{pinSavingId === row.id ? 'Memproses…' : 'Buka Kunci PIN'}</span></button>}
                  <button type="button" role="menuitem" disabled={pinSavingId === row.id} onClick={() => { setOpenActionId(null); manageTransactionPin(row, 'reset'); }}><span className="member-action-icon">⌁</span><span>{pinSavingId === row.id ? 'Memproses…' : 'Reset PIN & Biometrik'}</span></button>
                </>}
              </>}
                {isSuperAdmin && Number(row.is_demo || 0) !== 1 && <button type="button" role="menuitem" disabled={deleteSavingId === row.id} onClick={() => { setOpenActionId(null); deleteMember(row); }}><span className="member-action-icon">⌫</span><span>{deleteSavingId === row.id ? 'Menghapus…' : 'Hapus Akun'}</span></button>}
            </div>
          </>}
        </div></td>
      </tr>)}</tbody></table></div>}
    <div className="heading-actions" style={{justifyContent:'space-between',marginTop:14,flexWrap:'wrap'}}>
      <span className="muted tiny">Menampilkan {filtered.length ? ((currentPage-1)*pageSize+1).toLocaleString('id-ID') : 0}–{Math.min(currentPage*pageSize,filtered.length).toLocaleString('id-ID')} dari {filtered.length.toLocaleString('id-ID')} data</span>
      <div className="heading-actions" style={{gap:8}}>
        <button className="mini-action" disabled={currentPage<=1} onClick={()=>setCurrentPage(p=>Math.max(1,p-1))}>Sebelumnya</button>
        <span className="pill">Halaman {currentPage} / {totalPages}</span>
        <button className="mini-action" disabled={currentPage>=totalPages} onClick={()=>setCurrentPage(p=>Math.min(totalPages,p+1))}>Berikutnya</button>
      </div>
    </div>
    {balanceTarget && <div role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !balanceSaving) setBalanceTarget(null); }} style={{ position: 'fixed', inset: 0, zIndex: 1350, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(8, 18, 34, .68)', backdropFilter: 'blur(3px)' }}><section className="panel" role="dialog" aria-modal="true" aria-labelledby="member-balance-title" style={{ width: 'min(620px, calc(100vw - 32px))', maxHeight: '88dvh', overflowY: 'auto', margin: 0, padding: 22, background: '#fff', borderRadius: 14, boxShadow: '0 24px 80px rgba(0,0,0,.32)' }}>
      <div className="panel-head"><div><h3 id="member-balance-title">{balanceDirection === 'credit' ? 'Tambah Saldo Member' : 'Kurangi Saldo Member'}</h3><p className="muted tiny">Member: <b>@{balanceTarget.username}</b> · {balanceTarget.email || balanceTarget.phone || balanceTarget.name}</p></div><button className="mini-action" onClick={() => setBalanceTarget(null)}>Tutup</button></div>
      <p className="muted tiny">Saldo saat ini: <b>{new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(balanceTarget.balance || 0))}</b></p>
      <div className="heading-actions" style={{ margin: '10px 0', flexWrap: 'wrap' }}><button className={balanceDirection === 'credit' ? 'primary' : 'mini-action'} onClick={() => setBalanceDirection('credit')}>Tambah Saldo</button><button className={balanceDirection === 'debit' ? 'primary' : 'mini-action'} onClick={() => setBalanceDirection('debit')}>Kurangi Saldo</button></div>
      <div className="form-grid"><label>Nominal (Rp)<input type="number" min="1" step="1" inputMode="numeric" value={balanceAmount} onChange={e => setBalanceAmount(e.target.value)} placeholder="Contoh: 50000" /></label><label>Alasan perubahan saldo<input value={balanceReason} onChange={e => setBalanceReason(e.target.value)} placeholder="Contoh: Penyesuaian saldo manual" maxLength={180}/></label></div>
      <button className="primary" disabled={balanceSaving || !balanceAmount || Number(balanceAmount) <= 0 || balanceReason.trim().length < 5} onClick={saveBalance}>{balanceSaving ? 'Memproses…' : balanceDirection === 'credit' ? 'Konfirmasi Tambah Saldo' : 'Konfirmasi Kurangi Saldo'}</button>
    </section></div>}
    {editing && (isCategory
      ? <div role="presentation" onMouseDown={event => { if(event.target===event.currentTarget&&!saving)setEditing(null); }} style={{position:'fixed',inset:0,zIndex:1300,display:'flex',alignItems:'center',justifyContent:'center',padding:16,background:'rgba(8,18,34,.68)',backdropFilter:'blur(3px)'}}><section className="panel" role="dialog" aria-modal="true" aria-label="Edit kategori" style={{width:'min(560px,calc(100vw - 32px))',maxHeight:'88dvh',overflowY:'auto',margin:0,background:'#fff'}}>
          <div className="panel-head"><h3>{editing.id === "__new__" ? "Tambah Kategori / Penyedia" : "Edit Kategori"}</h3><button className="mini-action" onClick={() => setEditing(null)}>Tutup</button></div>
          <div className="form-grid">
            <label>Nama kategori<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/></label>
            <label>Slug<input value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })}/></label>
            
            <label>URL ikon gambar (HTTPS)<input type="url" placeholder="https://..." value={form.icon_url || ''} onChange={e => setForm({ ...form, icon_url: e.target.value })}/></label>
            {form.icon_url && <div style={{gridColumn:'1 / -1',display:'flex',alignItems:'center',gap:12,padding:10,border:'1px solid #dbe4ee',borderRadius:10}}><img src={form.icon_url} alt="Preview ikon kategori" referrerPolicy="no-referrer" onError={e => {e.currentTarget.style.opacity='0.25';}} style={{width:48,height:48,objectFit:'contain',borderRadius:8}}/><small>Preview ikon. Jika URL gagal dimuat, APK memakai ikon bawaan.</small></div>}
            <label>Kategori induk<select value={form.parent_id || ''} onChange={e => setForm({ ...form, parent_id: e.target.value })}><option value="">Kategori utama</option>{rows.filter(row => row.id !== editing.id && !row.parent_id).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label>Kode penyedia / brand<input placeholder="dana, ovo, gopay, ffmax, pubgm" value={form.provider_key || ''} onChange={e => setForm({ ...form, provider_key: e.target.value.toLowerCase() })}/></label>
            <label>Urutan<input type="number" min="0" value={form.sort_order} onChange={e => setForm({ ...form, sort_order: e.target.value })}/></label>
            {isSuperAdmin && <label>Status<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option value="active">Aktif</option><option value="inactive">Nonaktif</option></select></label>}
          </div>
          <div className="heading-actions" style={{justifyContent:'flex-end'}}><button className="mini-action" onClick={() => setEditing(null)} disabled={saving}>Batal</button><button className="primary" disabled={saving || !form.name.trim() || !form.slug.trim()} onClick={save}>{saving ? 'Menyimpan…' : editing.id === '__new__' ? 'Tambah' : 'Simpan perubahan'}</button></div>
        </section></div>
      : <div
          role="presentation"
          onMouseDown={event => { if (event.target === event.currentTarget && !saving) setEditing(null); }}
          style={{ position: 'fixed', inset: 0, zIndex: 1300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(8, 18, 34, .68)', backdropFilter: 'blur(3px)' }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="member-edit-title" className="panel" style={{ width: 'min(560px, calc(100vw - 32px))', maxHeight: 'min(88dvh, 680px)', overflowY: 'auto', margin: 0, padding: 22, border: '1px solid #d5e1f1', borderRadius: 14, boxShadow: '0 24px 80px rgba(0,0,0,.32)', background: '#fff' }}>
            <div className="panel-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div><h3 id="member-edit-title">Edit Member</h3><p className="muted tiny">Perbarui informasi akun member.</p></div>
              <button type="button" className="mini-action" onClick={() => setEditing(null)} disabled={saving}>Tutup</button>
            </div>
            {message && <div className="alert" role="alert" style={{ margin: '10px 0' }}>{message}</div>}
            <div className="form-grid">
              <label>Username<input value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} minLength={3} maxLength={40} autoComplete="off" spellCheck={false}/></label>
              <label>Nama member<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/></label>
              <label>Email<input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}/></label>
              <label>Nomor HP<input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })}/></label>
              <label>Level<select value={form.level} onChange={e => setForm({ ...form, level: e.target.value })}><option value="user">User</option><option value="reseller">Reseller</option><option value="agen">Agen</option></select></label>
              <label>Status<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option value="active">Aktif</option><option value="inactive">Nonaktif</option><option value="blocked">Diblokir</option></select></label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
              <button type="button" className="mini-action" onClick={() => setEditing(null)} disabled={saving}>Batal</button>
              <button type="button" className="primary" disabled={saving} onClick={save}>{saving ? 'Menyimpan…' : 'Simpan perubahan'}</button>
            </div>
          </section>
        </div>)}
    {passwordTarget && <div role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setPasswordTarget(null); }} style={{ position: 'fixed', inset: 0, zIndex: 1350, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(8, 18, 34, .68)', backdropFilter: 'blur(3px)' }}>
      <section className="panel" role="dialog" aria-modal="true" aria-labelledby="member-password-title" style={{ width: 'min(460px, calc(100vw - 32px))', margin: 0, padding: 22, background: '#fff', borderRadius: 14, boxShadow: '0 24px 80px rgba(0,0,0,.32)' }}>
        <div className="panel-head"><div><h3 id="member-password-title">Ganti Password · {passwordTarget.username}</h3><p className="muted tiny">Buat password baru untuk member.</p></div><button type="button" className="mini-action" onClick={() => setPasswordTarget(null)} disabled={saving}>Tutup</button></div>
        <label>Password baru<input type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Minimal 8 karakter"/></label>
        <p className="muted tiny">Password disimpan dalam bentuk hash. Password lama tidak dapat dilihat oleh admin.</p>
        <div style={{display:'flex',justifyContent:'flex-end',gap:10,marginTop:18}}><button type="button" className="mini-action" onClick={() => setPasswordTarget(null)} disabled={saving}>Batal</button><button className="primary" disabled={saving || newPassword.length < 8} onClick={savePassword}>{saving ? 'Menyimpan…' : 'Simpan Password Baru'}</button></div>
      </section>
    </div>}
    <ConfirmDialog
      open={!!pendingConfirm}
      title={pendingConfirm?.title || ''}
      message={pendingConfirm?.message || ''}
      confirmLabel={pendingConfirm?.confirmLabel || 'Konfirmasi'}
      danger={pendingConfirm?.danger}
      onCancel={() => setPendingConfirm(null)}
      onConfirm={() => {
        const action = pendingConfirm?.onConfirm;
        setPendingConfirm(null);
        action?.();
      }}
    />
  </div>;
}
