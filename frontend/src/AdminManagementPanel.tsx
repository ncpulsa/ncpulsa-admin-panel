import { useEffect, useState } from 'react';

type Props = { kind: 'categories' | 'members'; isSuperAdmin?: boolean; request: (path: string, options?: RequestInit) => Promise<any> };
type Row = Record<string, any>;

export default function AdminManagementPanel({ kind, isSuperAdmin = false, request }: Props) {
  const isCategory = kind === 'categories';
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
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
  const [pinStatus, setPinStatus] = useState<{configured:boolean;enabled:boolean;locked:boolean}|null>(null);
  const [pinLoading, setPinLoading] = useState(false);
  const [pinSending, setPinSending] = useState(false);
  const [pinMessage, setPinMessage] = useState('');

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

  const visible = rows.filter(row => JSON.stringify(row).toLowerCase().includes(query.toLowerCase()));
  function openEdit(row: Row) {
    setEditing(row);
    setForm(isCategory
      ? { name: row.name || '', slug: row.slug || '', icon: row.icon || '', sort_order: String(row.sort_order ?? 0), status: row.status || 'active' }
      : { name: row.name || '', email: row.email || '', phone: row.phone || '', level: row.level || 'user', status: row.status || 'active' });
    setMessage('');
    setPinStatus(null);
    setPinMessage('');
    if (!isCategory && isSuperAdmin) {
      setPinLoading(true);
      request('/api/users/' + encodeURIComponent(row.id) + '/transaction-pin')
        .then((result) => setPinStatus({ configured: !!result.configured, enabled: !!result.enabled, locked: !!result.locked }))
        .catch((e: any) => setPinMessage(e.message || 'Status PIN tidak dapat dimuat.'))
        .finally(() => setPinLoading(false));
    }
  }
  async function unlockPin() {
    if (!editing || !isSuperAdmin || !pinStatus?.locked) return;
    if (!window.confirm('Buka kunci PIN member ini? PIN lama akan tetap berlaku.')) return;
    setPinSending(true); setPinMessage('');
    try {
      const result = await request('/api/users/' + encodeURIComponent(editing.id) + '/transaction-pin/unlock', { method: 'POST', body: JSON.stringify({}) });
      setPinStatus({ ...pinStatus, locked: false });
      setPinMessage(result.message || 'Kunci PIN berhasil dibuka.');
    } catch (e: any) { setPinMessage(e.message || 'Gagal membuka kunci PIN.'); }
    finally { setPinSending(false); }
  }
  async function sendPinOtp() {
    if (!editing || !isSuperAdmin) return;
    setPinSending(true); setPinMessage('');
    try {
      const result = await request('/api/users/' + encodeURIComponent(editing.id) + '/transaction-pin/request-otp', { method: 'POST', body: JSON.stringify({}) });
      setPinMessage(result.message || 'OTP berhasil dikirim ke email member.');
    } catch (e: any) { setPinMessage(e.message || 'Gagal mengirim OTP.'); }
    finally { setPinSending(false); }
  }
  async function save() {
    if (!editing) return;
    setSaving(true); setMessage('');
    try {
      await request('/api/' + (isCategory ? 'categories/' : 'users/') + encodeURIComponent(editing.id), {
        method: 'PATCH', body: JSON.stringify(isCategory
          ? { ...form, sort_order: Number(form.sort_order) }
          : form)
      });
      setEditing(null); setMessage(isCategory ? 'Kategori berhasil diperbarui.' : 'Data member berhasil diperbarui.');
      await refresh();
    } catch (e: any) { setMessage(e.message || 'Gagal menyimpan perubahan'); }
    finally { setSaving(false); }
  }
  async function toggleStatus(row: Row) {
    const next = row.status === 'active' ? 'inactive' : 'active';
    const label = isCategory ? 'kategori' : 'akun member';
    if (!window.confirm((next === 'active' ? 'Aktifkan ' : 'Nonaktifkan ') + label + ' ini?')) return;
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
    if (!window.confirm('Yakin ' + actionLabel + ' saldo @' + balanceTarget.username + ' sebesar Rp' + amount.toLocaleString('id-ID') + '?')) return;
    setBalanceSaving(true);
    setMessage('');
    try {
      const result = await request('/api/wallet/adjust', {
        method: 'POST',
        body: JSON.stringify({ user_id: balanceTarget.id, amount, direction: balanceDirection, reason })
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
      <div><h3>{isCategory ? 'Manajemen Kategori' : 'Manajemen Member'}</h3><p className="muted tiny">{isCategory ? 'Edit nama, slug, urutan dan status kategori.' : 'Kelola profil, status akun dan reset password member.'}</p></div>
      <button className="mini-action" onClick={refresh} disabled={loading}>Muat ulang</button>
    </div>
    <div className="heading-actions" style={{ margin: '12px 0', flexWrap: 'wrap' }}>
      <input placeholder={isCategory ? 'Cari kategori…' : 'Cari username, nama, email, nomor HP…'} value={query} onChange={e => setQuery(e.target.value)} />
      <span className="pill">{rows.length} data</span>
    </div>
    {message && <div className="alert">{message}</div>}
    {loading ? <div className="center">Memuat data…</div> : !visible.length ? <div className="empty">Data tidak ditemukan.</div> :
      <div className="table-wrap"><table><thead><tr>
        <th>{isCategory ? 'ID Kategori' : 'ID Member'}</th>{isCategory ? <><th>Nama kategori</th><th>Slug</th><th>Ikon</th><th>Urutan</th></> : <><th>Username</th><th>Nama</th><th>Email / HP</th><th>Level</th></>}
        {!isCategory && <th>Saldo</th>}<th>Status</th><th>Aksi</th>
      </tr></thead><tbody>{visible.map((row, index) => <tr key={row.id}>
        <td>{index + 1}</td>
        {isCategory ? <><td><b>{row.name}</b></td><td>{row.slug}</td><td>{row.icon || '—'}</td><td>{row.sort_order ?? 0}</td></> :
          <><td><b>{row.username}</b></td><td>{row.name}</td><td>{row.email || row.phone || '—'}</td><td>{row.level}</td><td><b>{new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(row.balance || 0))}</b></td></>}
        <td><span className="pill">{row.status === 'active' ? 'Aktif' : row.status === 'blocked' ? 'Diblokir' : 'Nonaktif'}</span></td>
        <td><div className="heading-actions" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="mini-action" onClick={() => openEdit(row)}>Edit</button>
          <button className="mini-action" onClick={() => toggleStatus(row)}>{row.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}</button>
          {!isCategory && <><button className="mini-action" onClick={() => openBalance(row, 'credit')}>Tambah Saldo</button><button className="mini-action" onClick={() => openBalance(row, 'debit')}>Kurangi Saldo</button><button className="mini-action" onClick={() => { setPasswordTarget(row); setNewPassword(''); }}>Ganti Password</button></>}
        </div></td>
      </tr>)}</tbody></table></div>}
    {balanceTarget && <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><div><h3>{balanceDirection === 'credit' ? 'Tambah Saldo Member' : 'Kurangi Saldo Member'}</h3><p className="muted tiny">Member: <b>@{balanceTarget.username}</b> · {balanceTarget.email || balanceTarget.phone || balanceTarget.name}</p></div><button className="mini-action" onClick={() => setBalanceTarget(null)}>Tutup</button></div>
      <p className="muted tiny">Saldo saat ini: <b>{new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(balanceTarget.balance || 0))}</b></p>
      <div className="heading-actions" style={{ margin: '10px 0', flexWrap: 'wrap' }}><button className={balanceDirection === 'credit' ? 'primary' : 'mini-action'} onClick={() => setBalanceDirection('credit')}>Tambah Saldo</button><button className={balanceDirection === 'debit' ? 'primary' : 'mini-action'} onClick={() => setBalanceDirection('debit')}>Kurangi Saldo</button></div>
      <div className="form-grid"><label>Nominal (Rp)<input type="number" min="1" step="1" inputMode="numeric" value={balanceAmount} onChange={e => setBalanceAmount(e.target.value)} placeholder="Contoh: 50000" /></label><label>Alasan perubahan saldo<input value={balanceReason} onChange={e => setBalanceReason(e.target.value)} placeholder="Contoh: Penyesuaian saldo manual" maxLength={180}/></label></div>
      <button className="primary" disabled={balanceSaving || !balanceAmount || Number(balanceAmount) <= 0 || balanceReason.trim().length < 5} onClick={saveBalance}>{balanceSaving ? 'Memproses…' : balanceDirection === 'credit' ? 'Konfirmasi Tambah Saldo' : 'Konfirmasi Kurangi Saldo'}</button>
    </div>}
    {editing && (isCategory
      ? <div className="panel" style={{ marginTop: 18 }}>
          <div className="panel-head"><h3>Edit Kategori</h3><button className="mini-action" onClick={() => setEditing(null)}>Tutup</button></div>
          <div className="form-grid">
            <label>Nama kategori<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/></label>
            <label>Slug<input value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })}/></label>
            <label>Ikon<input value={form.icon} onChange={e => setForm({ ...form, icon: e.target.value })}/></label>
            <label>Urutan<input type="number" min="0" value={form.sort_order} onChange={e => setForm({ ...form, sort_order: e.target.value })}/></label>
            <label>Status<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option value="active">Aktif</option><option value="inactive">Nonaktif</option></select></label>
          </div>
          <button className="primary" disabled={saving || !form.name.trim() || !form.slug.trim()} onClick={save}>{saving ? 'Menyimpan…' : 'Simpan perubahan'}</button>
        </div>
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
            {isSuperAdmin && <section className="panel" style={{ margin: '14px 0', padding: 14, background: '#f7fafc' }}>
              <div className="panel-head"><div><b>PIN Transaksi Member</b><p className="muted tiny">Status PIN dan pengiriman OTP ke email terdaftar.</p></div><span className="pill">{pinLoading ? 'Memuat…' : pinStatus ? (!pinStatus.configured ? 'Belum dibuat' : pinStatus.locked ? 'Terkunci' : pinStatus.enabled ? 'Aktif' : 'Nonaktif') : '—'}</span></div>
              <p className="muted tiny">Admin tidak dapat melihat atau menentukan PIN maupun kode OTP. Member harus memasukkan OTP dan membuat PIN sendiri melalui aplikasi.</p>
              {pinMessage && <div className="alert">{pinMessage}</div>}
              {pinStatus?.locked && <button type="button" className="mini-action" disabled={pinLoading || pinSending} onClick={unlockPin}>{pinSending ? 'Memproses…' : 'Buka Kunci PIN'}</button>}
              <button type="button" className="mini-action" disabled={pinLoading || pinSending || !pinStatus || !editing.email} onClick={sendPinOtp}>{pinSending ? 'Memproses…' : 'Kirim OTP ke Email Member'}</button>
              {!editing.email && <p className="muted tiny">Email member belum tersedia. Lengkapi email terlebih dahulu, simpan, lalu buka kembali Edit Member.</p>}
            </section>}
            <div className="form-grid">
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
    {passwordTarget && <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><h3>Ganti Password · {passwordTarget.username}</h3><button className="mini-action" onClick={() => setPasswordTarget(null)}>Tutup</button></div>
      <label>Password baru<input type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Minimal 8 karakter"/></label>
      <p className="muted tiny">Password disimpan dalam bentuk hash. Password lama tidak dapat dilihat oleh admin.</p>
      <button className="primary" disabled={saving || newPassword.length < 8} onClick={savePassword}>{saving ? 'Menyimpan…' : 'Simpan Password Baru'}</button>
    </div>}
  </div>;
}
