import { Hono, type Context } from 'hono';
import type { Env } from './types';
import { audit, auth, decryptSecret, encryptSecret, isAllowedAppOrigin, readSession } from './security';
import { uploadPrivateDriveFile, downloadPrivateDriveFile, deletePrivateDriveFile } from './google-drive';
import { generateGeminiContent } from './gemini-support';

type Member = { id: string; status: string };
const memberRoutes = new Hono<{ Bindings: Env }>();
const adminRoutes = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
adminRoutes.use('*', auth);

async function currentMember(c: Context<{ Bindings: Env }>): Promise<Member | null> {
  const header = c.req.header('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  const id = await readSession(c.env, token, 'member');
  if (!id) return null;
  return c.env.DB.prepare('SELECT id,status FROM users WHERE id=? AND status="active"').bind(id).first<Member>();
}

function decodeImage(value: unknown, mimeValue: unknown): { bytes: Uint8Array; mime: string } | null {
  let raw = String(value || '').trim();
  let mime = String(mimeValue || 'image/jpeg').toLowerCase();
  const dataUrl = raw.match(/^data:(image\/(?:jpeg|png));base64,([a-z0-9+/=]+)$/i);
  if (dataUrl) { mime = dataUrl[1].toLowerCase(); raw = dataUrl[2]; }
  if (!['image/jpeg', 'image/png'].includes(mime) || !raw || raw.length > 5_600_000 || !/^[a-z0-9+/]+={0,2}$/i.test(raw)) return null;
  try {
    const binary = atob(raw);
    if (binary.length < 1024 || binary.length > 4 * 1024 * 1024) return null;
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    if ((mime === 'image/jpeg' && !jpeg) || (mime === 'image/png' && !png)) return null;
    return { bytes, mime };
  } catch { return null; }
}

async function runKtpOcr(env: Env, image: { bytes: Uint8Array; mime: string }): Promise<{ nik: string | null; name: string | null; status: string; confidence: number | null }> {
  try {
    const row = await env.DB.prepare("SELECT config_json FROM provider_settings WHERE provider='gemini-ai' AND mode='support'").first<{config_json:string}>();
    const config = row?.config_json ? JSON.parse(row.config_json) : null;
    // A saved key alone is not permission to send identity documents to Gemini.
    if (!config?.enabled || !config?.api_key_encrypted) return { nik: null, name: null, status: 'manual_required', confidence: null };
    const apiKey = await decryptSecret(String(config.api_key_encrypted), env.SESSION_SECRET);
    let binary = '';
    for (let offset = 0; offset < image.bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...image.bytes.subarray(offset, Math.min(offset + 0x8000, image.bytes.length)));
    }
    const base64 = btoa(binary);
    const result = await generateGeminiContent(apiKey, {
      contents: [{ role: 'user', parts: [
        { text: 'Baca kartu KTP Indonesia pada gambar ini. Ambil hanya NIK 16 digit dan nama pemilik persis seperti tercetak. Jangan menebak karakter yang tidak terbaca. Balas JSON saja: {"nik":"16 digit atau string kosong","name":"nama atau string kosong","confidence":angka 0 sampai 1}. Jika gambar bukan KTP atau tidak terbaca, gunakan string kosong dan confidence 0.' },
        { inline_data: { mime_type: image.mime, data: base64 } }
      ] }],
      generationConfig: { temperature: 0, maxOutputTokens: 120 }
    });
    if (!result.ok) return { nik: null, name: null, status: 'manual_required', confidence: null };
    const match = result.text.match(/\{[\s\S]*\}/);
    if (!match) return { nik: null, name: null, status: 'manual_required', confidence: null };
    const parsed = JSON.parse(match[0]) as Record<string, unknown>;
    const nik = String(parsed.nik || '').replace(/\D/g, '');
    const name = String(parsed.name || '').trim().replace(/\s+/g, ' ');
    const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0));
    return {
      nik: /^\d{16}$/.test(nik) ? nik : null,
      name: name.length >= 2 && name.length <= 100 ? name : null,
      status: /^\d{16}$/.test(nik) && name.length >= 2 && confidence >= 0.65 ? 'completed' : 'manual_required',
      confidence
    };
  } catch (error) {
    console.error('KTP_OCR_FAILED', error instanceof Error ? error.message : String(error));
    return { nik: null, name: null, status: 'manual_required', confidence: null };
  }
}

function hasReviewPermission(c: any): boolean {
  const admin = c.get('admin');
  return admin?.role === 'Super Admin' || admin?.permissions?.includes('users.manage');
}

