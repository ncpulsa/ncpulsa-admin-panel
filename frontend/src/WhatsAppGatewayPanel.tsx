import { useEffect, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';
import { MessageCircle, RefreshCw, Unplug, Save, Wifi, ShieldCheck } from 'lucide-react';

type Props = { request: (path: string, opts?: RequestInit) => Promise<any> };

export default function WhatsAppGatewayPanel({ request }: Props) {
  const [config, setConfig] = useState<any>(null);
  const [gatewayUrl, setGatewayUrl] = useState('https://node-app-2944bc.subhub.tr');
  const [gatewaySecret, setGatewaySecret] = useState('');
  const [status, setStatus] = useState<any>(null);
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  async function loadConfig() {
    try {
      const value = await request('/api/whatsapp/config');
      setConfig(value);
      if (value.gateway_url) setGatewayUrl(value.gateway_url);
    } catch (error: any) {
      setMessage(error.message || 'Gagal memuat pengaturan Gateway.');
    }
  }

  async function refreshStatus() {
    try {
      const value = await request('/api/whatsapp/status');
      setStatus(value);
      if (value.connected) {
        setQr('');
        return;
      }
      const qrResult = await request('/api/whatsapp/qr');
      setQr(qrResult.qr || qrResult.qr_data_url || '');
    } catch (error: any) {
      setMessage(error.message || 'Gagal membaca status Gateway.');
    }
  }

  useEffect(() => {
    loadConfig();
  }, []);

  useEffect(() => {
    if (!config?.configured) return;
    refreshStatus();
    const timer = window.setInterval(refreshStatus, 3000);
    return () => window.clearInterval(timer);
  }, [config?.configured]);

  async function saveConfig() {
    setBusy(true);
    setMessage('');
    try {
      const result = await request('/api/whatsapp/config', {
        method: 'PUT',
        body: JSON.stringify({ gateway_url: gatewayUrl, gateway_secret: gatewaySecret })
      });
      setGatewaySecret('');
      setMessage(result.message || 'Pengaturan berhasil disimpan.');
      await loadConfig();
    } catch (error: any) {
      setMessage(error.message || 'Gagal menyimpan pengaturan.');
    } finally {
      setBusy(false);
    }
  }

  async function testConnection() {
    setBusy(true);
    setMessage('');
    try {
      const result = await request('/api/whatsapp/test', { method: 'POST', body: '{}' });
      setMessage(result.message || 'Koneksi Gateway berhasil.');
      await refreshStatus();
    } catch (error: any) {
      setMessage(error.message || 'Tes koneksi gagal.');
    } finally {
      setBusy(false);
    }
  }

  async function connect() {
    setBusy(true);
    setMessage('Meminta Gateway membuat QR…');
    setQr('');
    try {
      await request('/api/whatsapp/connect', { method: 'POST', body: '{}' });
      await refreshStatus();
    } catch (error: any) {
      setMessage(error.message || 'Gagal memulai koneksi WhatsApp.');
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      await request('/api/whatsapp/disconnect', { method: 'POST', body: '{}' });
      setQr('');
      setMessage('Sesi WhatsApp diputus.');
      await refreshStatus();
    } catch (error: any) {
      setMessage(error.message || 'Gagal memutus WhatsApp.');
    } finally {
      setBusy(false);
    }
  }

  const connected = Boolean(status?.connected);

  return (
    <div className="panel">
      <div className="panel-head">
        <div>
          <h3><MessageCircle size={19} style={{ verticalAlign: 'middle', marginRight: 8 }} />WhatsApp Gateway NcPulsa</h3>
          <p className="muted">Atur alamat server dan Secret langsung dari panel admin. Secret disimpan terenkripsi di D1.</p>
        </div>
        <span className={connected ? 'pill' : 'pill warn'}>{connected ? 'TERHUBUNG' : 'BELUM TERHUBUNG'}</span>
      </div>

      <div className="form-grid" style={{ marginTop: 16 }}>
        <label>URL Gateway HTTPS
          <input type="url" value={gatewayUrl} onChange={event => setGatewayUrl(event.target.value)} placeholder="https://node-app-2944bc.subhub.tr" />
        </label>
        <label>Secret Gateway
          <input type="password" autoComplete="new-password" value={gatewaySecret} onChange={event => setGatewaySecret(event.target.value)} placeholder={config?.secret_saved ? 'Tersimpan (isi hanya jika ingin mengganti)' : 'Masukkan Secret minimal 32 karakter'} />
        </label>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
        <button className="primary" disabled={busy || !gatewayUrl.trim() || (!config?.secret_saved && gatewaySecret.length < 32)} onClick={saveConfig}>
          <Save size={16} /> {busy ? 'Menyimpan…' : 'Simpan Pengaturan'}
        </button>
        <button className="secondary" disabled={busy || !config?.configured} onClick={testConnection}>
          <Wifi size={16} /> Tes Koneksi
        </button>
        <button className="refresh-icon-button" type="button" disabled={busy} onClick={loadConfig} title="Muat ulang pengaturan WhatsApp Gateway" aria-label="Muat ulang pengaturan WhatsApp Gateway"><RefreshCw size={17} className={busy ? 'refresh-icon-spinning' : ''}/></button>
      </div>

      <div className="quote" style={{ marginTop: 16 }}>
        <b>Status konfigurasi</b>
        <span>{config?.configured ? 'Alamat dan Secret Gateway tersimpan' : 'Belum dikonfigurasi'}</span>
        <small><ShieldCheck size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />Secret tidak pernah ditampilkan kembali. Kosongkan kolom Secret untuk mempertahankan Secret yang sudah tersimpan.</small>
      </div>

      {config?.configured && <>
        <div className="quote" style={{ marginTop: 16 }}>
          <b>Status koneksi WhatsApp</b>
          <span>{connected ? 'WhatsApp berhasil terhubung' : status?.connecting ? 'Sedang menghubungkan…' : 'Belum terhubung'}</span>
          <small>{connected ? 'Nomor pengirim: ' + (status?.phoneNumber || status?.phone || 'Tidak terbaca') : 'Klik Hubungkan WhatsApp untuk membuat QR.'}</small>
        </div>

        {!connected && <div style={{ display: 'grid', placeItems: 'center', padding: 20, minHeight: 230 }}>
          {qr
            ? <><img src={qr} alt="QR WhatsApp" style={{ width: 'min(280px,75vw)', height: 'auto', borderRadius: 12, background: '#fff', padding: 10 }} /><b style={{ marginTop: 12 }}>Pindai dari WhatsApp di ponsel</b></>
            : <p className="muted">QR akan muncul setelah tombol Hubungkan WhatsApp ditekan.</p>}
        </div>}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
          {connected
            ? <button className="secondary" disabled={busy} onClick={() => setConfirmDisconnect(true)}><Unplug size={16} /> Putuskan WhatsApp</button>
            : <button className="primary" disabled={busy} onClick={connect}>Hubungkan WhatsApp</button>}
          <button className="refresh-icon-button" type="button" disabled={busy} onClick={refreshStatus} title="Perbarui status WhatsApp" aria-label="Perbarui status WhatsApp"><RefreshCw size={17}/></button>
        </div>
      </>}

      <div className="alert" style={{ marginTop: 16 }}>Pindai QR melalui WhatsApp → Perangkat tertaut → Tautkan perangkat. Jangan bagikan QR atau Secret kepada siapa pun.</div>
      {message && <p className="muted" role="status">{message}</p>}
      <ConfirmDialog open={confirmDisconnect} title="Putuskan WhatsApp?" message="Sesi WhatsApp Gateway akan diputus. Untuk menggunakannya kembali, Anda perlu menghubungkan ulang perangkat melalui QR." confirmLabel="Putuskan WhatsApp" danger busy={busy} onCancel={() => setConfirmDisconnect(false)} onConfirm={() => { setConfirmDisconnect(false); void disconnect(); }} />
    </div>
  );
}
