import { useEffect, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';
import { CheckCircle2, ExternalLink, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';

type Props = { request: (path: string, options?: RequestInit) => Promise<any> };
type Verification = {
  id: string; user_id: string; nik_last4: string | null; nik: string | null; ktp_name: string | null;
  ocr_status: string | null; ocr_confidence: number | null; privacy_consent_at: string | null;
  status: 'pending' | 'approved' | 'rejected';
  submitted_at: string | null; reviewed_at: string | null; review_note: string | null;
  username: string; name: string | null; phone: string | null; email: string | null; reviewer: string | null;
};
type Preview = { url: string; title: string };

const stamp = (value: string | null) => value ? new Date(value).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',timeZone:'Asia/Jakarta'}) : '—';
const statusLabel = (value: Verification['status']) =>
  value === 'approved' ? 'Premium · Disetujui' : value === 'rejected' ? 'Ditolak' : 'Menunggu review';

export default function IdentityVerificationPanel({ request }: Props) {
  const [items, setItems] = useState<Verification[]>([]);
  const [filter, setFilter] = useState('pending');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [page, setPage] = useState(1);
  const [decisionDraft, setDecisionDraft] = useState<{row:Verification;decision:'approved'|'rejected'}|null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [confirmDecision, setConfirmDecision] = useState(false);
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const visibleItems = items.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(current => Math.min(current, totalPages)); }, [totalPages]);

  async function load() {
    setBusy(true);
    setMessage('');
    try {
      const query = new URLSearchParams({ limit: '100' });
      if (filter) query.set('status', filter);
      const result = await request('/api/verification/list?status=' + encodeURIComponent(filter || 'all') + '&limit=100');
      setItems(result.items || []);
    } catch (error: any) {
      setMessage(error.message || 'Gagal memuat verifikasi identitas.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { setPage(1); load(); }, [filter]);
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  async function openDocument(row: Verification, kind: 'ktp' | 'selfie') {
    setBusy(true);
    setMessage('');
    try {
      const blob = await request(
        '/api/verification/' + encodeURIComponent(row.id) + '/file/' + kind
      );
      if (!(blob instanceof Blob) || !blob.type.startsWith('image/')) {
        throw new Error('Respons dokumen bukan gambar yang valid.');
      }
      setPreview({
        url: URL.createObjectURL(blob),
        title: (kind === 'ktp' ? 'Foto KTP · ' : 'Foto selfie · ') + row.username
      });
    } catch (error: any) {
      setMessage(error.message || 'Gagal membuka dokumen identitas.');
    } finally {
      setBusy(false);
    }
  }

  function decide(row: Verification, decision: 'approved' | 'rejected') {
    setDecisionDraft({row,decision});
    setDecisionNote('');
    setConfirmDecision(false);
  }

  async function submitDecision() {
    if (!decisionDraft || busy) return;
    const {row,decision} = decisionDraft;
    if (decision === 'rejected' && decisionNote.trim().length < 3) {
      setMessage('Alasan penolakan wajib diisi minimal 3 karakter.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await request('/api/verification/' + encodeURIComponent(row.id) + '/decision', {
        method: 'POST',
        body: JSON.stringify({ status: decision, note: decisionNote.trim() })
      });
      setMessage(decision === 'approved' ? 'Verifikasi berhasil disetujui.' : 'Verifikasi berhasil ditolak.');
      setDecisionDraft(null);
      setConfirmDecision(false);
      await load();
    } catch (error: any) {
      setMessage(error.message || 'Keputusan gagal disimpan.');
    } finally {
      setBusy(false);
    }
  }

  const filters = [
    { value: 'pending', label: 'Menunggu review' },
    { value: 'approved', label: 'Disetujui / Premium' },
    { value: 'rejected', label: 'Ditolak' },
    { value: '', label: 'Semua status' }
  ];

  return <div className="panel">
    <div className="panel-head">
      <div>
        <h3><ShieldCheck size={19} style={{ verticalAlign: 'middle', marginRight: 8 }} />Verifikasi Identitas Member</h3>
        <p className="muted">Periksa kecocokan KTP dan selfie sebelum menyetujui akun. Foto hanya diambil dari Google Drive privat melalui Worker, bukan tautan publik.</p>
      </div>
      <button className="refresh-icon-button" type="button" onClick={load} disabled={busy} title="Muat ulang verifikasi identitas" aria-label="Muat ulang verifikasi identitas"><RefreshCw size={17} className={busy ? 'refresh-icon-spinning' : ''}/></button>
    </div>

    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '14px 0' }}>
      {filters.map(item => (
        <button key={item.value || 'all'} className={filter === item.value ? 'primary' : 'secondary'}
          disabled={busy} onClick={() => setFilter(item.value)}>{item.label}</button>
      ))}
    </div>

    {message && <p className="muted" role="status">{message}</p>}
    {busy && !items.length ? <div className="center" role="status" aria-label="Memuat verifikasi identitas"><span className="loading-spinner" /></div> : !items.length ?
      <div className="empty"><ShieldCheck size={28} /><p>Tidak ada pengajuan pada filter ini.</p></div> :
      <div style={{ display: 'grid', gap: 14 }}>
        {visibleItems.map(row => (
          <article key={row.id} className="quote" style={{ gap: 10 }}>
            <div className="panel-head">
              <div>
                <b>{row.username} · {row.name || 'Nama akun belum diisi'}</b>
                <small style={{ display: 'block' }}>{row.email || 'Tanpa email'} · {row.phone || 'Tanpa nomor HP'}</small>
              </div>
              <span className={'pill ' + (row.status === 'approved' ? 'success' : row.status === 'rejected' ? 'danger' : 'warn')}>
                {statusLabel(row.status)}
              </span>
            </div>

            <div className="form-grid">
              <div><small>NIK (data terenkripsi)</small><b style={{ display: 'block' }}>{row.nik || ('•••• •••• •••• ' + (row.nik_last4 || '—'))}</b></div>
              <div><small>Nama sesuai KTP</small><b style={{ display: 'block' }}>{row.ktp_name || 'Belum tersedia pada pengajuan lama'}</b></div>
              <div><small>Status OCR Gemini</small><b style={{ display: 'block' }}>{row.ocr_status || 'Tidak tersedia'}{row.ocr_confidence !== null && row.ocr_confidence !== undefined ? ' · ' + Math.round(row.ocr_confidence * 100) + '%' : ''}</b></div>
              <div><small>Persetujuan privasi</small><b style={{ display: 'block' }}>{stamp(row.privacy_consent_at)}</b></div>
              <div><small>Diajukan</small><b style={{ display: 'block' }}>{stamp(row.submitted_at)}</b></div>
              <div><small>Ditinjau</small><b style={{ display: 'block' }}>{stamp(row.reviewed_at)}</b></div>
              <div><small>Petugas</small><b style={{ display: 'block' }}>{row.reviewer || '—'}</b></div>
            </div>

            <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
              <button className="secondary" disabled={busy} onClick={() => openDocument(row, 'ktp')}>
                <ExternalLink size={15} /> Lihat KTP
              </button>
              <button className="secondary" disabled={busy} onClick={() => openDocument(row, 'selfie')}>
                <ExternalLink size={15} /> Lihat selfie
              </button>
            </div>

            {row.review_note && <p className="muted">Catatan admin: {row.review_note}</p>}
            {row.status === 'pending' && <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
              <button className="primary" disabled={busy} onClick={() => decide(row, 'approved')}>
                <CheckCircle2 size={16} /> Setujui Premium
              </button>
              <button className="secondary" disabled={busy} onClick={() => decide(row, 'rejected')}>
                <XCircle size={16} /> Tolak
              </button>
            </div>}
          </article>
        ))}
      </div>}
      {items.length > pageSize && <div className="panel-head" style={{ marginTop: 14 }}><small className="muted">Menampilkan {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, items.length)} dari {items.length} pengajuan</small><div style={{ display: 'flex', gap: 8 }}><button className="secondary" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Sebelumnya</button><span className="muted">{page}/{totalPages}</span><button className="secondary" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Berikutnya</button></div></div>}

    {decisionDraft && <div role="dialog" aria-modal="true" aria-label={decisionDraft.decision === 'approved' ? 'Setujui verifikasi' : 'Tolak verifikasi'}
      style={{position:'fixed',inset:0,zIndex:1000,background:'rgba(8,20,30,.62)',display:'grid',placeItems:'center',padding:16}}>
      <div className="panel" style={{width:'min(100%,480px)',padding:20}}>
        <div className="panel-head"><h3>{decisionDraft.decision === 'approved' ? 'Setujui Verifikasi Premium' : 'Tolak Verifikasi Identitas'}</h3><button className="secondary" onClick={()=>setDecisionDraft(null)} disabled={busy}>Tutup</button></div>
        <p className="muted">Member: <b>{decisionDraft.row.username}</b></p>
        <label style={{display:'grid',gap:6}}>Catatan admin {decisionDraft.decision === 'rejected' ? '(wajib)' : '(opsional)'}
          <textarea rows={4} maxLength={500} value={decisionNote} onChange={e=>setDecisionNote(e.target.value)} placeholder={decisionDraft.decision === 'rejected' ? 'Tuliskan alasan penolakan minimal 3 karakter…' : 'Catatan untuk member (opsional)…'} />
        </label>
        {decisionDraft.decision === 'rejected' && <small className="muted">Alasan penolakan akan disimpan bersama keputusan verifikasi.</small>}
        <div className="heading-actions" style={{justifyContent:'flex-end',marginTop:16}}>
          <button className="secondary" onClick={()=>setDecisionDraft(null)} disabled={busy}>Batal</button>
          <button className={decisionDraft.decision === 'rejected' ? 'mini-action reject' : 'primary'} onClick={()=>void submitDecision()} disabled={busy || (decisionDraft.decision === 'rejected' && decisionNote.trim().length < 3)}>{busy?'Menyimpan…':decisionDraft.decision === 'approved'?'Setujui Premium':'Tolak Verifikasi'}</button>
        </div>
      </div>
    </div>}
    {preview && <div role="dialog" aria-modal="true" aria-label={preview.title}
      onClick={() => setPreview(null)}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(8, 20, 30, .82)', display: 'grid', placeItems: 'center', padding: 16 }}>
      <div onClick={event => event.stopPropagation()}
        style={{ width: 'min(100%, 900px)', maxHeight: '92vh', overflow: 'auto', background: '#fff', borderRadius: 14, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
          <b>{preview.title}</b>
          <button className="secondary" onClick={() => setPreview(null)}>Tutup</button>
        </div>
        <img src={preview.url} alt={preview.title}
          style={{ display: 'block', maxWidth: '100%', maxHeight: '78vh', objectFit: 'contain', margin: '0 auto' }} />
      </div>
    </div>}
  </div>;
}
