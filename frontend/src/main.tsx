import React, { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './style.css';

class ApplicationErrorBoundary extends Component<{children:ReactNode},{hasError:boolean;message:string}> {
  state={hasError:false,message:''};
  static getDerivedStateFromError(error:Error){return {hasError:true,message:error?.message||'Kesalahan tidak diketahui.'};}
  componentDidCatch(error:Error,info:ErrorInfo){console.error('[NcPulsa] Application render error:',error,info.componentStack);}
  render(){
    if(this.state.hasError)return <main role="alert" style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:24,background:'#f4f8f8',color:'#173b3b',fontFamily:'system-ui,sans-serif'}}><section style={{width:'min(100%,560px)',background:'#fff',border:'1px solid #d8e5e5',borderRadius:16,padding:24,boxShadow:'0 8px 28px rgba(0,0,0,.06)'}}><h2 style={{marginTop:0}}>Admin Panel mengalami kesalahan</h2><p>Halaman gagal ditampilkan, tetapi aplikasi berhasil menangkap error agar tidak hanya menampilkan layar kosong.</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',background:'#fff2f0',padding:12,borderRadius:8,color:'#8a2520'}}>{this.state.message}</pre><button type="button" onClick={()=>window.location.reload()} style={{border:0,borderRadius:8,padding:'11px 16px',background:'#087f78',color:'#fff',fontWeight:700}}>Muat Ulang Admin Panel</button></section></main>;
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><ApplicationErrorBoundary><App/></ApplicationErrorBoundary></React.StrictMode>);
