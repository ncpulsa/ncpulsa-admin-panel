export type GeminiResult = { ok: true; model: string; text: string } | { ok: false; status: number; error: string };

// Satu request per pesan untuk menjaga batas subrequest Cloudflare Worker.
const MODEL = 'gemini-3.5-flash-lite';

export async function generateGeminiContent(apiKey: string, body: Record<string, unknown>): Promise<GeminiResult> {
  try {
    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent?key=' + encodeURIComponent(apiKey),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }
    );
    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = String(data?.error?.message || 'Google Gemini menolak permintaan (' + response.status + ').');
      console.error('GEMINI_REQUEST_FAILED', response.status, message.slice(0, 240));
      return { ok: false, status: response.status, error: message };
    }
    const text = String(data?.candidates?.[0]?.content?.parts?.map((part: any) => part.text || '').join('').trim() || '');
    if (!text) return { ok: false, status: 502, error: 'Gemini tidak mengembalikan jawaban.' };
    return { ok: true, model: MODEL, text };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('GEMINI_FETCH_EXCEPTION', message.slice(0, 240));
    return { ok: false, status: 503, error: 'Tidak dapat menghubungi layanan Gemini.' };
  }
}
