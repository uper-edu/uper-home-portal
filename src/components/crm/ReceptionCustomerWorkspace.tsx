import {journeySource} from '../../utils/customerJourney';
import {AdEvidence,ReceptionJourney} from './CustomerJourney';
import {currentInquiryHint} from '../../utils/contactInquiry';
import {permissionText} from '../../utils/receptionContactPermission';
import {PermissionOverview,PermissionRecords,PermissionStatus,TemplateAdviceList,type TemplatePicker} from './ReceptionContactPermission';
import {contactSummary,contactTemplateAdvice} from '../../utils/receptionContactPermission';
import {supportedTemplate} from '../../utils/receptionTemplateComposer';
import {whatsappReplyText} from '../../utils/whatsappNotices';
import {useReceptionRecords} from '../../hooks/useReceptionRecords';
import {useReceptionTick} from '../../hooks/useReceptionViewport';
import {billingEntryPath} from '../../utils/whatsappBilling';
import type {IssueFocus} from '../../utils/receptionIssueDisplay';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {BookOpen,UserRound,MessageCircle,History,Clock,Info,ArrowRight,ExternalLink,ShieldQuestion} from 'lucide-react';
import {AdminDetailTabs} from '../admin/AdminDetailTabs';
import {AdminDisclosure} from '../admin/AdminDisclosure';
import {AdminStatus} from '../AdminStatus';
import {CrmOperationLayer} from './CrmOperationLayer';
import {ReceptionHint} from './ReceptionHint';
import {ReceptionConversionSummary,receptionDeliveryLabel} from './ReceptionDiagnostics';
import {CrmSalesStage} from './CrmSalesStage';
import {crmValue,type CrmLanguage} from '../../utils/crmLanguage';
import {formatCrmEventTime} from '../../utils/crmOperatingTime';
import {consultationFactText,consultationNextStepText,consultationOfferLabel} from '../../utils/consultationPresentation';
import {enrollmentCourseTitle,enrollmentClassStartLabel} from '../../utils/enrollmentCatalog';
import {enrollmentWorklistState,enrollmentProgressLabels,enrollmentProgressTone} from '../../utils/crmEnrollmentProgress';
import {whatsAppWindowState} from '../../utils/whatsappWindow';
import {receptionQualification,receptionWorkspaceAttention,receptionRegistrationGroups,receptionRecordDestination,receptionCountdown} from '../../utils/receptionCustomerWorkspace';
import {listLearningNeeds} from '../../utils/crmLeadPresentation';
import './reception-customer-workspace.css';

