import {useEffect,useRef,useState} from 'react';
import {enrollmentPost} from '../services/enrollmentSession';
import {visitorScope} from '../services/visitorScope';
import type {WhatsAppContactPrefill} from '../utils/whatsappPrefill';
type Lang='zh'|'en'|'id';
const copy={
 zh:{start:'从 WhatsApp 带入联系方式',confirm:'到 WhatsApp 确认',waiting:'发送预填的确认消息后，回到本页即可带入。你也可以直接手动填写。',check:'我已确认',busy:'正在核对…',applied:'已带入联系方式，请核对后继续。邮箱尚未验证；学员姓名请单独填写。',unchanged:'已保留你填写的资料，请核对联系人。',conflict:'表单已有不同或无法确认属于同一联系人的资料，本次未覆盖或拼接。请核对后手动填写。',expired:'本次确认已过期，可重新开始或手动填写。',error:'暂时无法读取 WhatsApp 资料，请手动填写或稍后重试。'},
 en:{start:'Use my WhatsApp contact details',confirm:'Confirm in WhatsApp',waiting:'Send the prefilled confirmation message, then return here. You can also fill in the form manually.',check:'I have confirmed',busy:'Checking…',applied:'Contact details added. Check them before continuing. Email is not verified; enter the learner’s name separately.',unchanged:'Your entries have been kept. Please check the contact details.',conflict:'The form has different details, or a shared contact could not be confirmed. Nothing was overwritten or combined. Please check and enter the details manually.',expired:'This confirmation has expired. Start again or enter the details manually.',error:'WhatsApp details are unavailable. Enter them manually or try again later.'},
 id:{start:'Gunakan kontak WhatsApp saya',confirm:'Konfirmasi di WhatsApp',waiting:'Kirim pesan konfirmasi yang sudah diisi, lalu kembali ke halaman ini. Anda juga dapat mengisi formulir secara manual.',check:'Sudah konfirmasi',busy:'Memeriksa…',applied:'Kontak sudah diisi. Periksa sebelum melanjutkan. Email belum terverifikasi; isi nama siswa secara terpisah.',unchanged:'Data yang Anda isi tetap dipertahankan. Periksa kontaknya.',conflict:'Data formulir berbeda atau belum dapat dipastikan milik kontak yang sama. Tidak ada data yang ditimpa atau digabung. Periksa dan isi secara manual.',expired:'Konfirmasi kedaluwarsa. Mulai lagi atau isi secara manual.',error:'Kontak WhatsApp belum tersedia. Isi secara manual atau coba lagi nanti.'},
};
type Request=(path:string,body:unknown,expectedEmail?:string,signal?:AbortSignal)=>Promise<any>;
export function EnrollmentWhatsAppPrefill({context,language,disabled,onApply,request=enrollmentPost}:{context:string;language:Lang;disabled:boolean;onApply:(value:WhatsAppContactPrefill)=>'applied'|'unchanged'|'conflict';request?:Request}){
 const t=copy[language],owner=visitorScope(),key='uper:whatsapp-prefill:'+owner+':'+context;
 const [pending,setPending]=useState<{nonce:string;href:string;expires:number}|undefined>(()=>{try{const value=JSON.parse(sessionStorage.getItem(key)??'null');if(value?.expires>Date.now()&&/^[A-Za-z0-9_-]{32}$/.test(value.nonce))return value;}catch{}return;});
 const [notice,setNotice]=useState<keyof typeof copy.zh>(),[busy,setBusy]=useState(false);
 const active=useRef(true),inFlight=useRef(false),applied=useRef(false),controller=useRef<AbortController|undefined>(undefined),apply=useRef(onApply),locked=useRef(disabled);apply.current=onApply;locked.current=disabled;
 const current=()=>active.current&&owner===visitorScope();
 useEffect(()=>{active.current=true;return()=>{active.current=false;controller.current?.abort();};},[context,owner]);
 async function run(path:'prepare'|'read',nonce:string){
   if(inFlight.current||locked.current||!current())return;
   inFlight.current=true;setBusy(true);controller.current=new AbortController();
   try{
    const result=await request('/api/enrollment/whatsapp-prefill/'+path,{context,nonce,language},undefined,AbortSignal.any([controller.current.signal,AbortSignal.timeout(15000)]));
    if(!current()||locked.current)return;
    if(path==='prepare'){
      const url=new URL(result.href);if(url.origin!=='https://wa.me')throw Error('invalid_prefill_link');
      const value={nonce,href:url.href,expires:Date.now()+10*60000};setPending(value);try{sessionStorage.setItem(key,JSON.stringify(value));}catch{}setNotice(undefined);
    }else if(result.state==='ready'&&!applied.current){
      applied.current=true;setNotice(apply.current(result.prefill??{}));try{sessionStorage.removeItem(key);}catch{}setPending(undefined);
    }else if(result.state==='expired'){
      setPending(undefined);try{sessionStorage.removeItem(key);}catch{}setNotice('expired');
    }
   }catch{if(current()&&!controller.current?.signal.aborted)setNotice('error');}finally{inFlight.current=false;if(current())setBusy(false);}
 }
 useEffect(()=>{
   if(!pending||applied.current)return;
   const check=()=>{if(!document.hidden)void run('read',pending.nonce);};
   window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);check();
   return()=>{window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);};
 },[pending?.nonce,context,owner]);
 function start(){const bytes=crypto.getRandomValues(new Uint8Array(24)),nonce=btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_');void run('prepare',nonce);}
 return <div className="enrollment-note enrollment-whatsapp-prefill" aria-busy={busy}>
   {pending?<><a className="enrollment-record-link" href={pending.href} target="_blank" rel="noopener noreferrer">{t.confirm}</a><p>{t.waiting}</p><button type="button" className="enrollment-quiet" disabled={disabled||busy} onClick={()=>void run('read',pending.nonce)}>{busy?t.busy:t.check}</button></>:
     !applied.current&&<button type="button" className="enrollment-record-link" disabled={disabled||busy} onClick={start}>{busy?t.busy:t.start}</button>}
   {notice&&<p role="status">{t[notice]}</p>}
 </div>;
}
