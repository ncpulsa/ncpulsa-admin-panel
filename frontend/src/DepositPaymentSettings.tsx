import { useEffect, useState } from 'react';

const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';
type PaymentAccount = { id: string; name: string; accountNumber: string; accountName: string; enabled: boolean };
type Config = { qris: { imageUrl: string; enabled: boolean }; banks: PaymentAccount[]; ewallets: PaymentAccount[] };
const blankAccount = (): PaymentAccount => ({ id: crypto.randomUUID(), name: '', accountNumber: '', accountName: '', enabled: false });
const emptyConfig = (): Config => ({ qris: { imageUrl: '', enabled: false }, banks: [blankAccount()], ewallets: [blankAccount()] });

async function request(path: string, body?: unknown) {
  const response = await fetch(API + path, {
    method: body === undefined ? 'GET' : 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const data = await response.json().catch(() => ({ error: 'Respons server tidak valid' }));
  if (!response.ok) throw new Error(data.error || 'Permintaan gagal');
  return data;
}

function AccountEditor({ title, description, items, onChange, onAdd, onRemove }: {
  title: string; description: string; items: PaymentAccount[];
  onChange: (index: number, patch: Partial<PaymentAccount>) => void;
  onAdd: () => void; onRemove: (index: number) => void;
}) {
  return <div className="panel" style={{ marginTop: 16 }}>
    <div className="panel-head"><div><h3>{title}</h3><p className="muted tiny">{description}</p></div><button className="mini-action" onClick={onAdd}>+ Tambah</button></div>
    {items.map((item, index) => <div key={item.id} style={{ border: '1px solid var(--border, #e5e7eb)', borderRadius: 12, padding: 14, marginTop: 12 }}>
      <div className="form-grid">
        <label>{title === 'Transfer Bank' ? 'Nama bank' : 'Nama E-Wallet'}<input value={item.name} maxLength={60} placeholder={title === 'Transfer Bank' ? 'Contoh: BCA' : 'Contoh: DANA'} onChange={e => onChange(index, { name: e.target.value })} /></label>
        <label>{title === 'Transfer Bank' ? 'Nomor rekening' : 'Nomor tujuan'}<input value={item.accountNumber} maxLength={40} inputMode="numeric" placeholder="Masukkan nomor tujuan" onChange={e => onChange(index, { accountNumber: e.target.value })} /></label>
        <label>Nama pemilik<input value={item.accountName} maxLength={100} placeholder="Nama pemilik rekening" onChange={e => onChange(index, { accountName: e.target.value })} /></label>
      </div>
      <div className="heading-actions" style={{ justifyContent: 'space-between', marginTop: 12 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={item.enabled} onChange={e => onChange(index, { enabled: e.target.checked })} /> Aktifkan metode ini</label>
        <button className="mini-action reject" onClick={() => onRemove(index)}>Hapus</button>
      </div>
    </div>)}
  </div>;
}

export default function DepositPaymentSettings() {
  const [config, setConfig] = useState<Config>(emptyConfig);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    request('/api/deposits/payment-settings')
      .then(data => setConfig({
        qris: { imageUrl: data.qris?.imageUrl || '', enabled: !!data.qris?.enabled },
        banks: Array.isArray(data.banks) && data.banks.length ? data.banks : [blankAccount()],
        ewallets: Array.isArray(data.ewallets) && data.ewallets.length ? data.ewallets : [blankAccount()]
      }))
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  function updateAccount(kind: 'banks' | 'ewallets', index: number, patch: Partial<PaymentAccount>) {
    setConfig(current => ({ ...current, [kind]: current[kind].map((item, i) => i === index ? { ...item, ...patch } : item) }));
  }
  async function save() {
    setSaving(true); setError(''); setMessage('');
    try {
      const saved = await request('/api/deposits/payment-settings', config);
      setConfig({
        qris: { imageUrl: saved.qris?.imageUrl || '', enabled: !!saved.qris?.enabled },
        banks: Array.isArray(saved.banks) && saved.banks.length ? saved.banks : [blankAccount()],
        ewallets: Array.isArray(saved.ewallets) && saved.ewallets.length ? saved.ewallets : [blankAccount()]
      });
      setMessage('Pengaturan metode deposit berhasil disimpan.');
    } catch (e: any) { setError(e.message); }
    finally { setSaving(false); }
  }

  if (loading) return <div className="panel"><div className="center">Memuat pengaturan deposit…</div></div>;
  return <div>
    <div className="panel">
      <div className="panel-head"><div><h3>QRIS</h3><p className="muted tiny">Masukkan URL gambar QRIS. Gambar akan ditampilkan sebagai preview di sini.</p></div><span className={config.qris.enabled ? 'pill green' : 'pill warn'}>{config.qris.enabled ? 'Aktif' : 'Nonaktif'}</span></div>
      <div className="form-grid">
        <label style={{ gridColumn: '1 / -1' }}>URL gambar QRIS<input type="url" value={config.qris.imageUrl} placeholder="https://domain.com/foto-Qris.jpg" onChange={e => setConfig(c => ({ ...c, qris: { ...c.qris, imageUrl: e.target.value } }))} /></label>
      </div>
      {config.qris.imageUrl && <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center', padding: 16, background: '#f8fafc', borderRadius: 12 }}>
        <img src={config.qris.imageUrl} alt="Preview QRIS" referrerPolicy="no-referrer" style={{ width: 220, maxWidth: '100%', height: 'auto', objectFit: 'contain' }} onError={e => { e.currentTarget.style.display = 'none'; }} onLoad={e => { e.currentTarget.style.display = 'block'; }} />
      </div>}
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14 }}><input type="checkbox" checked={config.qris.enabled} onChange={e => setConfig(c => ({ ...c, qris: { ...c.qris, enabled: e.target.checked } }))} /> Aktifkan pembayaran QRIS</label>
    </div>

    <AccountEditor title="Transfer Bank" description="Tambahkan satu atau beberapa rekening bank yang dapat dipilih member." items={config.banks}
      onChange={(i, patch) => updateAccount('banks', i, patch)}
      onAdd={() => setConfig(c => ({ ...c, banks: [...c.banks, blankAccount()] }))}
      onRemove={i => setConfig(c => ({ ...c, banks: c.banks.filter((_, index) => index !== i) }))} />
    <AccountEditor title="E-Wallet" description="Tambahkan DANA, OVO, GoPay, ShopeePay, atau layanan lain." items={config.ewallets}
      onChange={(i, patch) => updateAccount('ewallets', i, patch)}
      onAdd={() => setConfig(c => ({ ...c, ewallets: [...c.ewallets, blankAccount()] }))}
      onRemove={i => setConfig(c => ({ ...c, ewallets: c.ewallets.filter((_, index) => index !== i) }))} />

    {error && <div className="alert error" style={{ marginTop: 14 }}>{error}</div>}
    {message && <div className="alert success" style={{ marginTop: 14 }}>{message}</div>}
    <div className="heading-actions" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
      <button className="primary" disabled={saving} onClick={save}>{saving ? 'Menyimpan…' : 'Simpan Pengaturan Deposit'}</button>
    </div>
    <p className="muted tiny" style={{ marginTop: 12 }}>Pengaturan ini hanya disimpan untuk panel admin. Belum mengubah alur deposit APK Member atau mengaktifkan pembayaran otomatis.</p>
  </div>;
}