type Tab='overview'|'enrollment'|'followup'|'history';
type Props={permissionFocus?:{thread:string};onContactLocate?:(id:string)=>void;selectedTemplate?:string;onTemplatePick?:TemplatePicker;issueFocus?:IssueFocus;detail:any;lang:CrmLanguage;isLight:boolean;now:number;queueControl?:ReactNode;issues:ReactNode;contactControls:ReactNode;emailControl:ReactNode;onDenied:()=>void;onDiagnostics:(records:any)=>void;onInteract:()=>void;onLocate:(id:string)=>void;onFollowupReply?:(id:string)=>void};
function Remaining({duration,now}:{duration:number;now:number}){
 const tick=useReceptionTick(now,duration>0);
 return <>{receptionCountdown(Math.max(0,duration-(tick-now)))}</>;
}
export function ReceptionCustomerWorkspace({permissionFocus,onContactLocate,selectedTemplate,onTemplatePick,issueFocus,detail,lang,isLight,now,queueControl,issues,contactControls,emailControl,onDenied,onDiagnostics,onInteract,onLocate,onFollowupReply}:Props){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const thread=detail.thread,value=detail.consultation,profile=thread.profile??{},key=thread.channel+'/'+thread.id;
 const [tabs,setTabs]=useState<Record<string,Tab>>({}),[open,setOpen]=useState<Record<string,boolean>>({}),[limits,setLimits]=useState<Record<string,number>>({});
 const [layer,setLayer]=useState<{key:string;kind:'opportunity'|'order';record?:any}|null>(null);
 const [customer,setCustomer]=useState<{key:string;data?:any;error?:boolean}>();
 useEffect(()=>{
  if(issueFocus?.thread!==key)return;
  setTabs(old=>({...old,[key]:'overview'}));
  setOpen(old=>({...old,[key+':attention']:true}));
 },[issueFocus,key]);
 const active=tabs[key]??'overview',attention=receptionWorkspaceAttention(detail),facts=value?.facts?.current??{},qualification=receptionQualification(value,lang);
 const records=detail.customerProgress?.records??[],opportunities=detail.customerProgress?.opportunities??[],registrations=receptionRegistrationGroups(records);
 const customerId=detail.customerId??thread.leadId,next=consultationNextStepText(value,detail.customerProgress?.summary,lang);
 const audit=useReceptionRecords(detail,active,onDenied);
 const activity=audit.data?.activities??detail.activities;
 const conversions=audit.data?.conversions??detail.conversions;
 const pendingAudit=audit.loading?<p role="status">{t('正在读取记录…','Loading records…','Memuat catatan…')}</p>:audit.error?<p role="alert">{t('读取失败，','Unable to load. ','Gagal memuat. ')}<button type="button" className="reception-customer-action" onClick={audit.retry}>{t('重试','Retry','Coba lagi')}</button></p>:null;
 const source=thread.source?.first??thread.source,windows=thread.channel==='whatsapp'?whatsAppWindowState(thread.lastInboundAt,thread.freeEntryWindow,now):null;
 const entryPath=billingEntryPath(thread.source),websiteEntry=['chat','enrollment','website'].includes(entryPath);
 const hasAd=!!thread.freeEntryWindow||source?.hasAdClick===true||source?.source_type==='ad'||source?.referral?.source_type==='ad';
 const scroll=useRef<HTMLDivElement>(null),positions=useRef(new Map<string,number>());
 useEffect(()=>{if(layer?.key===key)document.querySelector<HTMLElement>('.reception-customer-detail-layer [data-admin-form-title]')?.focus({preventScroll:true});},[layer,key]);
 useEffect(()=>{const node=scroll.current;if(node)node.scrollTop=positions.current.get(key+':'+active)??0;},[key,active]);
 // The canonical customer endpoint enforces the existing customer ACL. No identity matching or writes.
 useEffect(()=>{
  if(!customerId)return;const controller=new AbortController();
  setCustomer({key});
  fetch('/api/crm/leads/'+encodeURIComponent(customerId),{cache:'no-store',signal:controller.signal}).then(async r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{if(!controller.signal.aborted)setCustomer({key,data});}).catch(()=>{if(!controller.signal.aborted)setCustomer({key,error:true});});
  return()=>controller.abort();
 },[key,customerId]);
 const customerData=customer?.key===key?customer.data:undefined;
 const customerUrl=customerData?receptionRecordDestination('customer',customerId):undefined;
 const choose=(tab:Tab)=>{onInteract();setTabs(v=>({...v,[key]:tab}));};
 const permission=contactSummary(thread);
 const hint=detail.canReply?currentInquiryHint(thread,detail.messages??[],now):undefined;
 const permissionTitle=t('联系许可与偏好','Contact permission & preferences','Izin dan preferensi kontak');
 const templates=(detail.canRecordContact===undefined?[]:detail.templates??[]).filter((item:any)=>supportedTemplate(item)&&!!contactTemplateAdvice(permission,item,lang));
 const matches=templates.filter((item:any)=>contactTemplateAdvice(permission,item,lang)?.kind==='match').length;
 const evidenceRef=useRef<HTMLDivElement>(null);
 const [reveal,setReveal]=useState(0);
 const showPermission=()=>{
  choose('history');
  setOpen(old=>({...old,[key+':preferences']:true}));
  setReveal(old=>old+1);
 };
 useEffect(()=>{if(permissionFocus?.thread===key)showPermission();},[permissionFocus]);
 useEffect(()=>{
  if(!reveal)return;
  const frame=requestAnimationFrame(()=>{
   const node=evidenceRef.current;
   if(node&&node.offsetHeight){node.scrollIntoView({block:'nearest'});node.querySelector('summary')?.focus({preventScroll:true});}
  });
  return ()=>cancelAnimationFrame(frame);
 },[reveal]);
 const expand=(kind:'opportunity'|'order',record?:any)=>{onInteract();setLayer({key,kind,record});};
 const group=(id:string,title:string,summary:ReactNode,body:ReactNode,defaultOpen=false)=>{
  const groupKey=key+':'+id;
  return <AdminDisclosure className="reception-customer-group" density="compact" open={open[groupKey]??defaultOpen} onToggle={e=>{const state=e.currentTarget.open;setOpen(old=>old[groupKey]===state?old:{...old,[groupKey]:state});}} heading={<><strong>{title}</strong><span className="reception-customer-group-summary">{summary}</span></>}>{body}</AdminDisclosure>;
 };
 const row=(name:string,content:ReactNode)=>content===undefined||content===null||content===''?null:<div className="reception-customer-row" key={name}><dt>{name}</dt><dd>{content}</dd></div>;
 const status=(text:string,tone:'neutral'|'success'|'warning'|'danger'|'info'='neutral')=><AdminStatus tone={tone} showDot={false}>{text}</AdminStatus>;
 const link=(label:string,fn:()=>void)=><button type="button" className="reception-customer-action" onClick={()=>{onInteract();fn();}}>{label}<ArrowRight size={13} aria-hidden="true"/></button>;
 const contacts=[{label:'Email',value:profile.email},{label:'WhatsApp',value:profile.whatsapp},...['email','whatsapp'].filter(k=>value?.contact?.[k]&&value.contact[k]!==profile[k]).map(k=>({label:(k==='email'?'Email':'WhatsApp')+' · '+t('本次提供，未验证','Supplied here, unverified','Diberikan di sini, belum diverifikasi'),value:value.contact[k]}))].filter(r=>typeof r.value==='string'&&r.value.trim());
 const needs=[['level',t('级别','Level','Level')],['format',t('班型','Class format','Jenis kelas')],['schedule',t('时段','Availability','Jadwal')],['budget',t('预算','Budget','Anggaran')],['start',t('开始','Start','Mulai')],['goal',t('目标','Goal','Tujuan')],['concern',t('顾虑','Concerns','Kendala')]].filter(([field])=>facts[field]);
 const fallback=listLearningNeeds(profile,lang),tasks=customerData?.tasks??[];
 const counts:{id:Tab;label:string;icon:any}[]=[{id:'overview',label:t('概览','Overview','Ringkasan'),icon:UserRound},{id:'enrollment',label:t('报名','Enrolments','Pendaftaran'),icon:BookOpen},{id:'followup',label:t('跟进','Follow-up','Tindak lanjut'),icon:MessageCircle},{id:'history',label:t('记录','Records','Catatan'),icon:History}];
 const countFor=(id:Tab)=>attention[id]+(id==='followup'?tasks.filter((task:any)=>['open','overdue'].includes(task.status)).length:0);
 function registration(record:any,showOrder=true,currentOpportunity?:string){
  const state=enrollmentWorklistState(record),title=record.class?enrollmentCourseTitle(record.class,lang):record.criteria?.level??t('课程需求','Course request','Kebutuhan kursus');
  const label=state==='closed_balance'?t('订单结束，款项待核对','Ended; funds need review','Berakhir; dana perlu diperiksa'):enrollmentProgressLabels[state as keyof typeof enrollmentProgressLabels];
  const amount=(n:number)=>new Intl.NumberFormat(lang==='id'?'id-ID':lang==='zh'?'zh-CN':'en-US',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
  return <article className="reception-customer-registration" key={record.kind+':'+record.id}><div className="reception-customer-registration-head"><strong>{title}</strong>{status(crmValue(label??record.state,lang),state==='closed_balance'?'warning':enrollmentProgressTone(state as any))}</div><dl>{row(t('学员','Learner','Siswa'),record.learnerName)}{row(t('开课','Starts','Mulai'),record.class&&enrollmentClassStartLabel(record.class,lang))}{row(t('报名编号','Registration','Nomor pendaftaran'),record.id)}{row(t('应付','Amount due','Tagihan'),typeof record.price==='number'?amount(record.price):undefined)}{row(t('已核实到账','Verified payment','Pembayaran terverifikasi'),typeof record.received==='number'?amount(record.received):undefined)}{row(t('付款截止','Payment deadline','Batas pembayaran'),record.paymentDueAt&&formatCrmEventTime(record.paymentDueAt))}</dl><div className="reception-customer-actions">{showOrder&&link(t('查看报名详情','Registration details','Detail pendaftaran'),()=>expand('order',record))}{record.opportunityId!==currentOpportunity&&record.opportunityId&&opportunities.some((o:any)=>o.id===record.opportunityId)&&link(t('查看商机','View opportunity','Lihat peluang'),()=>expand('opportunity',opportunities.find((o:any)=>o.id===record.opportunityId)))}</div></article>;
 }
 function recordList(items:any[],id:string){const limit=limits[key+id]??5;return <>{items.slice(0,limit).map(r=>registration(r))}{items.length>limit&&link(t('查看更多','Show more','Lihat lagi')+' · '+(items.length-limit),()=>setLimits(v=>({...v,[key+id]:limit+5})))}</>;}
 const attentionTabs=counts.filter(c=>countFor(c.id)>0&&c.id!==active);
 const layerData=layer?.key===key?layer:null;
 return <div className="reception-customer-workspace">
  <AdminDetailTabs id={'reception-customer-'+thread.id} value={active} contentId={'reception-customer-body-'+thread.id} label={t('客户工作区','Customer workspace','Ruang kerja pelanggan')} tabs={counts.map(c=>({...c,label:c.label+(countFor(c.id)?' · '+countFor(c.id):'')}))} onChange={id=>choose(id as Tab)}/>
  <div className="reception-customer-scroll" ref={scroll} id={'reception-customer-body-'+thread.id} role="tabpanel" aria-labelledby={'reception-customer-'+thread.id+'-tab-'+active} onScroll={e=>positions.current.set(key+':'+active,e.currentTarget.scrollTop)}>
   {!!attentionTabs.length&&<div className="reception-customer-attention" aria-label={t('其他待处理事项','Other items needing attention','Hal lain yang perlu ditangani')}>{attentionTabs.map(c=><button key={c.id} type="button" onClick={()=>choose(c.id)}><Info size={13}/>{c.id==='history'&&attention.preference?t('联系限制','Contact restriction','Pembatasan kontak'):c.id==='history'&&attention.conversions?t('回传异常','Delivery issue','Masalah pengiriman'):c.id==='enrollment'?t('报名待处理','Registration needs action','Pendaftaran perlu ditangani'):c.label} · {countFor(c.id)}<ArrowRight size={12}/></button>)}</div>}
   <div hidden={active!=='overview'}>
    {(attention.overview>0||next||thread.help?.issues?.length>0)&&group('attention',t('当前待处理','Current actions','Tindakan saat ini'),attention.overview?<span className="reception-ticket-count">{attention.overview}</span>:null,<>{issues}{next&&<p className="reception-customer-next"><ArrowRight size={14}/>{next}</p>}{attention.identity&&<p className="admin-status" data-tone="warning"><ShieldQuestion size={14}/>{t('身份待核对，不自动合并客户或开放历史订单。','Review identity; no automatic merge or access to past orders.','Periksa identitas; pelanggan tidak digabung dan pesanan lama tidak dibuka otomatis.')}</p>}{attention.recognition>0&&<p role="status">{t('需求整理未完成，请核对原消息。','Needs extraction is incomplete. Review the original message.','Perincian kebutuhan belum selesai. Periksa pesan asli.')}</p>}{attention.services>0&&<p role="status">{t('资料请求未完成，请核对具体请求。','The information request is incomplete. Review the request.','Permintaan informasi belum selesai. Periksa permintaan.')}</p>}</>,attention.overview>0||!!next)}
    {detail.templates&&detail.canRecordContact!==undefined&&group('permission-summary',permissionTitle,<PermissionStatus summary={permission} lang={lang}/>,<><PermissionOverview summary={permission} lang={lang} onOpen={showPermission}/>
     {hint&&<div className="reception-ask-hint">
      <strong>{t('AI 建议询问 · ','AI suggestion · ','Saran AI · ')}{permissionText(lang).topics[hint.topic]}</strong>
      <p>{t('仅供销售参考。人工接待时可在回复框选择「询问意愿」。','For staff only. Choose Ask permission when handling the conversation.','Hanya untuk staf. Pilih Tanya izin saat menangani percakapan.')}</p>
      <button type="button" className="reception-customer-action" onClick={()=>onLocate(hint.messageId)}>{t('查看相关来信','View message','Lihat pesan')}</button>
     </div>}
    </>,true)}
    {(needs.length>0||fallback.length>0||profile.targetHskLevel||value?.summary)&&group('needs',t('课程需求','Learning needs','Kebutuhan belajar'),facts.level?consultationFactText('level',facts.level.fact.value,lang):profile.targetHskLevel??'',<>{value?.summary&&<p className="reception-customer-note">{value.summary}</p>}<dl>{needs.map(([field,label])=>row(label,consultationFactText(field,facts[field].fact.value,lang)))}{!needs.length&&<>{row(t('目标级别','Target level','Target level'),profile.targetHskLevel)}{fallback.map(r=>row(r.label,r.value))}</>}</dl>{needs.length>0&&<AdminDisclosure density="compact" heading={t('需求依据','Needs evidence','Bukti kebutuhan')}>{needs.map(([field,label])=><div key={field}><strong>{label}</strong><blockquote>{facts[field].fact.evidence?.quote}</blockquote>{facts[field].fact.evidence?.messageId&&link(t('查看原消息','View original message','Lihat pesan asli'),()=>onLocate(facts[field].fact.evidence.messageId))}</div>)}</AdminDisclosure>}</>,true)}
    {detail.canRecordContact!==undefined&&<ReceptionJourney key={key} {...{detail,lang,isLight,onLocate}}/>}
    {templates.length>0&&group('template-advice',t('模板发送建议','Template guidance','Saran templat'),t('匹配 ','Matches ','Cocok ')+matches+'/'+templates.length,
     <TemplateAdviceList key={key} summary={permission} lang={lang} templates={templates} selected={selectedTemplate??''} isLight={isLight} onPick={onTemplatePick}/>,!!selectedTemplate||windows?.service.state==='closed')}
    {group('customer',t('客户与联系','Customer & contact','Pelanggan & kontak'),customerId?t('已关联客户','Customer linked','Pelanggan tertaut'):t('尚未关联','Not linked','Belum tertaut'),<><dl>{row(t('课程咨询','Course enquiry','Konsultasi kursus'),status(qualification.label,qualification.tone))}{contacts.map(r=>row(r.label,r.value))}{row(t('客户负责人','Customer owner','Pemilik pelanggan'),profile.ownerName??profile.owner)}</dl>{!contacts.length&&<p className="reception-customer-note">{t('尚无站外联系方式；先解决当前问题，在有具体帮助时邀请留资。','No offsite contact yet. Answer the question and invite contact details when useful.','Belum ada kontak di luar situs. Jawab pertanyaan dan minta kontak saat ada manfaat jelas.')}</p>}{value?.contact&&<p className="reception-customer-note">{t('本次提供的联系方式用于预填，不代表身份已验证。','Contact supplied here can prefill forms; it does not verify identity.','Kontak yang diberikan dapat mengisi formulir; bukan verifikasi identitas.')}</p>}</>,true)}
    {group('business',t('报名概况','Registration summary','Ringkasan pendaftaran'),String(records.length),<><dl>{row(t('商机','Opportunities','Peluang'),opportunities.length)}{row(t('当前报名','Current registrations','Pendaftaran saat ini'),registrations.current.length)}{row(t('历史与已确认','History & confirmed','Riwayat & terkonfirmasi'),registrations.history.length)}</dl>{records.length||opportunities.length?link(t('查看商机和报名','View opportunities & registrations','Lihat peluang & pendaftaran'),()=>choose('enrollment')):<p className="reception-customer-note">{t('尚未报名，按当前需求提供帮助。','No registration yet. Help with the current needs.','Belum mendaftar. Bantu kebutuhan saat ini.')}</p>}</>,attention.enrollment>0)}
    {windows&&group('windows',t('WhatsApp沟通','WhatsApp windows','Jendela WhatsApp'),windows.service.state==='open'?<span role="timer" aria-live="off" title={t('普通回复剩余时间','Free-form reply time remaining','Sisa waktu balasan biasa')}><Clock size={12} aria-hidden="true"/> {<Remaining now={now} duration={windows.service.remainingMs}/>}</span>:whatsappReplyText(lang,'templates'),<dl>{row(t('普通回复','Free-form replies','Balasan biasa'),<span className="reception-customer-window"><Clock size={13}/><span role="timer" aria-live="off">{windows.service.state==='open'?<Remaining now={now} duration={windows.service.remainingMs}/>:windows.service.state==='closed'?whatsappReplyText(lang,'resume'):t('时间未确认','Time unconfirmed','Waktu belum pasti')}</span><ReceptionHint label={t('什么时候可以发普通回复','When free-form replies are available','Kapan bisa membalas dengan pesan biasa')} explanation={whatsappReplyText(lang,'rule')}><Info size={13}/></ReceptionHint></span>)}{(hasAd||websiteEntry)&&row(t('广告免费期','Ad-entry free window','Periode gratis iklan'),<span className="reception-customer-window"><Clock size={13}/><span role="timer" aria-live="off">{windows.freeEntry.state==='open'?<Remaining now={now} duration={windows.freeEntry.remainingMs}/>:windows.freeEntry.state==='expired'?t('已结束','Ended','Berakhir'):websiteEntry?t('网站中转不新开免费期','Website handoff opens no free window','Peralihan situs tidak membuka periode gratis'):t('免费期未确认','Free window unconfirmed','Periode gratis belum pasti')}</span><ReceptionHint label={t('广告免费资格说明','About ad-entry eligibility','Tentang kelayakan gratis iklan')} explanation={t('仅按Meta回执确认免费资格和结束时间。经报名页或Chat中转不会新开免费期，也不会清除此前仍有效的确认窗口。广告归因与免费资格分开；24小时回复权限独立。','Meta receipts confirm free eligibility and its expiry. Enrollment or Chat handoffs open no new free window and do not cancel an existing confirmed one. Ad attribution and 24-hour reply permission are separate.','Tanda terima Meta memastikan kelayakan gratis dan batasnya. Peralihan Pendaftaran atau Chat tidak membuka periode gratis baru atau menghapus periode terkonfirmasi yang masih berlaku. Atribusi iklan dan izin balas 24 jam terpisah.')}><Info size={13}/></ReceptionHint></span>)}</dl>,windows.service.state==='closed')}
   </div>
   <div hidden={active!=='enrollment'}>
    {group('current-orders',t('当前报名','Current registrations','Pendaftaran saat ini'),String(registrations.current.length),registrations.current.length?recordList(registrations.current,'current'):<p className="reception-customer-note">{t('暂无待处理报名。','No active registration to handle.','Tidak ada pendaftaran yang perlu ditangani.')}</p>,true)}
    {opportunities.length>0&&group('opportunities',t('商机','Opportunities','Peluang'),String(opportunities.length),opportunities.map((o:any)=><article className="reception-customer-registration" key={o.id}><strong>{[o.learnerName,o.level].filter(Boolean).join(' · ')}</strong><dl>{row(t('销售沟通','Sales communication','Komunikasi penjualan'),<CrmSalesStage stage={o.salesStage} lang={lang}/>)}{row(t('关联报名','Registrations','Pendaftaran'),records.filter((r:any)=>r.opportunityId===o.id).length)}</dl>{link(t('查看商机','View opportunity','Lihat peluang'),()=>expand('opportunity',o))}</article>),true)}
    {registrations.history.length>0&&group('historical-orders',t('历史与已确认报名','History & confirmed registrations','Riwayat & pendaftaran terkonfirmasi'),String(registrations.history.length),recordList(registrations.history,'history'),false)}
   </div>
   <div hidden={active!=='followup'}>
    {group('followup',t('销售下一步','Sales next step','Langkah penjualan berikutnya'),tasks.length?String(tasks.length):'',<>{next&&<p className="reception-customer-next">{next}</p>}<dl>{row(t('真实销售进展','Recorded sales progress','Progres penjualan tercatat'),<CrmSalesStage stage={profile.currentStage} lang={lang}/>)}{row(t('客户负责人','Customer owner','Pemilik pelanggan'),profile.ownerName??profile.owner)}{row(t('会话接手人','Conversation handler','Petugas percakapan'),thread.ownerId)}</dl>{queueControl&&<div className="reception-customer-actions">{queueControl}</div>}{customerId&&(customer?.key!==key||!customer.data&&!customer.error)&&<p role="status" className="reception-customer-note">{t('正在读取客户跟进…','Loading customer follow-up…','Memuat tindak lanjut pelanggan…')}</p>}{customer?.key===key&&customer.error&&<p role="status">{t('客户跟进资料暂无法读取，当前对话仍可查看。','Customer follow-up could not be loaded; the conversation remains available.','Data tindak lanjut belum dapat dimuat; percakapan tetap tersedia.')}</p>}{tasks.map((task:any)=><article className="reception-customer-registration" key={task.id}><strong>{task.details?.action??crmValue(task.kind,lang)}</strong><dl>{row(t('状态','Status','Status'),crmValue(task.status,lang))}{row(t('计划时间','Scheduled','Jadwal'),task.dueAt||task.due_at?formatCrmEventTime(task.dueAt??task.due_at):undefined)}</dl></article>)}{customerUrl&&<a className="reception-customer-action" href={customerUrl} target="_blank" rel="noopener noreferrer">{t('打开客户档案','Open customer record','Buka data pelanggan')}<ExternalLink size={13}/></a>}</>,true)}
    {pendingAudit??group('activities',t('销售参与','Staff activity','Aktivitas staf'),String(activity?.length??0),<>{(activity??[]).length?<>{(activity??[]).slice(0,limits[key+'activities']??10).map((a:any)=><dl className="reception-customer-activity" key={a.id}>{row(t('动作','Action','Tindakan'),activityLabel(a.kind,lang))}{row(t('销售','Staff','Staf'),a.actor)}{row(t('时间','Time','Waktu'),formatCrmEventTime(a.created_at))}{a.data?.text&&row(t('核实信息','Verified information','Informasi terverifikasi'),a.data.text)}</dl>)}{detail.activities.length>(limits[key+'activities']??10)&&link(t('查看更多','Show more','Lihat lagi'),()=>setLimits(v=>({...v,[key+'activities']:(v[key+'activities']??10)+10})))}</>:<p className="reception-customer-note">{t('暂无销售参与记录；聊天原文保留在中央对话。','No staff activity recorded; messages remain in the conversation.','Belum ada aktivitas staf; pesan tetap ada di percakapan.')}</p>}</>,false)}
   </div>
   <div hidden={active!=='history'}>
    {detail.billing&&group('billing',t('消息费用','Message costs','Biaya pesan'),t('按Meta回执','From Meta receipts','Dari bukti Meta'),<><dl>{row(t('已记录免费用量','Recorded free usage','Kuota gratis tercatat'),detail.billing.quota.knownFreeUsed+' / 1000')}{row(t('账期时区','Billing timezone','Zona waktu tagihan'),detail.billing.quota.timeZone)}{row(t('转入路径','Entry path','Jalur masuk'),entryPath==='chat'?t('官网Chat → WhatsApp','Website Chat → WhatsApp','Chat situs → WhatsApp'):entryPath==='enrollment'?t('报名页 → WhatsApp','Enrollment → WhatsApp','Pendaftaran → WhatsApp'):entryPath==='ctwa'?t('广告直达WhatsApp','Ad directly to WhatsApp','Iklan langsung ke WhatsApp'):t('其他入口','Other entry','Pintu masuk lain'))}</dl><p className="reception-customer-note">{t('广告来源与免费资格分开。消息已有回执时直接展示计费结果；新台账不回填历史，没有记录不代表免费。AI费用另计。','Ad attribution and free eligibility are separate. Existing receipts show their pricing result. The new ledger does not backfill history; missing records never mean free. AI costs are separate.','Atribusi iklan dan kelayakan gratis terpisah. Bukti yang ada menampilkan hasil biaya. Buku baru tidak mengisi riwayat; catatan kosong bukan berarti gratis. Biaya AI terpisah.')}</p></>,detail.billing.messages.some((m:any)=>m.state==='unknown'))}

    {detail.canRecordContact!==undefined&&<div ref={evidenceRef}>{group('preferences',permissionTitle,<PermissionStatus summary={permission} lang={lang}/>,<>
     <PermissionRecords key={key} events={audit.data?.contactEvents??detail.contactEvents} pending={!!pendingAudit} summary={permission} lang={lang} onLocate={onContactLocate??onLocate} onBack={()=>choose('overview')}/>
     {contactControls}
    </>,attention.preference)}</div>}
    {source&&group('source',t('来源记录','Source records','Catatan sumber'),thread.channel==='whatsapp'?'WhatsApp':t('官网Chat','Website Chat','Chat situs'),<><dl>{sourceRows(source,lang).map(r=>row(r.label,r.value))}</dl><AdminDisclosure density="compact" heading={t('查看来源依据','View source evidence','Lihat bukti sumber')}><AdEvidence lang={lang} isLight={isLight} s={journeySource(source)}/></AdminDisclosure></>,false)}
    {pendingAudit??group('conversions',t('回传记录','Conversion delivery','Pengiriman konversi'),attention.conversions?status(String(attention.conversions),'warning'):null,<><ReceptionConversionSummary conversions={conversions} thread={thread} lang={lang}/>{link(t('发送状态与回传记录','Sending status & conversion records','Status pengiriman & catatan konversi'),()=>onDiagnostics(audit.data??detail))}</>,attention.conversions>0)}
    {(value?.requests?.length>0||value?.subscription)&&group('requests',t('资料与订阅','Information & subscription','Informasi & langganan'),String(value.requests?.length??0),<>{(value.requests??[]).map((r:any)=><article className="reception-customer-registration" key={r.id}><strong>{consultationOfferLabel(r.kind,lang)}</strong><dl>{row(t('状态','Status','Status'),receptionDeliveryLabel(r.state,lang))}{row(t('收件人','Recipient','Penerima'),r.recipient)}{row(t('时间','Time','Waktu'),r.requested_at&&formatCrmEventTime(r.requested_at))}{row(t('投递结果','Delivery outcome','Hasil pengiriman'),r.data?.deliveryReason&&t('请核对原结果，不重复发送。','Check the original result; do not resend.','Periksa hasil asli; jangan kirim ulang.'))}</dl>{r.data?.replyMessageId&&link(t('定位站内回复','Find the chat reply','Lihat balasan chat'),()=>onLocate(r.data.replyMessageId))}{onFollowupReply&&r.state==='requested'&&r.delivery_channel==='current'&&['answer','class_watch'].includes(r.kind)&&<><p>{r.data?.proposal?.reason}</p>{link(t('回复此请求','Reply to this request','Balas permintaan ini'),()=>onFollowupReply(r.id))}</>}</article>)}{emailControl}</>,attention.services>0)}
   </div>
  </div>
  {layerData&&<CrmOperationLayer className="reception-customer-detail-layer" customerContext={false} title={layerData.kind==='opportunity'?t('商机详情','Opportunity details','Detail peluang'):t('报名详情','Registration details','Detail pendaftaran')} context={thread.name} lang={lang} isLight={isLight} onClose={()=>setLayer(null)}>
   {layerData.kind==='opportunity'?<><dl className="reception-customer-layer-rows">{row(t('学员','Learner','Siswa'),layerData.record.learnerName)}{row(t('级别','Level','Level'),layerData.record.level)}{row(t('销售沟通','Sales communication','Komunikasi penjualan'),<CrmSalesStage stage={layerData.record.salesStage} lang={lang}/>)}</dl>{records.filter((r:any)=>r.opportunityId===layerData.record.id).map((r:any)=>registration(r,true,layerData.record.id))}<a className="reception-customer-action" href={receptionRecordDestination('opportunity',layerData.record.id,customerId)} target="_blank" rel="noopener noreferrer">{t('进入完整商机详情','Open full opportunity','Buka detail lengkap peluang')}<ExternalLink size={13}/></a></>:<>{registration(layerData.record,false)}{layerData.record.attribution&&<AdminDisclosure density="compact" heading={t('订单归因记录','Order attribution record','Catatan atribusi pesanan')}><pre>{JSON.stringify(layerData.record.attribution,null,2)}</pre></AdminDisclosure>}</>}
  </CrmOperationLayer>}
 </div>;
}
function activityLabel(kind:string,lang:CrmLanguage){
 const labels:Record<string,[string,string,string]>={'help.identified':['发现求助','Help identified','Bantuan ditemukan'],'help.takeover':['交接会话','Conversation handover','Serah terima percakapan'],'help.claim':['接手','Took over','Mengambil alih'],'help.finish':['恢复自动','Resumed AI','Melanjutkan AI'],'help.resume':['恢复自动','Resumed AI','Melanjutkan AI'],'help.release':['交回队列','Returned to queue','Dikembalikan ke antrean'],'assistance.verified':['补充核实信息','Added verified information','Menambahkan informasi terverifikasi'],'message.submitted':['提交回复／备注','Reply / note submitted','Balasan / catatan diajukan'],'message.delivered':['回复已送达','Reply delivered','Balasan sampai'],'message.read':['回复已读','Reply read','Balasan dibaca']};
 return (labels[kind]??['其他接待活动','Other service activity','Aktivitas layanan lain'])[lang==='zh'?0:lang==='id'?2:1];
}
function sourceRows(source:any,lang:CrmLanguage){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 return [{label:t('平台','Platform','Platform'),value:source.utm_source??(source.hasAdClick||source.source_type==='ad'?'Meta':undefined)},{label:t('活动','Campaign','Kampanye'),value:source.meta_campaign_name??source.utm_campaign},{label:t('广告组','Ad set','Set iklan'),value:source.meta_adset_name},{label:t('广告','Ad','Iklan'),value:source.headline??source.meta_ad_name},{label:t('入口','Entry','Pintu masuk'),value:source.entry??source.ref}].filter(r=>typeof r.value==='string'&&r.value.trim());
}
