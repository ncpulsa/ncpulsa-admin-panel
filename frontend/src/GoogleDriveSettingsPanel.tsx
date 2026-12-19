import { useEffect, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';
import { HardDrive, Link2, RefreshCw, Save, ShieldCheck, Unplug } from 'lucide-react';

type Props = { request: (path: string, opts?: RequestInit) => Promise<any> };
const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';

export default function GoogleDriveSettingsPanel({ request }: Props) {
  const [config, setConfig] = useState<any>(null);
  const [status, setStatus] = useState<any>(null);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  async function load() {
    try {
      const value = await request('/api/drive/config');
      setConfig(value);
      if (value.client_id) setClientId(value.client_id);
      const current = await request('/api/drive/status');
      setStatus(current);
    } catch (error: any) {
      setMessage(error.message || 'Gagal memuat pengaturan Google Drive.');
    }
  }

  useEffect(() => { load(); }, []);

  async function save() {
    setBusy(true);
    setMessage('');
    try {
      const result = await request('/api/drive/config', {
        method: 'PUT',
        body: JSON.stringify({ client_id: clientId.trim(), client_secret: clientSecret.trim() })
      });
      setClientSecret('');
      setMessage(result.message || 'Kredensial Google Drive tersimpan.');
      await load();
    } catch (error: any) {
      setMessage(error.message || 'Gagal menyimpan kredensial Google Drive.');
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    setBusy(true);
    try {
      const current = await request('/api/drive/status');
      setStatus(current);
      setMessage(current.message || 'Status diperbarui.');
    } catch (error: any) {
      setMessage(error.message || 'Gagal memeriksa koneksi Google Drive.');
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      const result = await request('/api/drive/disconnect', { method: 'POST', body: '{}' });
      setMessage(result.message || 'Akun Google Drive dilepas.');
      await load();
    } catch (error: any) {
      setMessage(error.message || 'Gagal melepas akun Google Drive.');
    } finally {
      setBusy(false);
    }
  }

  const connected = Boolean(status?.connected);
  const ready = Boolean(config?.configured);

  return (
    <div className="panel">
      <div className="panel-head">
        <div>
          <h3><HardDrive size={19} style={{ verticalAlign: 'middle', marginRight: 8 }} />Penyimpanan Google Drive</h3>
          <p className="muted">Gunakan ruang Google Drive akun Gmail untuk menyimpan dokumen verifikasi secara privat. Kredensial OAuth dienkripsi di Cloudflare D1.</p>
        </div>
        <span className={connected ? 'pill' : 'pill warn'}>{connected ? 'TERHUBUNG' : 'BELUM TERHUBUNG'}</span>
      </div>

      <div className="form-grid" style={{ marginTop: 16 }}>
        <label>Google OAuth Client ID
          <input type="text" value={clientId} onChange={event => setClientId(event.target.value)} placeholder="...apps.googleusercontent.com" autoComplete="off" />
        </label>
        <label>Google OAuth Client Secret
          <input type="password" value={clientSecret} onChange={event => setClientSecret(event.target.value)} placeholder={config?.secret_saved ? 'Tersimpan (isi hanya untuk mengganti)' : 'Tempel Client Secret Web'} autoComplete="new-password" />
        </label>
      </div>

      <div className="quote" style={{ marginTop: 14 }}>
        <b>Redirect URI yang harus terdaftar di Google Cloud</b>
        <span style={{ overflowWrap: 'anywhere' }}>https://ncpulsa-api.ncpulsa.workers.dev/api/drive/oauth/callback</span>
        <small>Gunakan OAuth Client tipe Web Application pada proyek Google Cloud NcPulsa. Jangan ubah OAuth Client Firebase untuk login member.</small>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
        <button className="primary" disabled={busy || !clientId.trim() || (!config?.secret_saved && !clientSecret.trim())} onClick={save}>
          <Save size={16} /> {busy ? 'Menyimpan…' : 'Simpan Kredensial'}
        </button>
        <a className="secondary" href={API + '/api/drive/oauth/start'} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, textDecoration: 'none', opacity: ready ? 1 : .5, pointerEvents: ready ? 'auto' : 'none' }}>
          <Link2 size={16} /> Hubungkan Akun Google
        </a>
        <button className="secondary" disabled={busy || !ready} onClick={refresh}><RefreshCw size={16} /> Periksa Koneksi</button>
        {connected && <button className="secondary" disabled={busy} onClick={() => setConfirmDisconnect(true)}><Unplug size={16} /> Lepaskan Akun</button>}
      </div>

      <div className="quote" style={{ marginTop: 16 }}>
        <b>Status konfigurasi</b>
        <span>{ready ? 'Client ID dan Client Secret tersimpan' : 'Kredensial belum diatur'}</span>
        <small><ShieldCheck size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />Client Secret dan refresh token tidak pernah ditampilkan kembali. File Google Drive tidak dibuat publik atau dibagikan dengan tautan publik.</small>
      </div>

      {status && <div className="quote" style={{ marginTop: 12 }}>
        <b>Status akun Google</b>
        <span>{connected ? 'Terhubung' : ready ? 'Belum terhubung' : 'Menunggu konfigurasi'}</span>
        <small>{status.google_email ? 'Akun: ' + status.google_email + ' · ' : ''}{status.message || 'Simpan kredensial lalu hubungkan akun Google.'}</small>
      </div>}
      {message && <p className="muted" role="status">{message}</p>}
      <ConfirmDialog open={confirmDisconnect} title="Lepaskan Google Drive?" message="Akun Google Drive akan dilepaskan dari NcPulsa. File yang sudah tersimpan di Google Drive tidak akan dihapus." confirmLabel="Lepaskan Akun" danger busy={busy} onCancel={() => setConfirmDisconnect(false)} onConfirm={() => { setConfirmDisconnect(false); void disconnect(); }} />
    </div>
  );
}
