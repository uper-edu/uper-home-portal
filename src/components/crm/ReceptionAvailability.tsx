import{useEffect,useId,useRef,useState}from'react';
import{ArrowRight,Headset,RefreshCw,X}from'lucide-react';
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
 const explanation=t('开启表示可接新咨询；请从“等待人工接手”队列主动接手，系统不会自动派单。已有会话照常处理。','Turn on to show availability, then take a conversation from Waiting for staff. Assignment is manual; existing conversations continue.','Aktifkan untuk menunjukkan kesiapan, lalu ambil percakapan dari Menunggu staf. Pembagian tetap manual; percakapan lama tetap berjalan.');
 const label=busy?t('正在更新…','Updating…','Memperbarui…'):error?t('接待状态未确认','Status not confirmed','Status belum pasti'):eligible===false?t('仅可查看','View only','Hanya lihat'):!ready?t('正在确认…','Checking…','Memeriksa…'):snapshot?.self.available?t('可接新咨询','Available for enquiries','Siap menerima konsultasi'):t('暂不接新咨询','Not taking new enquiries','Belum menerima konsultasi');
 function dismiss(){dismissAvailabilityHint(browserStorage(),actorId);setHelp({actorId,dismissed:true});if(control.current&&!control.current.disabled)control.current.focus({preventScroll:true});else box.current?.focus({preventScroll:true});}
 return <div ref={box} tabIndex={-1} className="reception-availability" data-tip-dismissed={tipDismissed||undefined} onMouseEnter={()=>setTipDismissed(false)} onFocus={()=>setTipDismissed(false)} onKeyDown={event=>{if(event.key==="Escape"){if(guide)dismiss();setTipDismissed(true);event.stopPropagation();}}} data-tone={error?'warning':ready&&snapshot?.self.available?'success':undefined}>
  <div className="reception-availability-row">
   <AdminField className="reception-availability-control"><span className="reception-availability-label"><Headset size={15} aria-hidden="true"/>{t('我的接待','My availability','Kesiapan saya')}</span><input ref={control} className="admin-switch" type="checkbox" role="switch" aria-label={t('我的接待：接新咨询','My availability: take new enquiries','Kesiapan saya: menerima konsultasi baru')} aria-describedby={explanationId} checked={!!snapshot?.self.available} disabled={!ready||!eligible||busy} onChange={event=>void setAvailable(event.target.checked)}/><span className="reception-availability-status" role="status">{label}</span></AdminField>
   {error&&<button type="button" className="reception-availability-retry" onClick={()=>void retry()}><RefreshCw size={14} aria-hidden="true"/>{t('重新连接','Reconnect','Hubungkan ulang')}</button>}
  </div>
  <span id={explanationId} className="admin-required-note-sr">{eligible===false?t('当前账号仅可查看销售名单，没有接待权限。','This account can view the sales list but cannot receive enquiries.','Akun ini dapat melihat daftar sales, tetapi tidak berhak menerima konsultasi.'):explanation}</span>
  <span className="reception-availability-tip" role="tooltip">{eligible===false?t('当前账号仅可查看，没有接待权限。','This account is view-only.','Akun ini hanya dapat melihat.'):explanation}</span>
  {guide&&<aside className="reception-availability-guide" role="note" aria-labelledby={hintId}>
   <header><strong id={hintId}>{guide==='off'?t('准备接新咨询？','Ready for new enquiries?','Siap menerima konsultasi baru?'):t('下一步：主动接手','Next: take a conversation','Berikutnya: ambil percakapan')}</strong><button type="button" aria-label={t('关闭接待引导','Dismiss availability guide','Tutup panduan kesiapan')} onClick={dismiss} title={t('知道了，不再提示','Got it; do not show again','Mengerti; jangan tampilkan lagi')}><X size={16}/></button></header>
   <p>{guide==='off'?t('开启“我的接待”，再到“等待人工接手”队列主动接手。系统不会自动派单。','Turn on My availability, then take a conversation from Waiting for staff. Conversations are not assigned automatically.','Aktifkan Kesiapan saya, lalu ambil percakapan dari Menunggu staf. Percakapan tidak dibagikan otomatis.'):guide==='waiting'?t('当前有'+waitingCount+'段会话等待人工接手，请主动选择并接手。系统不会自动派单。',waitingCount+' conversations are waiting for staff. Choose one and take it over; assignment is manual.',waitingCount+' percakapan menunggu staf. Pilih dan ambil percakapannya; pembagian tetap manual.'):guide==='checking'?t('队列正在加载。请从“等待人工接手”队列主动选择会话。','The queue is loading. Choose a conversation from Waiting for staff.','Antrean sedang dimuat. Pilih percakapan dari Menunggu staf.'):t('当前暂无待接手会话，后续会在“等待人工接手”队列中出现。','No conversations are waiting right now. New requests will appear in Waiting for staff.','Belum ada percakapan yang menunggu. Permintaan baru akan muncul di Menunggu staf.')}</p>
   <div className="reception-availability-guide-actions">{guide==='waiting'&&<button type="button" className="reception-availability-queue" onClick={()=>{dismiss();onWaiting();}}>{t('查看待接手','View waiting conversations','Lihat antrean')}<ArrowRight size={14} aria-hidden="true"/></button>}<button type="button" className="reception-availability-ack" onClick={dismiss}>{t('知道了','Got it','Mengerti')}</button></div>
  </aside>}
 </div>;
}