memberRoutes.get('/status', async c => {
  c.header('Cache-Control', 'private, no-store, max-age=0');
  const member = await currentMember(c);
  if (!member) return c.json({ error: 'Sesi member tidak valid atau kedaluwarsa.' }, 401);
  const row = await c.env.DB.prepare(
    'SELECT nik_encrypted,ktp_name_encrypted,ocr_status,ocr_confidence,status,admin_note,submitted_at,reviewed_at FROM identity_verifications WHERE user_id=?'
  ).bind(member.id).first<any>();
  const verification = row ? {
    nik: row.nik_encrypted ? await decryptSecret(String(row.nik_encrypted), c.env.SESSION_SECRET) : null,
    ktp_name: row.ktp_name_encrypted ? await decryptSecret(String(row.ktp_name_encrypted), c.env.SESSION_SECRET) : null,
    ocr_status: row.ocr_status, ocr_confidence: row.ocr_confidence, status: row.status,
    admin_note: row.admin_note, submitted_at: row.submitted_at, reviewed_at: row.reviewed_at
  } : null;
  return c.json({ verification });
});

memberRoutes.post('/submit', async c => {
  const member = await currentMember(c);
  if (!member) return c.json({ error: 'Sesi member tidak valid atau kedaluwarsa.' }, 401);
  let body: Record<string, unknown>;
  try { body = await c.req.json() as Record<string, unknown>; }
  catch { return c.json({ error: 'Data foto tidak valid.' }, 400); }
  if (body.privacy_consent !== true) return c.json({ error: 'Persetujuan pemrosesan dokumen wajib diberikan sebelum mengirim.' }, 400);
  const ktp = decodeImage(body.ktp_base64, body.ktp_mime_type);
  const selfie = decodeImage(body.selfie_base64, body.selfie_mime_type);
  if (!ktp || !selfie) return c.json({ error: 'Foto KTP dan selfie harus JPG/PNG yang valid, masing-masing maksimal 4 MB.' }, 400);
  const existing = await c.env.DB.prepare('SELECT id,status,ktp_file_id,selfie_file_id FROM identity_verifications WHERE user_id=?').bind(member.id).first<any>();
  if (existing?.status === 'approved') return c.json({ error: 'Verifikasi akun sudah disetujui. Hubungi admin jika perlu perubahan.' }, 409);
  if (existing?.status === 'pending') return c.json({ error: 'Dokumen sedang menunggu pemeriksaan admin.' }, 409);

  let ktpFileId = '';
  let selfieFileId = '';
  try {
    const suffix = crypto.randomUUID();
    ktpFileId = await uploadPrivateDriveFile(c.env, 'ktp_' + suffix + (ktp.mime === 'image/png' ? '.png' : '.jpg'), ktp.mime, ktp.bytes);
    selfieFileId = await uploadPrivateDriveFile(c.env, 'selfie_' + suffix + (selfie.mime === 'image/png' ? '.png' : '.jpg'), selfie.mime, selfie.bytes);
    const ocr = await runKtpOcr(c.env, ktp);
    const id = existing?.id || crypto.randomUUID();
    const now = new Date().toISOString();
    const [nikEncrypted, nameEncrypted] = await Promise.all([
      ocr.nik ? encryptSecret(ocr.nik, c.env.SESSION_SECRET) : Promise.resolve(null),
      ocr.name ? encryptSecret(ocr.name, c.env.SESSION_SECRET) : Promise.resolve(null)
    ]);
    await c.env.DB.prepare(`
      INSERT INTO identity_verifications(id,user_id,ktp_file_id,selfie_file_id,ktp_mime_type,selfie_mime_type,nik_encrypted,ktp_name_encrypted,ocr_status,ocr_confidence,status,admin_note,submitted_at,reviewed_at,reviewed_by,privacy_consent_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,'pending',NULL,?,NULL,NULL,?)
      ON CONFLICT(user_id) DO UPDATE SET
        ktp_file_id=excluded.ktp_file_id,selfie_file_id=excluded.selfie_file_id,
        ktp_mime_type=excluded.ktp_mime_type,selfie_mime_type=excluded.selfie_mime_type,
        nik_encrypted=excluded.nik_encrypted,ktp_name_encrypted=excluded.ktp_name_encrypted,ocr_status=excluded.ocr_status,
        ocr_confidence=excluded.ocr_confidence,status='pending',admin_note=NULL,
        submitted_at=excluded.submitted_at,reviewed_at=NULL,reviewed_by=NULL,privacy_consent_at=excluded.privacy_consent_at
    `).bind(id, member.id, ktpFileId, selfieFileId, ktp.mime, selfie.mime, nikEncrypted, nameEncrypted, ocr.status, ocr.confidence, now, now).run();
    if (existing?.ktp_file_id) await deletePrivateDriveFile(c.env, existing.ktp_file_id).catch(() => {});
    if (existing?.selfie_file_id) await deletePrivateDriveFile(c.env, existing.selfie_file_id).catch(() => {});
    return c.json({ ok: true, status: 'pending', ocr_status: ocr.status, nik: ocr.nik, name: ocr.name, message: ocr.status === 'completed' ? 'Dokumen berhasil dikirim. Data KTP terbaca dan menunggu pemeriksaan admin.' : 'Dokumen berhasil dikirim. Data KTP akan diperiksa manual oleh admin.' }, 201);
  } catch (error) {
    if (ktpFileId) await deletePrivateDriveFile(c.env, ktpFileId).catch(() => {});
    if (selfieFileId) await deletePrivateDriveFile(c.env, selfieFileId).catch(() => {});
    console.error('IDENTITY_VERIFICATION_SUBMIT_FAILED', error instanceof Error ? error.message : String(error));
    return c.json({ error: 'Pengiriman dokumen gagal. Pastikan Google Drive terhubung lalu coba kembali.' }, 503);
  }
});

