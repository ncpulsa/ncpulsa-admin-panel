import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';

type Props = { request: (path: string, opts?: RequestInit) => Promise<any> };
const API = import.meta.env.VITE_API_BASE_URL || 'https://ncpulsa-api.ncpulsa.workers.dev';

export default function IdentityVerificationPanel({ request }: Props) {
  const [items, setItems] = useState<any[]>([]);
  const [filter, setFilter] = useState('pending');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(null);

  async function load() {
    setBusy(true);
    setMessage('');
    try {
      const result = await request('/api/verification/list?status=' + encodeURIComponent(filter));
      setItems(result.items || []);
    } catch (error: any) {
      setMessage(error.message || 'Gagal memuat verifikasi identitas.');
    } finally { setBusy(false); }
  }

  useEffect(() => { load(); }, [filter]);
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  async function openDocument(row: any, kind: 'ktp' | 'selfie') {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(
        API + '/api/verification/' + encodeURIComponent(row.id) + '/file/' + kind,
        { credentials: 'include', cache: 'no-store' }
      );
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || 'Dokumen gagal dimuat.');
      }
      const blob = await response.blob();
      if (!blob.type.startsWith('image/')) throw new Error('Respons dokumen bukan gambar yang valid.');
      setPreview({
        url: URL.createObjectURL(blob),
        title: (kind === 'ktp' ? 'Foto KTP · ' : 'Foto selfie · ') + row.username
      });
    } catch (error: any) {
      setMessage(error.message || 'Gagal membuka dokumen identitas.');
    } finally { setBusy(false); }
  }

  async function decide(row: any, status: 'approved' | 'rejected') {
    const note = status === 'rejected' ? window.prompt('Tuliskan alasan penolakan (wajib):') : '';
    if (status === 'rejected' && (!note || note.trim().length < 3)) return;
    const confirmText = status === 'approved'
      ? 'Setujui verifikasi identitas ' + row.username + '?'
      : 'Tolak verifikasi identitas ' + row.username + '?';
    if (!window.confirm(confirmText)) return;
    setBusy(true);
    try {
      const result = await request('/api/verification/' + encodeURIComponent(row.id) + '/decision', {
        method: 'POST', body: JSON.stringify({ status, note: note || '' })
      });
      setMessage(result.message || 'Keputusan berhasil disimpan.');
      await load();
    } catch (error: any) {
      setMessage(error.message || 'Keputusan gagal disimpan.');
    } finally { setBusy(false); }
  }

  const label = (status: string) => status === 'approved' ? 'Disetujui' : status === 'rejected' ? 'Ditolak' : 'Menunggu';
  return <div className="panel">
    <div className="panel-head">
      <div><h3><ShieldCheck size={19} style={{ verticalAlign: 'middle', marginRight: 8 }} />Verifikasi Identitas Member</h3>
      <p className="muted">Periksa kecocokan KTP dan selfie sebelum menyetujui akun. Foto diambil dari penyimpanan privat melalui Worker, bukan tautan publik.</p></div>
      <button className="secondary" onClick={load} disabled={busy}><RefreshCw size={16}/> Muat ulang</button>
    </div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '14px 0' }}>
      {['pending','approved','rejected','all'].map(value => <button key={value} className={filter === value ? 'primary' : 'secondary'} disabled={busy} onClick={() => setFilter(value)}>{value === 'pending' ? 'Menunggu' : value === 'approved' ? 'Disetujui' : value === 'rejected' ? 'Ditolak' : 'Semua'}</button>)}
    </div>
    {message && <p className="muted" role="status">{message}</p>}
    {busy ? <div className="center">Memuat data verifikasi…</div> : !items.length ? <div className="empty"><ShieldCheck size={28}/><p>Tidak ada pengajuan pada filter ini.</p></div> :
      <div style={{ display: 'grid', gap: 14 }}>
        {items.map(row => <article key={row.id} className="quote" style={{ gap: 10 }}>
          <div className="panel-head">
            <div><b>{row.username} · {row.member_name || 'Nama akun belum diisi'}</b><small style={{ display: 'block' }}>{row.email || 'Tanpa email'} · {row.phone || 'Tanpa nomor HP'}</small></div>
            <span className={row.status === 'approved' ? 'pill' : row.status === 'rejected' ? 'pill danger' : 'pill warn'}>{label(row.status)}</span>
          </div>
          <div className="form-grid">
            <div><small>Nama pada KTP</small><b style={{ display: 'block' }}>{row.ktp_name || 'Belum terbaca OCR'}</b></div>
            <div><small>NIK</small><b style={{ display: 'block', overflowWrap: 'anywhere' }}>{row.nik || 'Belum terbaca OCR'}</b></div>
            <div><small>Status OCR</small><b style={{ display: 'block' }}>{row.ocr_status === 'completed' ? 'Terbaca' : 'Perlu pemeriksaan manual'}{row.ocr_confidence != null ? ' · ' + Math.round(Number(row.ocr_confidence) * 100) + '%' : ''}</b></div>
            <div><small>Dikirim</small><b style={{ display: 'block' }}>{new Date(row.submitted_at).toLocaleString('id-ID')}</b></div>
            <div><small>Persetujuan privasi</small><b style={{ display: 'block' }}>{row.privacy_consent_at ? new Date(row.privacy_consent_at).toLocaleString('id-ID') : 'Tidak tercatat'}</b></div>
          </div>
          <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
            <button className="secondary" disabled={busy} onClick={() => openDocument(row, 'ktp')}><ExternalLink size={15}/> Lihat KTP</button>
            <button className="secondary" disabled={busy} onClick={() => openDocument(row, 'selfie')}><ExternalLink size={15}/> Lihat selfie</button>
          </div>
          {row.admin_note && <p className="muted">Catatan admin: {row.admin_note}</p>}
          {row.status === 'pending' && <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
            <button className="primary" disabled={busy} onClick={() => decide(row, 'approved')}><CheckCircle2 size={16}/> Setujui</button>
            <button className="secondary" disabled={busy} onClick={() => decide(row, 'rejected')}><XCircle size={16}/> Tolak</button>
          </div>}
        </article>)}
      </div>}
    {preview && <div role="dialog" aria-modal="true" aria-label={preview.title} onClick={() => setPreview(null)} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(8, 20, 30, .82)', display: 'grid', placeItems: 'center', padding: 16 }}>
      <div onClick={event => event.stopPropagation()} style={{ width: 'min(100%, 900px)', maxHeight: '92vh', overflow: 'auto', background: '#fff', borderRadius: 14, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
          <b>{preview.title}</b>
          <button className="secondary" onClick={() => setPreview(null)}>Tutup</button>
        </div>
        <img src={preview.url} alt={preview.title} style={{ display: 'block', maxWidth: '100%', maxHeight: '78vh', objectFit: 'contain', margin: '0 auto' }} />
      </div>
    </div>}
  </div>;
}
