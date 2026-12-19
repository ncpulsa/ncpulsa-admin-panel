import { useEffect, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';
import { RefreshCw } from 'lucide-react';
import { RefreshCw } from 'lucide-react';

const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';
async function request(path: string, options: RequestInit = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const response = await fetch(API + path, { ...options, method, credentials: 'include', headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({ error: 'Respons server tidak valid' }));
  const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  if (!response.ok || data?.ok === false || data?.success === false) {
    const message = data.error || data.message || data.detail || `Permintaan gagal (HTTP ${response.status})`;
    if (mutating) window.dispatchEvent(new CustomEvent('ncpulsa:toast', { detail: { type: 'error', message } }));
    throw new Error(message);
  }
  if (mutating) window.dispatchEvent(new CustomEvent('ncpulsa:toast', { detail: { type: 'success', message: 'Pengaturan provider berhasil diperbarui' } }));
  return data;
}
function rupiah(value: number) { return 'Rp ' + value.toLocaleString('id-ID'); }
function logDisplay(raw: string) {
  try {
    const value = JSON.parse(raw);
    if (value?.type === 'webhook_diagnostic') {
      const labels: Record<string, string> = {
        invalid_or_missing_signature: 'Signature tidak cocok / tidak ada',
        unsupported_event: 'Event bukan create/update',
        unsupported_user_agent: 'User-Agent tidak dikenali',
        missing_data_object: 'Data callback tidak lengkap',
        missing_transaction_fields: 'Field transaksi tidak lengkap',
        transaction_not_found: 'Ref ID transaksi tidak ditemukan',
        transaction_data_mismatch: 'SKU atau tujuan tidak cocok',
        provider_still_pending: 'Provider masih Pending',
        provider_status_unrecognized: 'Status provider tidak dikenali',
        transaction_settled: 'Transaksi berhasil diperbarui',
        duplicate_or_already_settled: 'Transaksi sudah diproses sebelumnya',
        secret_not_configured: 'Secret webhook belum dikonfigurasi',
        secret_decryption_failed: 'Secret gagal dibuka',
        ping_valid: 'Ping webhook valid',
        ping_validation_failed: 'Ping webhook tidak valid',
        invalid_json: 'Body callback bukan JSON'
      };
      const status = value.providerStatus ? ' · Status: ' + value.providerStatus : '';
      const rc = value.rc ? ' · RC: ' + value.rc : '';
      const event = value.event ? ' · Event: ' + value.event : '';
      const settled = value.settlementChanged === true ? ' · Settlement: berubah' : '';
      const skuMatch = typeof value.skuMatches === 'boolean' ? ' · SKU cocok: ' + (value.skuMatches ? 'Ya' : 'Tidak') : '';
      const customerMatch = typeof value.customerNoMatches === 'boolean' ? ' · Nomor tujuan cocok: ' + (value.customerNoMatches ? 'Ya' : 'Tidak') : '';
      const productType = value.productType ? ' · Jenis: ' + value.productType : '';
      const classified = value.classifiedStatus ? ' · Klasifikasi: ' + value.classifiedStatus : '';
      return (labels[value.reason] || value.reason || 'Callback') + event + status + rc + skuMatch + customerMatch + productType + classified + settled;
    }
  } catch {}
  return raw;
}

type PendingConfirm = { title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => void };

export default function DigiflazzPanel() {
  const [credentials, setCredentials] = useState<any>(null);
  const [providerStatus, setProviderStatus] = useState<any>(null);
  const [productionEnabled, setProductionEnabled] = useState(false);
  const [switchLoading, setSwitchLoading] = useState(false);
  const [balance, setBalance] = useState<any>(null);
  const [webhook, setWebhook] = useState<any>(null);
  const [webhookIdInput, setWebhookIdInput] = useState('');
  const [webhookSaving, setWebhookSaving] = useState(false);
  const [webhookSecretInput, setWebhookSecretInput] = useState('');
  const [webhookSecretSaving, setWebhookSecretSaving] = useState(false);
  const [webhookPingLoading, setWebhookPingLoading] = useState(false);
  const [logs, setLogs] = useState<any[]>([]);
  const [callbacks, setCallbacks] = useState<any[]>([]);
  const [callbackPage, setCallbackPage] = useState(1);
  const [logPage, setLogPage] = useState(1);
  const pageSize = 10;
  const callbackPages = Math.max(1, Math.ceil(callbacks.length / pageSize));
  const logPages = Math.max(1, Math.ceil(logs.length / pageSize));
  const visibleCallbacks = callbacks.slice((callbackPage - 1) * pageSize, callbackPage * pageSize);
  const visibleLogs = logs.slice((logPage - 1) * pageSize, logPage * pageSize);
  const [loading, setLoading] = useState(true);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  async function refreshLogs() {
    const [logData, callbackData] = await Promise.all([
      request('/api/provider/digiflazz/logs'),
      request('/api/provider/digiflazz/callback/status')
    ]);
    setLogs(logData.items || []);
    setCallbacks(callbackData.recent || []);
    setLogPage(1);
    setCallbackPage(1);
  }

  async function refresh() {
    const [credentialData, statusData, controlData, webhookData, logData] = await Promise.all([
      request('/api/provider/digiflazz/credentials'),
      request('/api/provider/digiflazz/status'),
      request('/api/provider/digiflazz/control'),
      request('/api/provider/digiflazz/webhook/status'),
      request('/api/provider/digiflazz/logs'),
      request('/api/provider/digiflazz/callback/status')
    ]);
    setCredentials(credentialData);
    setProviderStatus(statusData);
    setProductionEnabled(Boolean(controlData.productionEnabled));
    setWebhook(webhookData);
    setWebhookIdInput(webhookData.webhookId || '');
    setLogs(logData.items || []);
    try { setBalance(await request('/api/provider/digiflazz/balance')); }
    catch (e: any) { setBalance({ balance: null, message: e.message || 'Saldo belum dapat dibaca.' }); }
    finally { await refreshLogs().catch(() => undefined); }
  }
  useEffect(() => { refresh().catch(e => setMessage(e.message)).finally(() => setLoading(false)); }, []);
  function setProductionMode(enabled: boolean) {
    if (enabled && !providerStatus?.connectionReady) {
      setMessage('Production belum bisa diaktifkan. Pastikan seluruh pemeriksaan koneksi Digiflazz berstatus Siap.');
      return;
    }
    setPendingConfirm({
      title: enabled ? 'Aktifkan Mode Production' : 'Matikan Mode Production',
      message: enabled
        ? 'Pembelian member akan dikirim sebagai transaksi sungguhan dan dapat memotong saldo Digiflazz. Pastikan seluruh pengaturan sudah benar.'
        : 'Pembelian baru akan langsung ditolak, sementara katalog tetap tersedia.',
      confirmLabel: enabled ? 'Aktifkan Production' : 'Matikan Production',
      danger: !enabled,
      onConfirm: () => { void applyProductionMode(enabled); }
    });
  }
  async function applyProductionMode(enabled: boolean) {
    setSwitchLoading(true); setMessage('');
    try {
      const result = await request('/api/provider/digiflazz/control', {
        method: 'PATCH',
        body: JSON.stringify({ enabled })
      });
      setProductionEnabled(Boolean(result.productionEnabled));
      await refresh();
      setMessage(enabled ? 'Mode Production berhasil diaktifkan.' : 'Mode Production berhasil dimatikan. Katalog tetap berjalan.');
    } catch (e: any) {
      setMessage(e.message || 'Gagal mengubah Mode Production.');
    } finally {
      setSwitchLoading(false);
    }
  }

  async function saveWebhookId() {
    const id = webhookIdInput.trim();
    if (id.length < 4 || id.length > 128) { setMessage('ID webhook wajib 4–128 karakter.'); return; }
    setWebhookSaving(true); setMessage('');
    try {
      await request('/api/provider/digiflazz/webhook/config', { method: 'PATCH', body: JSON.stringify({ webhookId: id }) });
      await refresh();
      setMessage('ID webhook berhasil disimpan di panel NcPulsa.');
    } catch (e: any) { setMessage(e.message || 'Gagal menyimpan ID webhook.'); }
    finally { setWebhookSaving(false); }
  }

  async function saveWebhookSecret() {
    const secret = webhookSecretInput.trim();
    if (secret.length < 32 || secret.length > 512) { setMessage('Secret HMAC-SHA1 wajib 32–512 karakter.'); return; }
    setWebhookSecretSaving(true); setMessage('');
    try {
      await request('/api/provider/digiflazz/webhook/secret', { method: 'POST', body: JSON.stringify({ secret }) });
      setWebhookSecretInput('');
      await refresh();
      setMessage('Secret Webhook berhasil disimpan secara terenkripsi. Nilainya tidak ditampilkan kembali.');
    } catch (e: any) { setMessage(e.message || 'Gagal menyimpan Secret Webhook.'); }
    finally { setWebhookSecretSaving(false); }
  }

  async function testWebhookPing() {
    setWebhookPingLoading(true);
    setMessage('Mengirim permintaan ping ke Digiflazz…');
    try {
      const result = await request('/api/provider/digiflazz/webhook/ping', { method: 'POST', body: JSON.stringify({}) });
      // Show the ping response immediately. A full refresh also checks the live
      // balance and can delay or hide this result if an unrelated request stalls.
      setMessage(result.message || 'Ping telah diminta. Periksa riwayat callback untuk hasil penerimaannya.');
      await refreshLogs().catch((e: any) => {
        setMessage((result.message || 'Ping telah diminta.') + ' Namun riwayat belum berhasil dimuat: ' + (e.message || 'gagal memuat log.'));
      });
    } catch (e: any) {
      setMessage(e.message || 'Tes ping webhook gagal.');
      await refreshLogs().catch(() => undefined);
    } finally {
      setWebhookPingLoading(false);
    }
  }

  async function loadBalance() {
    setBalanceLoading(true); setMessage('');
    try { setBalance(await request('/api/provider/digiflazz/balance')); }
    catch (e: any) { setMessage(e.message); setBalance({ balance: null, message: e.message || 'Saldo belum dapat dibaca.' }); }
    finally {
      await refreshLogs().catch(() => undefined);
      setBalanceLoading(false);
    }
  }

  const checks = [
    ['Production Worker', providerStatus?.checks?.workerProductionGate],
    ['Username + API Key Buyer', providerStatus?.checks?.apiBuyerCredentials],
    ['URL PHP relay HTTPS', providerStatus?.checks?.relayUrlConfigured],
    ['Secret PHP relay', providerStatus?.checks?.relaySecretConfigured],
    ['Koneksi relay aktif', providerStatus?.checks?.relayHealthy],
    ['Secret webhook HMAC-SHA1', providerStatus?.checks?.webhookSecret],
    ['ID webhook terdaftar', providerStatus?.checks?.webhookId]
  ];
  return <section className="panel provider-settings" style={{ marginTop: 24 }}>
    <h3>Jalur Transaksi · Digiflazz Buyer API Production</h3>
    <p className="muted">Seluruh request Buyer API Production—katalog, cek saldo, transaksi prabayar, inquiry dan pembayaran pascabayar—dikirim melalui PHP relay NcPulsa. Webhook status masuk langsung ke Cloudflare Worker.</p>

    <div className="secret-help">
      <div className="panel-head">
        <b>Kontrol Mode Production</b>
        <span className={productionEnabled ? 'pill' : 'pill warn'}>{productionEnabled ? 'PRODUCTION AKTIF' : 'PRODUCTION NONAKTIF'}</span>
      </div>
      <p className="muted tiny">Pengaturan ini mengontrol transaksi pembelian sungguhan dari aplikasi member. Mode katalog LIVE dan 557 data produk tidak dihapus atau dinonaktifkan saat Production dimatikan.</p>
      <div className="panel-head">
        <b>{productionEnabled ? 'Transaksi Production sedang dibuka' : 'Transaksi Production sedang dikunci'}</b>
        <button className={productionEnabled ? 'mini-action reject' : 'mini-action approve'}
          disabled={switchLoading || (!productionEnabled && !providerStatus?.connectionReady)}
          onClick={() => setProductionMode(!productionEnabled)}>
          {switchLoading ? 'Menyimpan…' : productionEnabled ? 'Matikan Production' : 'Aktifkan Production'}
        </button>
      </div>
      {!productionEnabled && !providerStatus?.connectionReady && <p className="muted tiny">Tombol aktivasi terkunci sampai semua pemeriksaan koneksi, kredensial, relay, dan webhook siap.</p>}
      <p className="muted tiny">Hanya akun Super Admin atau Developer yang dapat mengubah pengaturan ini. Perubahan dicatat ke Audit Log.</p>
    </div>

    <div className="secret-help">
      <div className="panel-head"><b>Status jalur transaksi utama</b><button className="refresh-icon-button" type="button" disabled={loading} onClick={() => { setLoading(true); refresh().catch(e => setMessage(e.message)).finally(() => setLoading(false)); }} title="Perbarui status jalur transaksi" aria-label="Perbarui status jalur transaksi"><RefreshCw size={17} className={loading ? 'refresh-icon-spinning' : ''}/></button></div>
      <p><b>{providerStatus?.workerChecksReady ? 'Jalur API siap' : 'Belum siap'}</b></p>
      {checks.map(([label, ready]: any) => <p className="muted tiny" key={label}>{label}: <b>{ready ? 'Siap' : 'Belum siap'}</b></p>)}
      <p className="muted tiny">{providerStatus?.message || 'Status belum diperiksa.'}</p>
      <p className="muted tiny">Kredensial dibaca langsung dari menu API Katalog. Username: <b>{credentials?.username || '—'}</b> · API Key: <b>{credentials?.productionConfigured ? 'Tersimpan terenkripsi' : 'Belum tersimpan'}</b>.</p>
      <p className="muted tiny">Untuk mengganti Username atau API Key, gunakan menu API Katalog. Kredensial tidak disimpan dua kali.</p>
    </div>

    <div className="secret-help">
      <div className="panel-head"><b>Saldo Digiflazz (live)</b><button className="mini-action" disabled={balanceLoading} onClick={loadBalance}>{balanceLoading ? 'Memuat…' : 'Cek saldo sekarang'}</button></div>
      {balance?.balance !== null && balance?.balance !== undefined
        ? <><h2>{rupiah(Number(balance.balance))}</h2><p className="muted tiny">Saldo provider diperiksa melalui endpoint cek-saldo lewat PHP relay pada {balance.observed_at ? new Date(balance.observed_at).toLocaleString('id-ID') : '—'}.</p></>
        : <p className="muted tiny">{balance?.message || 'Saldo belum dapat dibaca.'}</p>}
    </div>

    <div className="secret-help">
      <b>Webhook status transaksi Digiflazz</b>
      <p className="muted tiny">URL yang didaftarkan pada menu Atur Koneksi → API → Webhook:</p>
      <code style={{ display: 'block', overflowWrap: 'anywhere', padding: 10, borderRadius: 8, background: 'var(--surface, #f3f6fb)' }}>{webhook?.endpoint || API + '/api/provider/digiflazz/webhook'}</code>
      <p className="muted tiny">Secret webhook HMAC-SHA1: <b>{webhook?.webhookSecretConfigured ? 'Siap' : 'Belum siap'}</b>. Secret tetap diverifikasi oleh Worker dan tidak perlu dimasukkan ulang di sini.</p>
      <label style={{display:'block',marginTop:12}}>Secret Webhook HMAC-SHA1
        <input type="password" autoComplete="new-password" value={webhookSecretInput} onChange={e=>setWebhookSecretInput(e.target.value)} placeholder={webhook?.webhookSecretConfigured ? 'Secret sudah tersimpan · isi hanya jika ingin mengganti' : 'Masukkan secret HMAC-SHA1 dari Digiflazz'} maxLength={512} />
      </label>
      <button className="primary" style={{marginTop:10}} disabled={webhookSecretSaving || webhookSecretInput.trim().length < 32} onClick={saveWebhookSecret}>{webhookSecretSaving ? 'Menyimpan…' : webhook?.webhookSecretConfigured ? 'Ganti Secret Webhook' : 'Simpan Secret Webhook'}</button>
      <p className="muted tiny">Status Secret: <b>{webhook?.webhookSecretConfigured ? 'Sudah tersimpan terenkripsi' : 'Belum tersimpan'}</b>. Secret tidak pernah dikirim kembali ke browser setelah disimpan.</p>
      <button className="primary" style={{marginTop:10}} disabled={webhookPingLoading || !webhook?.webhookIdConfigured} onClick={testWebhookPing}>{webhookPingLoading ? 'Mengirim ping…' : 'Tes Ping Webhook Digiflazz'}</button>
      <p className="muted tiny">Tes ini memanggil Ping Endpoint resmi Digiflazz. Keberhasilan permintaan ping belum dianggap callback berfungsi sampai riwayat menunjukkan ping diterima Worker dengan HTTP 200.</p>
      <label style={{display:'block',marginTop:12}}>ID webhook terdaftar
        <input value={webhookIdInput} onChange={e=>setWebhookIdInput(e.target.value)} placeholder="Masukkan ID webhook Digiflazz" maxLength={128} />
      </label>
      <button className="primary" style={{marginTop:10}} disabled={webhookSaving || webhookIdInput.trim().length < 4} onClick={saveWebhookId}>{webhookSaving ? 'Menyimpan…' : 'Simpan ID Webhook'}</button>
      <p className="muted tiny">ID disimpan di database NcPulsa. Tidak perlu membuka Cloudflare untuk mengisi ID. Kesiapan webhook: <b>{webhook?.ready ? 'Siap' : 'Belum siap'}</b>. Signature HMAC-SHA1 diverifikasi sebelum status transaksi diproses.</p>
      <p className="muted tiny">Webhook membantu menerima status sukses/gagal secara realtime. Jika webhook belum dikonfigurasi, status tetap dapat diperiksa melalui endpoint status Digiflazz sesuai batas interval provider.</p>
    </div>

    <div className="secret-help">
      <div className="panel-head">
        <b>Riwayat Callback Masuk Digiflazz</b>
        <button className="refresh-icon-button" type="button" disabled={loading} onClick={() => refreshLogs().catch(e => setMessage(e.message))} title="Muat ulang riwayat callback" aria-label="Muat ulang riwayat callback"><RefreshCw size={17}/></button>
      </div>
      <p className="muted tiny">Daftar ini hanya menampilkan request yang benar-benar masuk ke endpoint webhook Worker, terpisah dari permintaan API keluar seperti Tes Ping.</p>
      {!callbacks.length ? <p className="muted tiny">Belum ada callback masuk yang tercatat.</p> :
        <div className="table-wrap"><table><thead><tr><th>Waktu</th><th>Ref / Jenis</th><th>HTTP</th><th>Hasil pemeriksaan</th></tr></thead><tbody>
          {visibleCallbacks.map((item: any) => <tr key={item.id}>
            <td>{new Date(item.created_at).toLocaleString('id-ID')}</td>
            <td>{item.request_ref}</td>
            <td><b>{item.http_status}</b></td>
            <td style={{minWidth:240,maxWidth:420,whiteSpace:'normal',overflowWrap:'anywhere'}}>
              <div style={{fontWeight:600,marginBottom:6}}>{logDisplay(String(item.response_body || ''))}</div>
              <details>
                <summary style={{cursor:'pointer',color:'var(--primary,#2563eb)',fontWeight:600}}>Buka log lengkap</summary>
                <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxWidth:'min(78vw,560px)',maxHeight:320,overflowY:'auto',padding:10,marginTop:8,borderRadius:8,background:'var(--surface,#f3f6fb)',fontSize:12}}>{(() => { try { return JSON.stringify(JSON.parse(String(item.response_body || '')), null, 2); } catch { return String(item.response_body || 'Tidak ada detail respons'); } })()}</pre>
              </details>
            </td>
          </tr>)}
        </tbody></table></div>}
      {callbacks.length > pageSize && <div className="panel-head" style={{marginTop:12}}><small className="muted">Menampilkan {(callbackPage-1)*pageSize+1}–{Math.min(callbackPage*pageSize,callbacks.length)} dari {callbacks.length} callback</small><div style={{display:'flex',gap:8,alignItems:'center'}}><button className="secondary" disabled={callbackPage<=1} onClick={()=>setCallbackPage(p=>Math.max(1,p-1))}>Sebelumnya</button><small>{callbackPage}/{callbackPages}</small><button className="secondary" disabled={callbackPage>=callbackPages} onClick={()=>setCallbackPage(p=>Math.min(callbackPages,p+1))}>Berikutnya</button></div></div>}
    </div>

    <div className="secret-help">
      <b>Riwayat request API terbaru</b>
      {!logs.length ? <p className="muted tiny">Belum ada request API yang tercatat.</p> :
        <div className="table-wrap"><table><thead><tr><th>Waktu</th><th>Ref ID</th><th>HTTP</th><th>Detail / alasan</th></tr></thead><tbody>
          {visibleLogs.map((item: any) => <tr key={item.id}>
            <td>{new Date(item.created_at).toLocaleString('id-ID')}</td>
            <td>{item.request_ref}</td><td>{item.http_status}</td>
            <td style={{maxWidth:360,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{logDisplay(String(item.response_body || ''))}</td>
          </tr>)}
        </tbody></table></div>}
      {logs.length > pageSize && <div className="panel-head" style={{marginTop:12}}><small className="muted">Menampilkan {(logPage-1)*pageSize+1}–{Math.min(logPage*pageSize,logs.length)} dari {logs.length} log</small><div style={{display:'flex',gap:8,alignItems:'center'}}><button className="secondary" disabled={logPage<=1} onClick={()=>setLogPage(p=>Math.max(1,p-1))}>Sebelumnya</button><small>{logPage}/{logPages}</small><button className="secondary" disabled={logPage>=logPages} onClick={()=>setLogPage(p=>Math.min(logPages,p+1))}>Berikutnya</button></div></div>}
    </div>
    {message && <p className="muted tiny">{message}</p>}
    <ConfirmDialog open={!!pendingConfirm} title={pendingConfirm?.title || ''} message={pendingConfirm?.message || ''} confirmLabel={pendingConfirm?.confirmLabel || 'Konfirmasi'} danger={pendingConfirm?.danger} busy={switchLoading} onCancel={() => setPendingConfirm(null)} onConfirm={() => { const action = pendingConfirm?.onConfirm; setPendingConfirm(null); action?.(); }} />
  </section>;
}
