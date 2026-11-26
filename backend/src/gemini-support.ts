export type GeminiResult = { ok: true; model: string; text: string } | { ok: false; status: number; error: string };
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
export async function generateGeminiContent(apiKey: string, body: Record<string, unknown>): Promise<GeminiResult> {
 let lastStatus=503,lastError='Layanan Gemini sedang sibuk. Silakan coba lagi beberapa saat.';
 for(const model of MODELS){
  for(let attempt=0;attempt<2;attempt++){
   try{
    const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent?key='+encodeURIComponent(apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data:any=await response.json().catch(()=>({}));
    if(response.ok){
     const text=String(data?.candidates?.[0]?.content?.parts?.map((part:any)=>part.text||'').join('').trim()||'');
     if(text)return {ok:true,model,text};
     lastStatus=502;lastError='Gemini tidak mengembalikan jawaban.';break;
    }
    lastStatus=response.status;lastError=String(data?.error?.message||'Google Gemini menolak permintaan ('+response.status+').');
    if(![429,500,502,503,504].includes(response.status))return {ok:false,status:response.status,error:lastError};
   }catch{lastStatus=503;lastError='Tidak dapat menghubungi layanan Gemini.';}
   if(attempt===0)await new Promise(resolve=>setTimeout(resolve,500));
  }
 }
 return {ok:false,status:lastStatus,error:lastError};
}
