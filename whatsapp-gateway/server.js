import http from 'node:http';
import crypto from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import * as baileys from '@whiskeysockets/baileys';
import QRCode from 'qrcode';

const makeWASocket =
  typeof baileys.default === 'function'
    ? baileys.default
    : typeof baileys.default?.default === 'function'
      ? baileys.default.default
      : baileys.makeWASocket;

const { DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState } = baileys;
if (typeof makeWASocket !== 'function') {
  throw new Error('Baileys export tidak valid: makeWASocket tidak ditemukan');
}

const PORT = Number(process.env.PORT || 3000);
const SECRET = String(process.env.NCPULSA_GATEWAY_SECRET || '');
const AUTH_DIR = process.env.AUTH_DIR || './auth_state';

if (SECRET.length < 32) {
  throw new Error('NCPULSA_GATEWAY_SECRET must be at least 32 chars');
}

await mkdir(AUTH_DIR, { recursive: true });

let sock = null;
let qr = '';
let connected = false;
let phone = '';
let last_error = '';
let starting = false;
let manualStop = false;
let retry = null;
const sent = new Map();

const eq = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const status = () => ({
  ok: true,
  connected,
  connecting: starting && !connected,
  phone,
  qr_available: Boolean(qr),
  last_error: last_error || null
});

function scheduleRestart(delay = 3000) {
  if (manualStop || connected) return;
  clearTimeout(retry);
  retry = setTimeout(() => {
    retry = null;
    start();
  }, delay);
}

async function clearAuthState() {
  await rm(AUTH_DIR, { recursive: true, force: true });
  await mkdir(AUTH_DIR, { recursive: true });
}

async function start() {
  if (starting || connected || manualStop) return;
  starting = true;
  last_error = '';
  try {
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    let version;
    try {
      ({ version } = await fetchLatestBaileysVersion());
    } catch (error) {
      last_error = 'Tidak dapat mengambil versi WhatsApp terbaru; mencoba versi bawaan Baileys.';
      console.warn('BAILEYS_VERSION_LOOKUP_FAILED', error?.message || error);
    }

    sock = makeWASocket({
      auth: state,
      ...(version ? { version } : {}),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      browser: ['NcPulsa', 'Chrome', '1.0.0'],
      connectTimeoutMs: 60_000,
      defaultQueryTimeoutMs: 60_000,
      keepAliveIntervalMs: 25_000
    });

    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', async update => {
      if (update.qr) {
        try {
          qr = await QRCode.toDataURL(update.qr, { width: 360, margin: 2 });
          last_error = '';
        } catch (error) {
          last_error = 'Gagal membuat gambar QR: ' + String(error?.message || error);
        }
      }

      if (update.connection === 'open') {
        connected = true;
        qr = '';
        last_error = '';
        phone = String(sock?.user?.id || '')
          .split(':')[0]
          .split('@')[0]
          .replace(/\D/g, '');
        clearTimeout(retry);
        retry = null;
      }

      if (update.connection === 'close') {
        connected = false;
        phone = '';
        qr = '';
        const code = update.lastDisconnect?.error?.output?.statusCode;
        const loggedOut = code === DisconnectReason.loggedOut;
        sock = null;

        if (manualStop) return;

        if (loggedOut) {
          last_error = 'Sesi WhatsApp kedaluwarsa/keluar. Sesi lama dibersihkan; QR baru sedang disiapkan.';
          try {
            await clearAuthState();
            scheduleRestart(1200);
          } catch (error) {
            last_error = 'Gagal membersihkan sesi WhatsApp: ' + String(error?.message || error);
          }
        } else {
          last_error = 'Koneksi WhatsApp terputus (kode ' + String(code ?? 'tidak diketahui') + '); mencoba menyambung kembali.';
          scheduleRestart(3000);
        }
      }
    });
  } catch (error) {
    sock = null;
    last_error = String(error?.message || error);
    console.error('WHATSAPP_GATEWAY_START_FAILED', last_error);
    scheduleRestart(5000);
  } finally {
    starting = false;
  }
}

function send(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  if (!eq(req.headers['x-ncpulsa-gateway-secret'] || '', SECRET)) {
    return send(res, 401, { error: 'UNAUTHORIZED' });
  }

  const path = new URL(req.url || '/', 'http://localhost').pathname;

  if (req.method === 'GET' && path === '/health') {
    return send(res, 200, { ok: true, service: 'ncpulsa-whatsapp-gateway' });
  }
  if (req.method === 'GET' && path === '/status') {
    return send(res, 200, status());
  }
  if (req.method === 'GET' && path === '/qr') {
    return send(res, 200, { ok: true, qr_data_url: qr });
  }
  if (req.method === 'POST' && path === '/connect') {
    manualStop = false;
    if (!connected && !starting) await start();
    return send(res, 200, {
      ok: true,
      message: qr ? 'QR siap dipindai' : 'Gateway sedang menyiapkan koneksi.',
      connecting: starting,
      qr_available: Boolean(qr)
    });
  }
  if (req.method === 'POST' && path === '/disconnect') {
    manualStop = true;
    clearTimeout(retry);
    retry = null;
    const current = sock;
    sock = null;
    connected = false;
    phone = '';
    qr = '';
    try {
      if (current) await current.logout();
    } catch (error) {
      console.warn('WHATSAPP_LOGOUT_WARNING', error?.message || error);
    }
    try {
      await clearAuthState();
      last_error = '';
      return send(res, 200, { ok: true, message: 'Sesi diputus dan data sesi lama dibersihkan.' });
    } catch (error) {
      last_error = 'Gagal membersihkan sesi: ' + String(error?.message || error);
      return send(res, 500, { error: 'Gagal membersihkan sesi WhatsApp.' });
    }
  }
  if (req.method === 'POST' && path === '/send') {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 12000) return send(res, 413, { error: 'PAYLOAD_TOO_LARGE' });
    }
    let body;
    try {
      body = JSON.parse(raw || '{}');
    } catch {
      return send(res, 400, { error: 'INVALID_JSON' });
    }

    const digits = String(body.phone || '').replace(/\D/g, '');
    const message = String(body.message || '');
    if (!/^\d{8,16}$/.test(digits) || !message.trim() || message.length > 3000) {
      return send(res, 400, { error: 'INVALID_MESSAGE_OR_PHONE' });
    }
    if (!connected || !sock) return send(res, 503, { error: 'WHATSAPP_NOT_CONNECTED' });
    if (Date.now() - (sent.get(digits) || 0) < 60000) {
      return send(res, 429, { error: 'RECIPIENT_COOLDOWN' });
    }

    try {
      await sock.sendMessage(digits + '@s.whatsapp.net', { text: message });
      sent.set(digits, Date.now());
      return send(res, 200, { ok: true, sent: true });
    } catch (error) {
      last_error = String(error?.message || error);
      return send(res, 502, { error: 'SEND_FAILED' });
    }
  }

  return send(res, 404, { error: 'NOT_FOUND' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('NcPulsa WhatsApp Gateway listening on ' + PORT);
});

process.on('SIGTERM', () => {
  manualStop = true;
  clearTimeout(retry);
  server.close(() => process.exit(0));
});
process.on('SIGINT', () => {
  manualStop = true;
  clearTimeout(retry);
  server.close(() => process.exit(0));
});
