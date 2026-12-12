import { Hono } from 'hono';
import type { Env } from './types';
import { auth, audit, decryptSecret, isAllowedAppOrigin } from './security';
import { downloadPrivateDriveFile } from './google-drive';
import { notifyMember } from './firebase-push';

const routes = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
routes.use('*', auth);

function canReview(c: any): boolean {
  const admin = c.get('admin');
  return admin?.role === 'Super Admin' || admin?.permissions?.includes('users.manage');
}

function privateAdminOrigin(c: any): boolean {
  return isAllowedAppOrigin(c.req.header('Origin'), c.env.APP_ORIGIN, c.env.APP_ALLOWED_ORIGINS);
}

routes.get('/list', async c => {
  c.header('Cache-Control', 'private, no-store, max-age=0');
  if (!canReview(c)) return c.json({ error: 'Tidak memiliki izin memeriksa verifikasi identitas.' }, 403);
  if (!privateAdminOrigin(c)) return c.json({ error: 'Asal permintaan tidak diizinkan untuk melihat data identitas.' }, 403);
  const status = String(c.req.query('status') || 'pending');
  if (!['pending', 'approved', 'rejected', 'all'].includes(status)) return c.json({ error: 'Filter status tidak valid.' }, 400);
  const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') || 100)));
  const where = status === 'all' ? '' : 'WHERE v.status=?';
  const query = `
    SELECT v.id,v.user_id,v.nik_last4,v.nik_encrypted,v.ktp_name_encrypted,
      v.ocr_status,v.ocr_confidence,v.privacy_consent_at,v.status,
      v.submitted_at,v.reviewed_at,v.review_note,
      u.username,u.name,u.phone,u.email,a.username reviewer
    FROM member_identity_verifications v
    JOIN users u ON u.id=v.user_id
    LEFT JOIN admins a ON a.id=v.reviewed_by
    ${where}
    ORDER BY CASE v.status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END,
      v.submitted_at DESC
    LIMIT ?`;
  const rows = status === 'all'
    ? await c.env.DB.prepare(query).bind(limit).all<any>()
    : await c.env.DB.prepare(query).bind(status, limit).all<any>();
  const items = await Promise.all((rows.results || []).map(async (row: any) => {
    const [nik, ktp_name] = await Promise.all([
      row.nik_encrypted ? decryptSecret(String(row.nik_encrypted), c.env.SESSION_SECRET).catch(() => null) : null,
      row.ktp_name_encrypted ? decryptSecret(String(row.ktp_name_encrypted), c.env.SESSION_SECRET).catch(() => null) : null
    ]);
    const item = { ...row, nik, ktp_name, admin_note: row.review_note || null };
    delete item.nik_encrypted;
    delete item.ktp_name_encrypted;
    return item;
  }));
  return c.json({ items });
});

routes.get('/:id/file/:kind', async c => {
  c.header('Cache-Control', 'private, no-store, max-age=0');
  if (!canReview(c)) return c.json({ error: 'Tidak memiliki izin membuka dokumen identitas.' }, 403);
  if (!privateAdminOrigin(c)) return c.json({ error: 'Asal permintaan tidak diizinkan untuk membuka dokumen identitas.' }, 403);
  const kind = c.req.param('kind');
  if (!['ktp', 'selfie'].includes(kind)) return c.json({ error: 'Jenis dokumen tidak valid.' }, 400);
  const column = kind === 'ktp' ? 'capture_object_key' : 'selfie_object_key';
  const row = await c.env.DB.prepare(`SELECT ${column} AS file_id FROM member_identity_verifications WHERE id=?`)
    .bind(c.req.param('id')).first<{ file_id: string | null }>();
  if (!row?.file_id) return c.json({ error: 'Dokumen tidak ditemukan.' }, 404);
  try {
    const response = await downloadPrivateDriveFile(c.env, String(row.file_id));
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength < 4 || bytes.byteLength > 8 * 1024 * 1024) return c.json({ error: 'Ukuran dokumen identitas tidak valid.' }, 415);
    const signature = new Uint8Array(bytes.slice(0, 3));
    if (signature[0] !== 0xff || signature[1] !== 0xd8 || signature[2] !== 0xff) return c.json({ error: 'Dokumen bukan gambar JPEG yang valid.' }, 415);
    await audit(c, 'identity_verification.photo_view', 'member_identity_verification', c.req.param('id'), { kind });
    return new Response(bytes, { headers: {
      'Content-Type': 'image/jpeg', 'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    } });
  } catch (error) {
    console.error('IDENTITY_DOCUMENT_PROXY_FAILED', error instanceof Error ? error.message : 'unknown');
    return c.json({ error: 'Dokumen tidak dapat diambil dari Google Drive privat.' }, 502);
  }
});

routes.post('/:id/decision', async c => {
  if (!canReview(c)) return c.json({ error: 'Tidak memiliki izin memeriksa verifikasi identitas.' }, 403);
  if (!privateAdminOrigin(c)) return c.json({ error: 'Asal permintaan tidak diizinkan.' }, 403);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const status = String(body.status || '');
  const note = String(body.note || '').trim().slice(0, 500);
  if (!['approved', 'rejected'].includes(status)) return c.json({ error: 'Keputusan harus approved atau rejected.' }, 400);
  if (status === 'rejected' && note.length < 3) return c.json({ error: 'Alasan penolakan minimal 3 karakter.' }, 400);
  const id = c.req.param('id');
  const now = new Date().toISOString();
  const updated = await c.env.DB.prepare(`
    UPDATE member_identity_verifications
    SET status=?,reviewed_at=?,reviewed_by=?,review_note=?,updated_at=?
    WHERE id=? AND status='pending'`
  ).bind(status, now, c.get('admin').id, note || null, now, id).run();
  if (!updated.meta.changes) return c.json({ error: 'Pengajuan tidak ditemukan atau sudah diperiksa admin lain.' }, 409);
  await audit(c, 'identity_verification.' + status, 'member_identity_verification', id, { nik_last4_only: true, has_note: !!note });
  // Push is best-effort: notification/storage failures must never undo a completed identity decision.
  try {
    const target = await c.env.DB.prepare(
      "SELECT user_id FROM member_identity_verifications WHERE id=?"
    ).bind(id).first<{ user_id: string }>();
    if (target?.user_id) {
      const title = status === 'approved'
        ? 'Verifikasi identitas disetujui'
        : 'Verifikasi identitas perlu diperbaiki';
      const message = status === 'approved'
        ? 'Verifikasi identitas Anda telah disetujui.'
        : 'Verifikasi identitas Anda ditolak. Catatan admin: ' + (note || 'Silakan hubungi Customer Service.');
      await notifyMember(c.env, target.user_id, title, message, {
        event: 'identity_verification',
        status,
        verification_id: id
      });
    }
  } catch (error) {
    console.error('IDENTITY_VERIFICATION_PUSH_NON_FATAL', error instanceof Error ? error.message : String(error));
  }
  return c.json({ ok: true, status, message: status === 'approved' ? 'Verifikasi identitas disetujui.' : 'Verifikasi identitas ditolak.' });
});

export default routes;
