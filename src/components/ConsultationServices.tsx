import {useEffect,useRef,useState} from 'react';
import {BookOpen,Globe,Mail,MessageCircle,X,Check} from 'lucide-react';
import {consultationOfferLabel} from '../utils/consultationPresentation';
import {promotionJourneyUrl} from '../utils/promotionNavigation';
import {visitorScope,assertVisitorScope} from '../services/visitorScope';
import './consultation-services.css';
type Offer={id:string;kind:string;state:string;reason:string};
/** Optional after-answer services. Public browsing never depends on these forms. */
export function ConsultationServices({conversationId,language,refreshKey}:{conversationId:string;language:'zh'|'en'|'id';refreshKey:string}){
 const t=(zh:string,en:string,id:string)=>language==='zh'?zh:language==='id'?id:en;
 const [offers,setOffers]=useState<Offer[]>([]),[opened,setOpened]=useState<string>(),[channel,setChannel]=useState('email'),[recipient,setRecipient]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[uncertain,setUncertain]=useState(false);
 const requestId=useRef<string|undefined>(undefined),scope=visitorScope(),base='/api/portal/conversations/'+encodeURIComponent(conversationId)+'/consultation';
 useEffect(()=>{const abort=new AbortController();void fetch(base,{cache:'no-store',headers:{'X-Visitor-Scope':scope},signal:abort.signal}).then(async r=>{if(!r.ok)throw Error('unavailable');const data=await r.json();assertVisitorScope(scope);setOffers(data.offers);setUncertain(false);}).catch(()=>{});return()=>abort.abort();},[base,refreshKey,scope]);
 async function act(offer:Offer,action:string){
  if(busy||uncertain)return;setBusy(true);setError('');requestId.current??=crypto.randomUUID();
  try{const r=await fetch(base+'/'+encodeURIComponent(offer.id),{method:'POST',headers:{'Content-Type':'application/json','X-Visitor-Scope':scope},body:JSON.stringify({action,requestId:requestId.current,channel:offer.kind==='newsletter'?'email':channel,recipient,purpose:offer.kind,language,...(['declined','stopped'].includes(offer.state)?{reopen:true}:{})}),signal:AbortSignal.timeout(15000)});const data=await r.json();assertVisitorScope(scope);if(!r.ok){requestId.current=undefined;throw Error(data.error);}
   setOffers(old=>old.map(o=>o.id===offer.id?{...o,...data}:o));setOpened(undefined);setRecipient('');requestId.current=undefined;
  }catch(e){if((e as Error).name==='TimeoutError'||(e as Error).name==='TypeError'){setUncertain(true);setError(t('结果尚未确认，请刷新核对，不要重复提交。','The result is not confirmed. Refresh to check; do not submit again.','Hasil belum dipastikan. Segarkan untuk memeriksa; jangan kirim ulang.'));}else setError(t('请求未完成，请核对联系方式和用途。','Could not save the request. Check the contact details and purpose.','Permintaan belum tersimpan. Periksa kontak dan tujuan.'));}finally{setBusy(false);}
 }
 const active=offers.filter(o=>o.state==='offered'||o.id===opened&&['declined','stopped'].includes(o.state)).slice(-1);
 const reopen=offers.filter(o=>['declined','stopped'].includes(o.state)).slice(-1)[0];
 const href=(path:string)=>promotionJourneyUrl(path,new URLSearchParams(location.search));
 return <section className="consultation-services" aria-label={t('带走本次咨询','Keep this enquiry','Simpan konsultasi ini')}>
  {active.map(offer=><div className="consultation-service" key={offer.id}><div><strong>{consultationOfferLabel(offer.kind,language)}</strong><p>{offer.reason}</p></div>{opened!==offer.id?<div className="consultation-service-actions"><button type="button" onClick={()=>{setOpened(offer.id);setRecipient('');requestId.current=undefined;}}>{t('我需要','I’d like this','Saya ingin ini')}</button><button type="button" aria-label={t('暂时不用','Not now','Tidak sekarang')} disabled={busy||uncertain} onClick={()=>void act(offer,'decline')}><X size={16}/></button></div>:<form onSubmit={e=>{e.preventDefault();void act(offer,'accept');}}>
   <p>{t('只用于这项服务，不会自动订阅其他营销消息。','For this service only; this does not subscribe you to other marketing.','Hanya untuk layanan ini; tidak otomatis berlangganan pemasaran lain.')}</p>
   {offer.kind!=='newsletter'&&<fieldset><legend>{t('选一种接收方式','Choose one way to receive it','Pilih satu cara menerima')}</legend>{[{value:'email',label:'Email',Icon:Mail},{value:'whatsapp',label:'WhatsApp',Icon:MessageCircle},{value:'current',label:t('继续在这里','Stay in this chat','Tetap di chat ini'),Icon:MessageCircle}].map(({value,label,Icon})=><label key={value}><input type="radio" name={'route:'+offer.id} checked={channel===value} onChange={()=>setChannel(value)}/><Icon size={16}/>{label}</label>)}</fieldset>}
   {(offer.kind==='newsletter'||channel!=='current')&&<label>{offer.kind==='newsletter'||channel==='email'?'Email':t('WhatsApp（含国家号）','WhatsApp (with country code)','WhatsApp (dengan kode negara)')}<input required type={offer.kind==='newsletter'||channel==='email'?'email':'tel'} autoComplete={offer.kind==='newsletter'||channel==='email'?'email':'tel'} value={recipient} onChange={e=>setRecipient(e.target.value)} maxLength={254}/></label>}
   {offer.kind==='newsletter'&&<p>{t('订阅UPER课程与活动信息。请通过确认邮件开启；可随时退订。','Subscribe to UPER course and promotional updates. Activate via the confirmation email; unsubscribe anytime.','Berlangganan informasi kursus dan promosi UPER. Aktifkan melalui email konfirmasi; dapat berhenti kapan saja.')}</p>}
   <div className="consultation-service-actions"><button type="button" onClick={()=>void act(offer,'decline')} disabled={busy||uncertain}>{t('暂时不用，继续咨询','Not now; continue chatting','Tidak sekarang; lanjut konsultasi')}</button><button disabled={busy||uncertain} type="submit">{busy?t('保存中…','Saving…','Menyimpan…'):t('确认用途并保存','Confirm purpose and save','Konfirmasi tujuan dan simpan')}</button></div>
  </form>}</div>)}
  {offers.some(o=>['requested','simulated','queued','confirm_pending'].includes(o.state))&&<p className="consultation-service-result"><Check size={16}/>{t('请求已保存，发送和确认状态可在原咨询中核对。','Your request is saved. Delivery and confirmation remain separate.','Permintaan tersimpan. Pengiriman dan konfirmasi tetap terpisah.')}</p>}
  {error&&<p role="alert">{error}</p>}
  {!active.length&&reopen&&<button type="button" className="consultation-service-reopen" onClick={()=>{setOpened(reopen.id);setRecipient('');requestId.current=undefined;}}>{t('需要时重新选择接收方式','Choose a contact option when needed','Pilih cara menerima bila diperlukan')}</button>}
  <nav className="consultation-public-links" aria-label={t('随时找到UPER','Find UPER again','Temukan UPER kembali')}><a href={href('/enrollment')}><BookOpen size={16}/>{t('课程总列表','All classes','Semua kelas')}</a><a href="/api/enrollment/support/whatsapp" target="_blank" rel="noopener noreferrer"><MessageCircle size={16}/>WhatsApp</a><a href={href('/')}><Globe size={16}/>{t('UPER官网','UPER website','Situs UPER')}</a></nav>
 </section>;
}
