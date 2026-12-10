import { useEffect, useState } from 'react';
import { MessageCircle, Save, RefreshCw, ExternalLink, ShieldCheck } from 'lucide-react';

type Props = { request: (path: string, opts?: RequestInit) => Promise<any> };

function normalizePhone(value: string): string {
  let raw = value.trim().replace(/[\s().-]/g, '');
  if (raw.startsWith('+')) raw = raw.slice(1);
  if (raw.startsWith('0')) raw = '62' + raw.slice(1);
  return raw;
}

export default function WhatsAppCsPanel({ request }: Props) {
  const [phone, setPhone] = useState('');
  const [savedPhone, setSavedPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    setBusy(true);
    setMessage('');
    try {
      const data = await request('/api/whatsapp-cs/config');
      setPhone(data.phone_number || '');
      setSavedPhone(data.phone_number || '');
    } catch (error: any) {
      setMessage(error.message || 'Gagal memuat nomor WhatsApp CS.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { load(); }, []);

  const normalized = normalizePhone(phone);
  const valid = /^62[0-9]{8,13}$/.test(normalized);

  async function save() {
    setBusy(true);
    setMessage('');
    try {
      const result = await request('/api/whatsapp-cs/config', {
        method: 'PUT',
        body: JSON.stringify({ phone_number: normalized })
      });
      setPhone(result.phone_number);
      setSavedPhone(result.phone_number);
      setMessage(result.message || 'Nomor WhatsApp CS berhasil disimpan.');
    } catch (error: any) {
      setMessage(error.message || 'Gagal menyimpan nomor WhatsApp CS.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <div className="panel-head">
        <div>
          <h3><MessageCircle size={19} style={{ verticalAlign: 'middle', marginRight: 8 }} />Nomor WhatsApp Customer Service</h3>
          <p className="muted">Nomor ini dipakai aplikasi member saat pelanggan memilih Hubungi WhatsApp. Perubahan dari panel langsung berlaku tanpa menanam nomor di APK.</p>
        </div>
        <span className={savedPhone ? 'pill' : 'pill warn'}>{savedPhone ? 'AKTIF' : 'BELUM DIATUR'}</span>
      </div>

      <div className="form-grid" style={{ marginTop: 16 }}>
        <label>Nomor WhatsApp CS
          <input
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={event => setPhone(event.target.value)}
            placeholder="08xxxxxxxxxx atau 628xxxxxxxxxx"
            maxLength={20}
          />
          <small className="muted">Boleh diawali 08, 62, atau +62. Nomor disimpan dalam format internasional 62.</small>
        </label>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
        <button className="primary" disabled={busy || !valid || normalized === savedPhone} onClick={save}>
          <Save size={16} /> {busy ? 'Menyimpan…' : 'Simpan Nomor CS'}
        </button>
        <button className="secondary" disabled={busy} onClick={load}>
          <RefreshCw size={16} /> Muat Ulang
        </button>
        {savedPhone && <a className="secondary" href={`https://wa.me/${savedPhone}`} target="_blank" rel="noreferrer">
          <ExternalLink size={16} /> Tes WhatsApp
        </a>}
      </div>

      <div className="quote" style={{ marginTop: 16 }}>
        <b>Status nomor CS</b>
        <span>{savedPhone ? '+' + savedPhone : 'Belum ada nomor yang disimpan'}</span>
        <small><ShieldCheck size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />Hanya Super Admin yang dapat mengubah nomor. APK mengambil nomor terbaru melalui endpoint publik NcPulsa.</small>
      </div>
      {message && <p className="muted" role="status">{message}</p>}
    </div>
  );
}
