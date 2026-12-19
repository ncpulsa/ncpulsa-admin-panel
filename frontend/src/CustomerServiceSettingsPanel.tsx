import {useEffect,useState} from 'react';
type Props={request:(path:string,opts?:RequestInit)=>Promise<any>};
export default function CustomerServiceSettingsPanel({request}:Props){
 const [ai,setAi]=useState({configured:false,enabled:false});
 const [aiKey,setAiKey]=useState('');
 const [aiBusy,setAiBusy]=useState(false);
 const [aiMessage,setAiMessage]=useState('');
 const [aiTestBusy,setAiTestBusy]=useState(false);

 useEffect(()=>{request('/api/support/ai-settings').then(x=>setAi({configured:!!x.configured,enabled:!!x.enabled})).catch(()=>{});},[request]);
 async function saveAi(){setAiBusy(true);setAiMessage('');try{const result=await request('/api/support/ai-settings',{method:'PUT',body:JSON.stringify({api_key:aiKey.trim()||undefined,enabled:ai.enabled})});setAi({configured:!!result.configured,enabled:!!result.enabled});setAiKey('');setAiMessage('Pengaturan AI berhasil disimpan.');}catch(e:any){setAiMessage(e.message||'Gagal menyimpan pengaturan AI.');}finally{setAiBusy(false);}}
 async function testAi(){setAiTestBusy(true);setAiMessage('');try{const result=await request('/api/support/ai-settings/test',{method:'POST'});setAiMessage(result.message||'Koneksi Gemini berhasil.');}catch(e:any){setAiMessage(e.message||'Tes koneksi gagal.');}finally{setAiTestBusy(false);}}
 return <section className="panel cs-ai-settings"><div className="panel-head"><div><h3>NcPulsa AI Assistant</h3><p className="muted tiny">Gemini · 3.8 Flash dengan cadangan 3.5 Flash-Lite · API key terenkripsi</p></div><span className={"pill "+(ai.enabled?"green":"warn")}>{ai.enabled?"AI Aktif":"AI Nonaktif"}</span></div><div className="form-grid"><label>API Key Gemini<input type="password" autoComplete="new-password" value={aiKey} onChange={e=>setAiKey(e.target.value)} placeholder={ai.configured?"API key sudah tersimpan · isi untuk mengganti":"Tempel API key Gemini di sini"}/></label><label>Mode AI<select value={ai.enabled?"on":"off"} onChange={e=>setAi(v=>({...v,enabled:e.target.value==="on"}))}><option value="off">Nonaktif</option><option value="on">Aktif — balas otomatis</option></select></label></div><div className="panel-head"><small className="muted">{ai.configured?"API key sudah tersimpan.":"API key belum diatur."} Pengaturan hanya dapat disimpan oleh Super Admin.</small><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="primary" disabled={aiBusy||(!aiKey.trim()&&!ai.configured&&ai.enabled)} onClick={saveAi}>{aiBusy?"Menyimpan…":"Simpan Pengaturan AI"}</button><button className="mini-action" disabled={aiTestBusy||!ai.configured} onClick={testAi}>{aiTestBusy?"Menguji…":"Tes Koneksi"}</button></div></div>{aiMessage&&<p className={aiMessage.includes("berhasil")?"success":"error"}>{aiMessage}</p>}</section>;
}