adminRoutes.get('/list', async c => {
  c.header('Cache-Control', 'private, no-store, max-age=0');
  if (!hasReviewPermission(c)) return c.json({ error: 'Tidak memiliki izin memeriksa verifikasi identitas.' }, 403);
  if (!isAllowedAppOrigin(c.req.header('Origin'), c.env.APP_ORIGIN, c.env.APP_ALLOWED_ORIGINS)) {
    return c.json({ error: 'Asal permintaan tidak diizinkan untuk melihat data identitas.' }, 403);
  }
  const status = String(c.req.query('status') || 'pending');
  if (!['pending', 'approved', 'rejected', 'all'].includes(status)) return c.json({ error: 'Filter status tidak valid.' }, 400);
  const where = status === 'all' ? '' : 'WHERE v.status=?';
  const query = `SELECT v.id,v.user_id,v.nik_encrypted,v.ktp_name_encrypted,v.ocr_status,v.ocr_confidence,v.status,v.admin_note,v.submitted_at,v.reviewed_at,v.privacy_consent_at,u.username,u.name member_name,u.email,u.phone FROM identity_verifications v JOIN users u ON u.id=v.user_id ${where} ORDER BY CASE v.status WHEN 'pending' THEN 0 ELSE 1 END,v.submitted_at DESC LIMIT 200`;
  const rows = status === 'all'
    ? await c.env.DB.prepare(query).all<any>()
    : await c.env.DB.prepare(query).bind(status).all<any>();
  const items = await Promise.all((rows.results || []).map(async (row: any) => ({
    ...row,
    nik: row.nik_encrypted ? await decryptSecret(String(row.nik_encrypted), c.env.SESSION_SECRET) : null,
    ktp_name: row.ktp_name_encrypted ? await decryptSecret(String(row.ktp_name_encrypted), c.env.SESSION_SECRET) : null
  })));
  for (const item of items) { delete item.nik_encrypted; delete item.ktp_name_encrypted; }
  return c.json({ items });
});

adminRoutes.get('/:id/file/:kind', async c => {
  if (!hasReviewPermission(c)) return c.json({ error: 'Tidak memiliki izin.' }, 403);
  if (!isAllowedAppOrigin(c.req.header('Origin'), c.env.APP_ORIGIN, c.env.APP_ALLOWED_ORIGINS)) {
    return c.json({ error: 'Asal permintaan tidak diizinkan untuk membuka dokumen identitas.' }, 403);
  }
  const kind = c.req.param('kind');
  if (!['ktp', 'selfie'].includes(kind)) return c.json({ error: 'Jenis dokumen tidak valid.' }, 400);
  const column = kind === 'ktp' ? 'ktp_file_id' : 'selfie_file_id';
  const mimeColumn = kind === 'ktp' ? 'ktp_mime_type' : 'selfie_mime_type';
  const row = await c.env.DB.prepare(`SELECT ${column} file_id,${mimeColumn} mime_type FROM identity_verifications WHERE id=?`).bind(c.req.param('id')).first<any>();
  if (!row?.file_id) return c.json({ error: 'Dokumen tidak ditemukan.' }, 404);
  try {
    const file = await downloadPrivateDriveFile(c.env, String(row.file_id));
    return new Response(file.body, { headers: {
      'Content-Type': String(row.mime_type || 'application/octet-stream'),
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    } });
  } catch {
    return c.json({ error: 'Dokumen tidak dapat diambil dari penyimpanan.' }, 502);
  }
});

adminRoutes.post('/:id/decision', async c => {
  if (!hasReviewPermission(c)) return c.json({ error: 'Tidak memiliki izin.' }, 403);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const decision = String(body.status || '');
  const note = String(body.note || '').trim().slice(0, 500);
  if (!['approved', 'rejected'].includes(decision)) return c.json({ error: 'Keputusan harus disetujui atau ditolak.' }, 400);
  if (decision === 'rejected' && note.length < 3) return c.json({ error: 'Alasan penolakan minimal 3 karakter.' }, 400);
  const now = new Date().toISOString();
  const result = await c.env.DB.prepare(
    'UPDATE identity_verifications SET status=?,admin_note=?,reviewed_at=?,reviewed_by=? WHERE id=? AND status="pending"'
  ).bind(decision, note || null, now, c.get('admin').id, c.req.param('id')).run();
  if (!result.meta.changes) return c.json({ error: 'Data tidak ditemukan atau sudah diperiksa admin lain.' }, 409);
  await audit(c, 'identity_verification.' + decision, 'identity_verification', c.req.param('id'), { note });
  return c.json({ ok: true, status: decision, message: decision === 'approved' ? 'Verifikasi identitas disetujui.' : 'Verifikasi identitas ditolak.' });
});

export { memberRoutes as memberVerificationRoutes, adminRoutes as adminVerificationRoutes };
