# NcPulsa WhatsApp Gateway (Baileys)

Node.js 20+ service. It holds the WhatsApp Web session on FadeHost and exposes a secret-protected API to the Cloudflare Worker.

## Required hosting setup
- Public HTTPS URL (TLS reverse proxy).
- Persistent writable storage for AUTH_DIR (default ./auth_state). Without it, restarts can require a new QR scan.
- Set NCPULSA_GATEWAY_SECRET to a random secret with at least 32 characters.
- Set Cloudflare Worker vars/secrets: WHATSAPP_GATEWAY_URL=https://your-gateway-host/ and WHATSAPP_GATEWAY_SECRET=the same secret.
- Start command: npm start. Install command: npm install. Node.js 20+.

Upload this directory to FadeHost or connect the repository and set the working directory to whatsapp-gateway. Attach persistent volume to AUTH_DIR.

## Admin panel
Super Admin → SISTEM → WhatsApp Gateway → Hubungkan WhatsApp. Scan using WhatsApp on phone: Perangkat tertaut → Tautkan perangkat. The connected phone number is detected automatically.

## Private API
GET /health, /status, /qr; POST /connect, /disconnect; POST /send with {phone,message}. Every route requires X-NcPulsa-Gateway-Secret. The send route has a per-recipient 60-second cooldown.

Baileys is an unofficial WhatsApp Web integration, not the official WhatsApp Business API. WhatsApp may log out or restrict accounts. Use a dedicated sender number, avoid unsolicited/bulk messages, and never share the QR: it grants account access.
