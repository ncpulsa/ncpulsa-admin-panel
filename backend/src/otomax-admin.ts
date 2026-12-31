import { Hono } from 'hono';
import type { Env } from './types';
import { encryptSecret } from './security';

const router = new Hono<{ Bindings: Env; Variables: { admin: any } }>();
const DEFAULT_PATTERNS = [
  { id: 'success', label: 'Sukses', pattern: '\\bSUKSES\\b', status: 'success', enabled: true, priority: 10 },
  { id: 'duplicate_success', label: 'Sudah pernah sukses', pattern: 'SUDAH PERNAH SUKSES', status: 'success', enabled: true, priority: 20 },
  { id: 'pending', label: 'Proses', pattern: '\\b(PROSES|MASIH DALAM PROSES)\\b', status: 'pending', enabled: true, priority: 30 },
  { id: 'failed', label: 'Gagal', pattern: '\\bGAGAL\\b', status: 'failed', enabled: true, priority: 40 },
  { id: 'customer_error', label: 'Tujuan salah', pattern: '(TUJUAN SALAH|SUDAH PERNAH TUJUAN SALAH)', status: 'customer_error', enabled: true, priority: 50 },
  { id: 'unknown', label: 'Menunggu jawaban', pattern: 'SUDAH PERNAH MENUNGGU JAWABAN', status: 'pending', enabled: true, priority: 60 }
] as const;

type StoredConfig = {
  enabled?: boolean;
  apiCenter?: string;
  memberId?: string;
  authMode?: 'sign' | 'pin_password';
  signEncrypted?: string;
  pinEncrypted?: string;
  passwordEncrypted?: string;
  pollIntervalSeconds?: number;
  responsePatterns?: Array<{ id: string; label: string; pattern: string; status: string; enabled: boolean; priority: number }>;
};

