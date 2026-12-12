import{useEffect,useId,useRef,useState}from'react';
import{ArrowRight,RefreshCw,X}from'lucide-react';
import{AdminField}from'../AdminForm';
import type{ReceptionPresenceController}from'../../hooks/useReceptionPresence';
import{availabilityGuide,availabilityHintDismissed,dismissAvailabilityHint,receptionAvailabilityHintKey}from'../../utils/receptionAvailability';
import type{CrmLanguage}from'../../utils/crmLanguage';
import'../admin-form.css';
import'./reception-availability.css';

const browserStorage=()=>{try{return typeof window==='undefined'?undefined:window.localStorage;}catch{return undefined;}};
export function ReceptionAvailability({actorId,lang,presence,waitingCount,onWaiting}:{actorId:string;lang:CrmLanguage;presence:ReceptionPresenceController;waitingCount?:number;onWaiting:()=>void}){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const hintId=useId(),explanationId=useId(),control=useRef<HTMLInputElement>(null),box=useRef<HTMLDivElement>(null);
 const [tipDismissed,setTipDismissed]=useState(false);
 const [help,setHelp]=useState(()=>({actorId,dismissed:availabilityHintDismissed(browserStorage(),actorId)}));
 useEffect(()=>{
  setHelp({actorId,dismissed:availabilityHintDismissed(browserStorage(),actorId)});
  const changed=(event:StorageEvent)=>{if(event.key===receptionAvailabilityHintKey(actorId))setHelp({actorId,dismissed:availabilityHintDismissed(browserStorage(),actorId)});};
  window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed);
 },[actorId]);
 const{snapshot,connected,busy,error,retry,setAvailable}=presence,ready=!!connected&&!!snapshot?.self.online,eligible=snapshot?.self.eligible;
 const dismissed=help.actorId===actorId&&help.dismissed,guide=availabilityGuide(snapshot,connected,dismissed,waitingCount);
 const explanation=t('开启后，从「等待人工接手」选择会话。','When available, choose a conversation from Waiting for staff.','Saat siap, pilih percakapan dari antrean Menunggu staf.');
 const label=busy?t('正在更新…','Updating…','Memperbarui…'):error?t('接待状态未确认','Status not confirmed','Status belum pasti'):eligible===false?t('仅可查看','View only','Hanya lihat'):!ready?t('正在确认…','Checking…','Memeriksa…'):snapshot?.self.available?t('暂停接单','Pause intake','Jeda konsultasi baru'):t('开始接单','Start intake','Mulai terima konsultasi');
 function dismiss(){dismissAvailabilityHint(browserStorage(),actorId);setHelp({actorId,dismissed:true});if(control.current&&!control.current.disabled)control.current.focus({preventScroll:true});else box.current?.focus({preventScroll:true});}
 return <div ref={box} tabIndex={-1} className="reception-availability" data-tip-dismissed={tipDismissed||undefined} onMouseEnter={()=>setTipDismissed(false)} onFocus={()=>setTipDismissed(false)} onKeyDown={event=>{if(event.key==="Escape"){if(guide)dismiss();setTipDismissed(true);event.stopPropagation();}}} data-tone={error?'warning':ready&&snapshot?.self.available?'success':undefined}>
  <div className="reception-availability-row">
   <AdminField className="reception-availability-control"><input ref={control} className="admin-switch" type="checkbox" role="switch" aria-label={t('接待新咨询','Take new enquiries','Terima konsultasi baru')} aria-describedby={explanationId} checked={!!snapshot?.self.available} disabled={!ready||!eligible||busy} onChange={event=>void setAvailable(event.target.checked)}/><span className="reception-availability-status" role="status">{label}</span></AdminField>
   {error&&<button type="button" className="reception-availability-retry" onClick={()=>void retry()}><RefreshCw size={14} aria-hidden="true"/>{t('重新连接','Reconnect','Hubungkan ulang')}</button>}
  </div>
  <span id={explanationId} className="admin-required-note-sr">{eligible===false?t('当前账号仅可查看销售名单，没有接待权限。','This account can view the sales list but cannot receive enquiries.','Akun ini dapat melihat daftar sales, tetapi tidak berhak menerima konsultasi.'):explanation}</span>
  <span className="reception-availability-tip" role="tooltip">{eligible===false?t('当前账号仅可查看，没有接待权限。','This account is view-only.','Akun ini hanya dapat melihat.'):explanation}</span>
  {guide&&<aside className="reception-availability-guide" role="note" aria-labelledby={hintId}>
   <header><strong id={hintId}>{guide==='off'?t('准备接单？','Ready to start?','Siap menerima konsultasi?'):t('开始处理会话','Take a conversation','Ambil percakapan')}</strong><button type="button" aria-label={t('关闭接待引导','Dismiss availability guide','Tutup panduan kesiapan')} onClick={dismiss} title={t('知道了，不再提示','Got it; do not show again','Mengerti; jangan tampilkan lagi')}><X size={16}/></button></header>
   <p>{guide==='off'?t('点击「开始接单」，再从待接手队列选会话。','Select Start intake, then choose a waiting conversation.','Pilih Mulai terima konsultasi, lalu pilih percakapan yang menunggu.'):guide==='waiting'?t('有 '+waitingCount+' 段会话待接手。',waitingCount+' conversations are waiting.',waitingCount+' percakapan menunggu staf.'):guide==='checking'?t('正在读取待接手会话。','Loading waiting conversations.','Memuat percakapan yang menunggu.'):t('暂无待接手会话。','No conversations are waiting.','Belum ada percakapan yang menunggu.')}</p>
   <div className="reception-availability-guide-actions">{guide==='waiting'&&<button type="button" className="reception-availability-queue" onClick={()=>{dismiss();onWaiting();}}>{t('查看待接手','View waiting conversations','Lihat antrean')}<ArrowRight size={14} aria-hidden="true"/></button>}<button type="button" className="reception-availability-ack" onClick={dismiss}>{t('知道了','Got it','Mengerti')}</button></div>
  </aside>}
 </div>;
}