async function readConfig(db: D1Database): Promise<StoredConfig> {
  const row = await db.prepare("SELECT config_json FROM provider_settings WHERE provider='otomax' AND mode='connection'").first<any>();
  try { return row?.config_json ? JSON.parse(String(row.config_json)) as StoredConfig : {}; }
  catch { return {}; }
}
function validApiCenter(value: unknown): string {
  const raw = String(value || 'http://apirakan.com:9000/').trim();
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' || url.hostname !== 'apirakan.com' || url.port !== '9000' || url.pathname !== '/' || url.search || url.hash || url.username || url.password)
      throw new Error();
    return url.toString();
  } catch { throw new Error('IP Center tidak valid. Gunakan endpoint HTTP Otomax yang telah diberikan provider (apirakan.com:9000).'); }
}
function validatePatterns(value: unknown) {
  if (!Array.isArray(value) || value.length > 100) throw new Error('Daftar pola respons tidak valid (maksimal 100 pola).');
  return value.map((item: any, index: number) => {
    const id = String(item?.id || '').trim().slice(0, 48);
    const label = String(item?.label || '').trim().slice(0, 80);
    const pattern = String(item?.pattern || '').trim().slice(0, 240);
    const status = String(item?.status || '');
    const priority = Number(item?.priority ?? index + 1);
    if (!/^[a-zA-Z0-9_-]{1,48}$/.test(id) || !label || !pattern || !['success', 'pending', 'failed', 'customer_error', 'unknown'].includes(status) || !Number.isSafeInteger(priority) || priority < 0 || priority > 10000)
      throw new Error('Pola respons memiliki ID, label, regex, status, atau prioritas yang tidak valid.');
    try { new RegExp(pattern, 'i'); } catch { throw new Error('Regex tidak valid pada pola: ' + label); }
    return { id, label, pattern, status, enabled: item?.enabled !== false, priority };
  });
}
router.get('/settings', async c => {
  const config = await readConfig(c.env.DB);
  return c.json({
    enabled: config.enabled === true,
    apiCenter: config.apiCenter || 'http://apirakan.com:9000/',
    memberIdConfigured: !!config.memberId,
    authMode: config.authMode || 'sign',
    signConfigured: !!config.signEncrypted,
    pinConfigured: !!config.pinEncrypted,
    passwordConfigured: !!config.passwordEncrypted,
    pollIntervalSeconds: Math.min(300, Math.max(30, Number(config.pollIntervalSeconds || 60))),
    responsePatterns: config.responsePatterns || DEFAULT_PATTERNS
  });
});
router.put('/settings', async c => {
  const actor = c.get('admin');
  if (!['Super Admin', 'Developer'].includes(String(actor?.role || '')))
    return c.json({ error: 'Hanya Super Admin atau Developer yang dapat mengubah koneksi Otomax.' }, 403);
  const body = await c.req.json<any>().catch(() => ({}));
  const current = await readConfig(c.env.DB);
  let apiCenter: string;
  try { apiCenter = body.apiCenter === undefined ? validApiCenter(current.apiCenter) : validApiCenter(body.apiCenter); }
  catch (error) { return c.json({ error: error instanceof Error ? error.message : 'IP Center tidak valid.' }, 400); }
  const authMode = body.authMode === undefined ? (current.authMode || 'sign') : body.authMode;
  if (!['sign', 'pin_password'].includes(authMode)) return c.json({ error: 'Metode autentikasi Otomax tidak valid.' }, 400);
  const memberId = body.memberId === undefined ? current.memberId : String(body.memberId).trim();
  if (memberId !== undefined && (memberId.length < 1 || memberId.length > 100)) return c.json({ error: 'Member ID tidak valid.' }, 400);
  const next: StoredConfig = {
    ...current, apiCenter, authMode, memberId,
    enabled: body.enabled === undefined ? current.enabled === true : body.enabled === true,
    pollIntervalSeconds: body.pollIntervalSeconds === undefined ? Number(current.pollIntervalSeconds || 60) : Number(body.pollIntervalSeconds),
    responsePatterns: current.responsePatterns || [...DEFAULT_PATTERNS]
  };
  if (!Number.isSafeInteger(next.pollIntervalSeconds) || Number(next.pollIntervalSeconds) < 30 || Number(next.pollIntervalSeconds) > 300)
    return c.json({ error: 'Interval pengecekan status harus 30–300 detik.' }, 400);
  try {
    if (body.responsePatterns !== undefined) next.responsePatterns = validatePatterns(body.responsePatterns);
  } catch (error) { return c.json({ error: error instanceof Error ? error.message : 'Pola respons tidak valid.' }, 400); }
  try {
    if (body.sign) next.signEncrypted = await encryptSecret(String(body.sign), c.env.SESSION_SECRET);
    if (body.pin) next.pinEncrypted = await encryptSecret(String(body.pin), c.env.SESSION_SECRET);
    if (body.password) next.passwordEncrypted = await encryptSecret(String(body.password), c.env.SESSION_SECRET);
  } catch { return c.json({ error: 'Gagal mengenkripsi kredensial Otomax.' }, 500); }
  if (body.clearSign === true) delete next.signEncrypted;
  if (body.clearPin === true) delete next.pinEncrypted;
  if (body.clearPassword === true) delete next.passwordEncrypted;
  if (next.enabled && (!next.memberId || (authMode === 'sign' ? !next.signEncrypted : (!next.pinEncrypted || !next.passwordEncrypted))))
    return c.json({ error: 'Koneksi belum lengkap. Lengkapi Member ID dan metode autentikasi sebelum mengaktifkan Otomax.' }, 400);
  const now = new Date().toISOString();
  await c.env.DB.prepare("INSERT INTO provider_settings(id,provider,mode,config_json,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(provider,mode) DO UPDATE SET config_json=excluded.config_json,updated_at=excluded.updated_at")
    .bind('otomax-connection', 'otomax', 'connection', JSON.stringify(next), now).run();
  await c.env.DB.prepare('INSERT INTO admin_logs(id,admin_id,action,entity,entity_id,details,created_at) VALUES(?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), String(actor.id), 'otomax.settings_updated', 'provider', 'otomax', JSON.stringify({ enabled: next.enabled === true, authMode, credentialsChanged: !!(body.sign || body.pin || body.password) }), now).run();
  return c.json({ ok: true, updatedAt: now });
});
router.post('/patterns/test', async c => {
  const body = await c.req.json<any>().catch(() => ({}));
  const sample = String(body.sample || '').slice(0, 2000);
  if (!sample) return c.json({ error: 'Masukkan contoh respons untuk diuji.' }, 400);
  const config = await readConfig(c.env.DB);
  let patterns: any[];
  try { patterns = body.responsePatterns === undefined ? (config.responsePatterns || [...DEFAULT_PATTERNS]) : validatePatterns(body.responsePatterns); }
  catch (error) { return c.json({ error: error instanceof Error ? error.message : 'Pola tidak valid.' }, 400); }
  for (const item of [...patterns].filter(p => p.enabled).sort((a,b) => a.priority-b.priority)) {
    try {
      if (new RegExp(item.pattern, 'i').test(sample)) return c.json({ matched: true, patternId: item.id, label: item.label, status: item.status });
    } catch { return c.json({ error: 'Regex tidak valid pada pola: ' + item.label }, 400); }
  }
  return c.json({ matched: false, status: 'unknown', message: 'Tidak ada pola yang cocok. Respons harus diperlakukan sebagai status belum diketahui, bukan gagal.' });
});
export default router;
