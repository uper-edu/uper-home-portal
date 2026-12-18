import {AdEvidence} from './CustomerJourney';
import {formatConversationTime} from '../../utils/receptionMessageTime';
import {ReceptionPermissionInquiry} from './ReceptionPermissionInquiry';
import {selectedInquiry,inquiryAvailable} from '../../utils/contactInquiry';
import type {ContactTopic} from '../../utils/contactPreferences';
import {AdminDetailTabs} from '../admin/AdminDetailTabs';
import {PanelsTopLeft} from 'lucide-react';
import {useId} from 'react';
import {whatsappNotice,whatsappReplyText} from '../../utils/whatsappNotices';
import {useReceptionViewport} from '../../hooks/useReceptionViewport';
import {useReceptionPopover} from './useReceptionPopover';
import {ReceptionLegend} from './ReceptionLegend';
import {Ellipsis,ArrowDown,Bot} from 'lucide-react';
import {useReceptionSync,useVisibleReceipt} from '../../hooks/useReceptionSync';
import {receptionRequest as request} from '../../utils/receptionRefresh';
import {useReceptionDrafts,useReceptionDeadline} from '../../hooks/useReceptionDrafts';
import {ReceptionLearnerLinks,type LearnerPreview} from './ReceptionLearnerLinks';
import {consultationOfferLabel} from '../../utils/consultationPresentation';
import {AdminSingleSelect} from '../admin/AdminSingleSelect';
import {useLocation,useNavigate} from 'react-router-dom';
import {monitorApi,monitorRecordFocus} from '../../utils/consultationMonitor';
import {ReceptionToolbar} from './ReceptionToolbar';
import {ReceptionListTools,emptyFilters,initialReceptionFilters} from './ReceptionListTools';
import type {ReceptionLegendHandle} from './ReceptionLegend';
import {useReceptionPresence} from '../../hooks/useReceptionPresence';
import {isInboxPath} from '../../utils/receptionNavigation';
import {ReceptionMessageAttention} from './ReceptionMessageAttention';
import {ReceptionReplyFocus} from './ReceptionReplyFocus';
import {CrmOperationLayer} from './CrmOperationLayer';
import {AdminConfirmation} from '../admin/AdminConfirmation';
import {sendCharge} from '../../utils/whatsappBilling';
import {WhatsAppFeeBadge,WhatsAppCostPreview,WhatsAppBillingReport} from './WhatsAppBilling';
import {CourseEmailControl} from './CourseEmailControl';
import {authorizedReceptionIssues,receptionIssueReplySources} from '../../utils/receptionIssueReply';
import {ReceptionContactControls} from './ReceptionContactControls';
import {readTemplateDraft} from '../../utils/receptionTemplateComposer';
import {contactSummary,marketingRestriction} from '../../utils/receptionContactPermission';
import type {TemplatePicker} from './ReceptionContactPermission';
import {ReceptionTemplateComposer} from './ReceptionTemplateComposer';
import {AdminListPagination} from '../admin/AdminList';
import '../admin/admin-list.css';
import {currentOrderFullyPaid} from '../../utils/whatsappMetrics';
import {ReceptionConversionFacts,ReceptionDiagnostics,receptionDeliveryLabel,receptionReasonLabel} from './ReceptionDiagnostics';
import {AdminPageAction} from '../admin/AdminPageAction';
import {receptionModeControl,receptionModeAction} from '../../utils/receptionMode';
import {AdminBinarySwitch} from '../admin/AdminBinarySwitch';
import '../admin/admin-binary-switch.css';
import {SocialProfileIcon} from '../SocialProfileIcon';
import {ReceptionWorkBadge} from './ReceptionWorkBadge';
import {ReceptionIssues} from './ReceptionIssues';
import {receptionAttentionTone,receptionWork,isReceptionAttachment,receptionOpenIssues,receptionMessageIssues} from '../../utils/receptionWork';
import {receptionReplyDelivered,receptionReactionSummary,receptionVisibleReplyIds} from '../../utils/receptionService';
import {WhatsAppInteractiveMessage} from './WhatsAppInteractiveMessage';
import './whatsapp-interactive-message.css';
import {ReceptionCustomerWorkspace} from './ReceptionCustomerWorkspace';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {AlertCircle,ArrowLeft,ArrowUpRight,Check,CheckCheck,ChevronRight,LockKeyhole,MessageCircle,RefreshCw,Send,Smile,UserRound,X,LogOut,Sparkles,FileX,Globe,Headset,SearchX,History,PanelRight} from 'lucide-react';
import {AdminDiscardDialog} from '../admin/AdminDiscardDialog';
import {ReceptionEmojiPicker} from './ReceptionEmojiPicker';
import {emojiInsert} from '../../utils/receptionEmoji';
import {crmInstant,formatCrmEventTime} from '../../utils/crmOperatingTime';
import {receptionMessageLink,receptionFollowTarget,receptionNeedsAttention,receptionResponseAccepted,type ReceptionHelp} from '../../utils/reception';
import {customerWindow} from '../../utils/whatsapp';
import {contactReplyRestriction} from '../../utils/contactPreferences';
import type {CrmLanguage} from '../../utils/crmLanguage';
import './reception-workspace.css';
import './reception-toolbar.css';
import './reception-inbox.css';
import './reception-questions.css';
import {supportedTemplate} from '../../utils/receptionTemplateComposer';
import {issueCopy,type IssueFocus,type ReplyWindow} from '../../utils/receptionIssueDisplay';
const base='/api/crm/reception';
function MessageBody({text}:{text:string}){return <>{text.split(/(https?:\/\/[^\s]+)/g).map((part,i)=>{const link=/^https?:\/\//.test(part)?receptionMessageLink(part):undefined;return link?<a key={i} href={link.href} target="_blank" rel="noopener noreferrer">{link.label} <ArrowUpRight size={13}/></a>:part;})}</>;}
function CustomerAvatar({person,channel}:{person:any;channel:string}){
 const name=person.name?.trim()??'';
 const guest=!name||person.channel==='web'&&!person.leadId&&name.startsWith('官网访客')||name==='Anonymous visitor'||!/^\p{L}/u.test(name);
 const initial=Array.from<string>(name)[0]?.toLocaleUpperCase();
 return <span className="reception-avatar" data-color={(name.codePointAt(0)??0)%4}>
  {guest?<UserRound size={18} aria-hidden/>:<span aria-hidden>{initial}</span>}
  <span className="reception-avatar-channel" role="img" title={channel} aria-label={channel} data-channel={person.channel}>{person.channel==='web'?<Globe size={14}/>:<SocialProfileIcon platform="whatsapp"/>}</span>
 </span>;
}
export function CrmReception({lang,isLight,actorId,onDraftChange=()=>{}}:{lang:CrmLanguage;isLight:boolean;actorId:string;onDraftChange?:(v:boolean)=>void}){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const navigation=useLocation(),navigate=useNavigate();
 const templatePicker=useRef<TemplatePicker>(null);
 const [permissionFocus,setPermissionFocus]=useState<{thread:string}>();
 const [contactEvidence,setContactEvidence]=useState(false);
 const [recordFocus,setRecordFocus]=useState(()=>monitorRecordFocus(navigation.search));
 const [recordEvidence,setRecordEvidence]=useState<{messages?:any[];event?:any;error?:boolean}>();
 const focusedNode=useRef<HTMLElement>(null);
 const monitorBack=()=>navigation.state?.fromMonitor?navigate(-1):navigate('/monitor?lang='+lang);
 const standalone=isInboxPath(location.pathname)||new URLSearchParams(location.search).get('reception')==='standalone';
 const mobile=useReceptionViewport(standalone),modePopup=useReceptionPopover('end');
 const [restore,setRestore]=useState<{key:string;revision:number}>();
 const [newer,setNewer]=useState(false);
 const [search,setSearch]=useState(''),[sort,setSort]=useState<string>(()=>{try{return localStorage.getItem('reception-sort:'+actorId)==='recent'?'recent':'priority';}catch{return 'priority';}}),[selected,setSelected]=useState(()=>new URLSearchParams(location.search).get('thread')??''),[pane,setPane]=useState<'list'|'chat'|'context'>(()=>standalone&&selected?'chat':'list');
 const [drafts,setDrafts]=useReceptionDrafts(actorId,selected,onDraftChange);
 const [note,setNote]=useState(false),[emoji,setEmoji]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[uncertain,setUncertain]=useState<any>(),[dialog,setDialog]=useState<'help'|null>(null),[returnAuto,setReturnAuto]=useState(false),[draftReplacement,setDraftReplacement]=useState<{key:string;text:string}|null>(null);
 const [audit,setAudit]=useState<{key:string;records:any}>();

 const sending=useRef(false);
 const [billingOpen,setBillingOpen]=useState(false);
 const [presenceVersion,setPresenceVersion]=useState(0);
 const presence=useReceptionPresence(actorId,presenceVersion);
 const [issueFocus,setIssueFocus]=useState<IssueFocus>();
 const composerForm=useRef<HTMLFormElement>(null);
 const [issueTargets,setIssueTargets]=useState<Record<string,string[]>>(()=>{try{return JSON.parse(sessionStorage.getItem('reception-issue-targets:'+actorId)??'{}');}catch{return {};}});
 useEffect(()=>{try{sessionStorage.setItem('reception-issue-targets:'+actorId,JSON.stringify(issueTargets));}catch{}},[issueTargets,actorId]);
 const [follow,setFollow]=useState(()=>{try{return sessionStorage.getItem('reception-follow:'+actorId)==='true';}catch{return false;}});
 const followSeen=useRef(new Map<string,string>()),followReady=useRef(false),followRef=useRef(follow),followImmediate=useRef(false),followWatermark=useRef(0);
 const [filters,setFilters]=useState(()=>initialReceptionFilters(location.search));
 const {filter,channel,needLevel,needFormat,needPeriod,budgetUnit,needFrom,needTo}=filters;
 const legend=useRef<ReceptionLegendHandle>(null);
 const listScroll=useRef<HTMLDivElement>(null);
 const [page,setPage]=useState(1),[searchQuery,setSearchQuery]=useState(''),[historyLoading,setHistoryLoading]=useState(false);
 const prepend=useRef<{key:string;height:number;top:number}|null>(null);
 const selectedRef=useRef(selected),draftsRef=useRef(drafts),noteRef=useRef(note),messages=useRef<HTMLDivElement>(null),stick=useRef(true),lastTail=useRef<string|undefined>(undefined),compose=useRef<HTMLTextAreaElement>(null);
 selectedRef.current=selected;draftsRef.current=drafts;noteRef.current=note;
 const query=new URLSearchParams({page:String(page),search:searchQuery,filter,sort,channel,level:needLevel,format:needFormat,period:needPeriod,budgetUnit,from:needFrom,to:needTo}).toString();
 const {list,setList,listError,loading,listUpdating,detail,detailRef,setDetail,detailLoading,read,load,live,forget,retry,stale,failed,lastSuccess}=useReceptionSync(actorId,query,selected,selectedRef,()=>setPresenceVersion(v=>v+1));
 const denied=useCallback(()=>forget(true),[forget]);
 const frozen=stale||!!listError;
 const [handover,setHandover]=useState<{key:string;owner:string;revision:number}>();
 useEffect(()=>setHandover(undefined),[selected,actorId]);
 const now=useReceptionDeadline(detail);
 const represented=list?.items?.find((group:any)=>group.threads.some((thread:any)=>thread.channel+'/'+thread.id===selected));
 const indexed=represented?.threads.find((thread:any)=>thread.channel+'/'+thread.id===selected);
 const alreadyRead=indexed?.unread===false&&indexed.inboundId&&indexed.inboundId===detail?.messages?.findLast((m:any)=>m.direction==='in'&&m.kind!=='reaction')?.id;
 useVisibleReceipt(messages,selected,detail,!alreadyRead&&!frozen&&!recordFocus&&!detailLoading&&(!mobile||pane==='chat'),pane,(id)=>{
   setList((current:any)=>!current?current:{...current,items:current.items.map((group:any)=>({...group,threads:group.threads.map((thread:any)=>
     thread.channel+'/'+thread.id===selected&&(!thread.inboundId||thread.inboundId===id)?{...thread,unread:false}:thread)}))});
 },()=>forget(true));
 const inquiryDraft=useRef<Record<string,ContactTopic>>({});
 const draftKey=selected+(note?':note':'');const d=drafts[draftKey]??'',c=detail?.thread,h:ReceptionHelp|undefined=c?.help,activeHelp=!!h&&h.state!=='resolved',work=receptionWork({...c,canReply:detail?.canReply},actorId,now);
 const mine=c?.ownerId===actorId,canReturn=!!c&&(!activeHelp||(h?.response?receptionReplyDelivered(h.response.state):!!h?.firstReplyAt));
 const replyTo=useMemo(()=>receptionVisibleReplyIds(detail?.messages??[]),[detail?.messages]);
 const authorized=c?.contactServiceReturn?.messageIds??[];
 const candidates=c?.channel==='web'?authorizedReceptionIssues(h,authorized):[];
 const explicit=issueTargets[selected]??[];
 const [replyTarget,setReplyTarget]=useState<{thread:string;id:string}>();
 const pendingRequests=c?.channel==='web'&&selected==='web/'+c.id?(detail.consultation?.requests??[]).filter((item:any)=>
   item.state==='requested'&&item.delivery_channel==='current'&&['answer','class_watch'].includes(item.kind)):[];
 const followupId=replyTarget?.thread===selected?replyTarget.id:undefined;
 const [learnerPreview,setLearnerPreview]=useState<LearnerPreview & {thread:string}>();
 useEffect(()=>{setReplyTarget(undefined);setLearnerPreview(undefined);},[selected,actorId]);
 const automatic=!explicit.length&&candidates.length===1;
 const focusedIssues=automatic?[candidates[0].id]:explicit;
 const needsChoice=!explicit.length&&candidates.length>1;
 const replySources=receptionIssueReplySources(h,focusedIssues,replyTo,authorized);
 const contactRestriction=c?.channel==='web'?contactReplyRestriction(c.profile,replySources,c.contactServiceReturn,'web',detail.messages):undefined;
 const contactRestrictionText=contactRestriction==='answered'
  ?t('客户已要求停止主动联系，重新咨询的问题已答复。不能追加消息；仍可保存内部备注。','The customer stopped proactive contact and their new enquiry has been answered. You can still save an internal note.','Pelanggan meminta agar tidak dihubungi secara proaktif dan pertanyaan barunya telah dijawab. Anda masih bisa menyimpan catatan internal.')
  :contactRestriction||work.state==='stopped'
   ?t('客户已要求停止主动联系，当前没有可回复的新问题。仍可保存内部备注。','The customer stopped proactive contact and there is no new enquiry to reply to. You can still save an internal note.','Pelanggan meminta agar tidak dihubungi secara proaktif dan tidak ada pertanyaan baru untuk dibalas. Anda masih bisa menyimpan catatan internal.')
   :undefined;
 const canSend=!frozen&&!!detail?.canReply&&(note||mine&&c.mode!=='auto'&&!needsChoice&&!contactRestrictionText&&(c.channel!=='whatsapp'||customerWindow(c.lastInboundAt)&&!c.contactReviewPending));
 const windowState:ReplyWindow=c?.channel!=='whatsapp'||customerWindow(c.lastInboundAt,now)?'open':detail.templates?.some(supportedTemplate)?'template':'unavailable';
 const [templateThread,setTemplateThread]=useState<string>();
 const showTemplate=!note&&c?.channel==='whatsapp'&&(windowState!=='open'||templateThread===selected);
 const replyPanelId=useId();
 const switchable=!detail?.replyOnly&&!note&&mine&&c?.channel==='whatsapp'&&windowState==='open'&&!learnerPreview;
 useEffect(()=>{setTemplateThread(undefined);setEmoji(false);},[selected,actorId,mine]);
 const openIssues=receptionOpenIssues(h);
 const canTarget=!!detail?.canReply&&!recordFocus&&!['stopped','closed','unknown'].includes(work.state)&&(mine||work.canClaim);
 // Only the explicitly labelled single-question shortcut can target a question on takeover.
 const takeoverIssue=canTarget&&openIssues.length===1&&windowState==='open'?openIssues[0]:undefined;
 const pause=c?.automation?.paused;
 const technicalPause=c?.channel==='whatsapp'&&c.mode==='auto'&&!c.ownerId&&
   ['delivery_unknown','delivery_failure','ai_failure'].includes(pause?.kind);
 const blockedRecovery=!!c?.contactReviewPending||openIssues.some(i=>i.blocking||
   ['human_requested','business_action','customer_message'].includes(i.category)||
   i.category==='delivery_failure'&&pause?.messageId&&i.evidenceId!==pause.messageId);
 const mayRecover=technicalPause&&!!detail.canReply&&!detail.replyOnly&&c.service?.canResume&&!blockedRecovery;
 useEffect(()=>{if(restore&&(restore.key!==selected||restore.revision!==c?.revision||!mayRecover||frozen))setRestore(undefined);},[restore,selected,c?.revision,mayRecover,frozen]);
 function requestRestore(){if(mayRecover&&!busy&&!frozen&&!uncertain){stopFollowing();setRestore({key:selected,revision:c.revision});}}
 const replyMode=receptionModeControl({...c,canReply:detail?.canReply&&!detail?.replyOnly},actorId);
 function changeReplyMode(manual:boolean){if(frozen||busy||uncertain)return;const action=receptionModeAction({...c,canReply:detail?.canReply},actorId,manual,!!activeHelp,canReturn);if(action==='resume'&&technicalPause)requestRestore();else if(action==='confirm'){stopFollowing();setReturnAuto(true);}else if(action)void mutate('actions',{action,mode:manual?'manual':'auto'});modePopup.panel.current?.hidePopover();}
 const shortTime=(value:unknown)=>formatConversationTime(value,now);
 const channelName=(v:string)=>v==='web'?t('官网 Chat','Website Chat','Chat situs'):'WhatsApp';
 const sourceName=(value:any)=>{if(value?.kind==='direct')return t('直接进入','Direct entry','Masuk langsung');if(value?.source_type==='ad')return t('Meta广告（来源声明）','Meta ad (reported)','Iklan Meta (dilaporkan)');const name=value?.parameters?.utm_source??value?.utm_source??value?.platform;return typeof name==='string'?name:t('已保留来源证据','Source evidence retained','Bukti sumber tersimpan');};
 const reactions=useMemo(()=>receptionReactionSummary(detail?.messages??[]),[detail?.messages]);

 const stateName=(v:string)=>({waiting:t('待接手','Needs help','Perlu bantuan'),claimed:t('处理中','Handling','Ditangani'),replied:t('已人工回复','Staff replied','Staf membalas'),resolved:t('已解决','Resolved','Selesai'),simulated:t('仅模拟','Simulated','Simulasi'),unknown:t('发送未确认','Send unconfirmed','Pengiriman belum pasti'),failed:t('发送失败','Failed','Gagal'),pending:t('待发送','Queued','Antrean'),sent:t('已发出 · 等待送达回执','Sent · Awaiting delivery receipt','Dikirim · Menunggu tanda sampai'),accepted:t('平台已接收 · 等待送达回执','Accepted · Awaiting delivery receipt','Diterima · Menunggu tanda sampai'),delivered:t('已送达','Delivered','Sampai'),read:t('已读','Read','Dibaca'),completed:t('已保存','Saved','Tersimpan'),saved:t('已保存','Saved','Tersimpan'),received:t('已接收','Received','Diterima'),cancelled:t('已取消','Cancelled','Dibatalkan')} as Record<string,string>)[v]??v;
 const notice=(message:string)=>marketingRestriction(message,lang)??({reception_link_unavailable:t('链接或订单状态已变化，请重新选择快捷链接。','Link or order changed. Select the link again.','Tautan atau pesanan berubah. Pilih kembali tautan.'),contact_review_required:t('请先核对客户是否要求停止联系，草稿已保留。','Review the customer contact instruction first; your draft is kept.','Periksa permintaan kontak pelanggan dahulu; draf tersimpan.'),customer_request_required:t('暂无对应客户请求或订阅。','No matching customer request or subscription.','Belum ada permintaan atau langganan yang sesuai.'),contact_stopped:t('客户已要求停止此类联系。','The customer stopped this type of contact.','Pelanggan menghentikan jenis kontak ini.'),customer_request_unavailable:t('此请求已处理或正在发送，请核对原结果。','This request is handled or sending. Check its original result.','Permintaan telah ditangani atau sedang dikirim. Periksa hasil aslinya.'),reception_already_taken:t('已有同事接手，请查看最新状态。','A colleague has taken this request. Refresh its status.','Permintaan sudah ditangani rekan. Periksa status terbaru.'),reception_changed:t('状态已改变，草稿已保留，请核对后继续。','Status changed. Your draft is kept; review before continuing.','Status berubah. Draf tersimpan; periksa sebelum melanjutkan.'),reception_claim_required:t('请先接手当前会话。','Take over this conversation first.','Ambil percakapan ini terlebih dahulu.'),reception_contact_stopped:t('客户已停止联系，此处不能解除限制。','Contact is stopped; this control cannot remove the restriction.','Kontak dihentikan; kontrol ini tidak dapat menghapus pembatasan.'),reception_finish_required:t('请使用结束接待并恢复自动。','Use End service and resume automatic replies.','Gunakan Akhiri layanan dan lanjutkan otomatis.'),reception_resolve_first:t('请先记录当前求助的处理结果。','Record the current help outcome first.','Catat hasil bantuan saat ini terlebih dahulu.'),reception_reply_too_long:t('草稿已达长度限制，请缩短后再添加表情。','The draft is at its length limit. Shorten it before adding emoji.','Draf telah mencapai batas panjang. Persingkat sebelum menambahkan emoji.'),reception_reply_pending:t('尚未确认回复送达；恢复自动时须保留未完成求助。','Reply delivery is not confirmed; keep unfinished help when resuming automatic replies.','Balasan belum dipastikan sampai; simpan bantuan yang belum selesai saat melanjutkan otomatis.'),reception_reply_required:t('尚无送达的人工回复，不能记为成功解决。','No staff reply has been delivered; this cannot be marked resolved.','Belum ada balasan staf yang sampai; belum dapat ditandai selesai.'),reception_conclusion_required:t('请填写处理结论。','Enter a handling conclusion.','Isi kesimpulan penanganan.'),reception_verification_required:t('请填写已核实的具体信息。','Enter the specific verified information.','Isi informasi spesifik yang sudah diverifikasi.'),reception_issue_unavailable:t('该问题状态已改变，请刷新核对。','This question has changed. Refresh and review.','Status pertanyaan berubah. Segarkan dan periksa.'),reception_evidence_not_loaded:t('原消息不在当前加载范围内。','The original message is outside the loaded range.','Pesan asli di luar rentang yang dimuat.'),reception_forbidden:t('你无权执行此操作。','You cannot perform this action.','Anda tidak berhak melakukan tindakan ini.'),reception_unavailable:t('暂时无法读取接待服务。','Reception is temporarily unavailable.','Layanan percakapan sementara tidak tersedia.'),whatsapp_template_required:whatsappNotice('whatsapp_template_required',lang)} as Record<string,string>)[message]??t('操作未完成，请刷新核对；输入已保留。','Could not complete the action. Refresh and check; your input is kept.','Tindakan belum selesai. Segarkan dan periksa; masukan tersimpan.');
 const historyRequest=useRef<AbortController|null>(null);
 useEffect(()=>{const timer=setTimeout(()=>{setSearchQuery(search);setPage(1);},250);return()=>clearTimeout(timer);},[search]);
 useLayoutEffect(()=>{
   stick.current=true;lastTail.current=undefined;setNewer(false);setIssueFocus(undefined);prepend.current=null;setHistoryLoading(false);setDialog(null);setAudit(undefined);setReturnAuto(false);setDraftReplacement(null);
   return()=>historyRequest.current?.abort();
 },[selected]);
 useEffect(()=>{if(!detail&&failed){setRecordEvidence(undefined);setDialog(null);setAudit(undefined);setBillingOpen(false);setEmoji(false);setReturnAuto(false);setDraftReplacement(null);}},[detail,failed]);
 useLayoutEffect(()=>{const n=messages.current,p=prepend.current;if(n&&p&&p.key===selectedRef.current){n.scrollTop=p.top+n.scrollHeight-p.height;prepend.current=null;}},[detail?.messages]);
 const tail=detail?.messages?.at(-1)?.id;
 const jumpToLatest=useCallback(()=>{stick.current=true;setNewer(false);const node=messages.current;if(node)node.scrollTop=node.scrollHeight},[]);
 useLayoutEffect(()=>{
   if(!tail||recordFocus)return;
   if(stick.current)jumpToLatest();
   else if(lastTail.current&&lastTail.current!==tail)setNewer(true);
   lastTail.current=tail;
 },[tail,recordFocus,jumpToLatest,pane]);
 useLayoutEffect(()=>{
   const field=compose.current;
   if(!field)return;
   field.style.height='auto';
   field.style.height=Math.min(field.scrollHeight,124)+'px';
   if(stick.current&&!recordFocus)jumpToLatest();
 },[d,selected,note,pane,!!detail,recordFocus,jumpToLatest]);
 useLayoutEffect(()=>{
   const node=messages.current;if(!node||recordFocus)return;
   const observer=new ResizeObserver(()=>{if(stick.current)jumpToLatest()});
   observer.observe(node);return()=>observer.disconnect();
 },[selected,!!detail,recordFocus,jumpToLatest]);
 const stopFollowing=useCallback(()=>{followRef.current=false;followImmediate.current=false;setFollow(false);},[]);
 function clearRecordFocus(){
 setContactEvidence(false);setRecordFocus(undefined);setRecordEvidence(undefined);
 const url=new URL(window.location.href);url.searchParams.delete('focusMessage');url.searchParams.delete('focusEvent');
 history.replaceState(history.state,'',url);
 stick.current=true;
 if(messages.current)messages.current.scrollTop=messages.current.scrollHeight;
 }
 useEffect(()=>{
 if(!recordFocus||!selected||failed&&!detail)return;
 stopFollowing();
 const controller=new AbortController(), id=encodeURIComponent(recordFocus.id);
 const url=recordFocus.kind==='event'?monitorApi+'/conversion/'+selected+'/'+id:base+'/'+selected+'/history?around='+id;
 fetch(url,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(25000)]),cache:'no-store'}).then(async response=>{
  if(!response.ok)throw Error(String(response.status));
  const result=await response.json();
  if(!controller.signal.aborted)setRecordEvidence(result);
 }).catch(()=>{if(!controller.signal.aborted)setRecordEvidence({error:true});});
 return()=>controller.abort();
 },[recordFocus,selected,stopFollowing,failed&&!detail]);
 useLayoutEffect(()=>{
 const node=focusedNode.current;
 if(!recordFocus||!node)return;
 stick.current=false;
 node.scrollIntoView({block:'center',behavior:'instant'});
 node.focus({preventScroll:true});
 },[recordFocus,recordEvidence,detailLoading]);
 const choose=(key:string,origin:'manual'|'follow'='manual')=>{if(recordFocus)clearRecordFocus();if(key!==selectedRef.current){setError('');if(origin==='manual')stopFollowing();}selectedRef.current=key;setSelected(key);setPane('chat');setEmoji(false);setNote(false);const url=new URL(location.href);url.searchParams.set('thread',key);history.replaceState(history.state,'',url);};
 const shownMessages=recordFocus?.kind==='message'?(recordEvidence?.messages??[]):detail?.messages??[];
 const recordError=t('找不到这条记录，或你已无权查看。','This record is unavailable or outside your access.','Catatan ini tidak tersedia atau di luar akses Anda.');
 const backToMonitor=t('返回咨询监控','Back to consultation monitor','Kembali ke pemantauan konsultasi');
 const [confirmation,setConfirmation]=useState<{key:string;revision:number;charge:NonNullable<ReturnType<typeof sendCharge>>;text:string;resolve:(ok:boolean)=>void}>();
 useEffect(()=>{if(!confirmation)return;return ()=>confirmation.resolve(false);},[confirmation]);
 useEffect(()=>{if(confirmation&&(selected!==confirmation.key||c?.revision!==confirmation.revision||frozen))setConfirmation(undefined);},[selected,c?.revision,frozen,confirmation]);
 const followPaused=!!restore||!!confirmation||frozen||busy||!!uncertain||!!dialog||!!draftReplacement||!!recordFocus;
 const latestAutoReply=useMemo(()=>receptionFollowTarget(list?.followTarget?[list.followTarget]:[]),[list]);
 const followDescription=followPaused
  ?t('处理完当前操作后，继续自动打开有新 AI 回复的会话。','Automatically opens conversations with new AI replies after the current action.','Percakapan dengan balasan AI baru akan terbuka otomatis setelah tindakan saat ini selesai.')
  :t('开启后自动打开刚有 AI 回复的会话。手动切换会话或编辑回复时退出。','Opens conversations with new AI replies automatically. Selecting a conversation or editing a reply turns it off.','Otomatis membuka percakapan dengan balasan AI baru. Fitur berhenti saat Anda memilih percakapan atau mengedit balasan.');
 function toggleFollow(){
  if(followRef.current){stopFollowing();return;}
  followRef.current=true;setFollow(true);followImmediate.current=true;
  setSearch('');setSearchQuery('');setFilters(emptyFilters);setPage(1);setEmoji(false);
  if(!followPaused&&list){followImmediate.current=false;if(latestAutoReply)choose(latestAutoReply.channel+'/'+latestAutoReply.id,'follow');}
 }
 useEffect(()=>{try{sessionStorage.setItem('reception-follow:'+actorId,String(follow));}catch{}},[follow,actorId]);
 useEffect(()=>{
  if(!list)return;
  const target=receptionFollowTarget(list.followTarget?[list.followTarget]:[],followImmediate.current?undefined:followSeen.current,followImmediate.current?undefined:followWatermark.current);
  followWatermark.current=Math.max(followWatermark.current,Date.parse(list.followTarget?.lastAutoReplyAt??'')||0);
  followSeen.current=new Map(list.followTarget?[[list.followTarget.channel+'/'+list.followTarget.id,list.followTarget.lastAutoReplyId]]:[]);
  if(!followReady.current){followReady.current=true;if(!followImmediate.current)return;}
  if(!followRef.current||followPaused||document.hidden||document.activeElement?.matches('input,textarea,[contenteditable=true]')||document.querySelector('[role=listbox]'))return;
  followImmediate.current=false;
  if(!target)return;
  const key=target.channel+'/'+target.id;if(key!==selectedRef.current)choose(key,'follow');
 },[list,follow,followPaused]);
 const rows=list?.items??[];
 function displayName(person:any){
  if(person.name&&person.name!=='Anonymous visitor'&&!(person.channel==='web'&&!person.leadId&&person.name.startsWith('官网访客')))return person.name;
  return t('访客','Visitor','Pengunjung')+' #'+String(person.leadId||person.id).slice(-6).toUpperCase();
 }
 const anchor=useRef<{key:string;offset:number}|null>(null);
 function rememberPosition(){
  const node=listScroll.current;
  const top=node?.getBoundingClientRect().top??0;
  const first=node&&node.scrollTop>1?Array.from(node.children).find(child=>child.getBoundingClientRect().bottom>top):null;
  const key=first?.getAttribute('data-customer');
  anchor.current=first&&key?{key,offset:first.getBoundingClientRect().top-top}:null;
 }
 const listReadFailed=!list&&!!listError,emptyNarrowed=!!(search||channel||needLevel||needFormat||needPeriod||budgetUnit||needFrom||needTo)||!['all','pending','mine','assistance'].includes(filter);
 const emptyTitle=listReadFailed?t('会话暂时无法读取','Conversations could not be loaded','Percakapan belum dapat dimuat'):emptyNarrowed?t('没有找到匹配会话','No matching conversations','Tidak ada percakapan yang cocok'):filter==='pending'?t('暂无待接手或待回复的会话','No conversations need attention','Tidak ada percakapan yang perlu ditangani'):filter==='mine'?t('暂无我处理的会话','No conversations in my care','Belum ada percakapan yang saya tangani'):filter==='assistance'?t('AI目前无需人工支持','AI needs no staff support right now','AI belum memerlukan bantuan staf'):t('暂时还没有会话','No conversations yet','Belum ada percakapan');
 const emptyDescription=listReadFailed?t('请重新读取，当前对话和草稿会保留。','Try loading again. Your conversation and drafts are kept.','Muat ulang. Percakapan dan draf Anda tetap tersimpan.'):emptyNarrowed?t('试试其他关键词，或清除当前筛选。','Try another search or clear the current filters.','Coba kata lain atau hapus filter saat ini.'):filter==='pending'?t('AI仍在回复、需要人工支持的会话另列。','Conversations where AI needs staff support have a separate queue.','Percakapan yang tetap dijawab AI dan perlu bantuan staf ada di antrean lain.'):filter==='mine'||filter==='mine_waiting'?t('接手的会话会在这里集中显示。','Conversations you take over appear here.','Percakapan yang Anda tangani akan tampil di sini.'):filter==='assistance'?t('需要核实的问题会集中在这里。','Questions needing staff verification appear here.','Pertanyaan yang perlu diperiksa staf tampil di sini.'):t('收到新咨询后，会话会显示在这里。','New enquiries will appear here.','Konsultasi baru akan tampil di sini.');
 function changeFilters(next:typeof filters){stopFollowing();setFilters(next);setPage(1);}
 useLayoutEffect(()=>{anchor.current=null;if(listScroll.current)listScroll.current.scrollTop=0;},[filters,searchQuery,sort,page]);
 useLayoutEffect(()=>{
  const saved=anchor.current,node=listScroll.current;
  if(!saved||!node)return;
  const first=Array.from(node.children).find(child=>child.getAttribute('data-customer')===saved.key);
  if(first)node.scrollTop+=first.getBoundingClientRect().top-node.getBoundingClientRect().top-saved.offset;
  rememberPosition();
 },[list]);
 function viewWaiting(){stopFollowing();setSearch('');setSearchQuery('');setFilters({...emptyFilters,filter:'pending'});setPage(1);setPane('list');}
 async function older(){
  if(historyLoading||!detail?.nextBefore||!selected)return;const key=selected,cursor=detail.nextBefore;setHistoryLoading(true);const controller=new AbortController();historyRequest.current=controller;
  try{const data=await request(base+'/'+key+'/history?before='+encodeURIComponent(cursor),undefined,controller.signal);if(controller.signal.aborted||selectedRef.current!==key)return;const node=messages.current;if(node){prepend.current={key,height:node.scrollHeight,top:node.scrollTop};stick.current=false;}setDetail((old:any)=>old?.thread?.channel+'/'+old?.thread?.id===key&&old.nextBefore===cursor?{...old,historyExpanded:true,messages:[...new Map([...data.messages,...old.messages].map((m:any)=>[m.direction+':'+m.id,m])).values()],hasOlder:data.hasOlder,nextBefore:data.nextBefore}:old);
  }catch(e){if(!controller.signal.aborted&&selectedRef.current===key){if([401,403,404].includes((e as any).status))forget(true);else setError((e as Error).message);}}finally{if(!controller.signal.aborted&&selectedRef.current===key)setHistoryLoading(false);}
 }
 function inspectIssue(id:string){
  stopFollowing();setIssueFocus({thread:selected,id});setPane('context');
 }
 function focusTemplate(){
  const key=selected;
  setPane('chat');stopFollowing();setNote(false);
  requestAnimationFrame(()=>{
   if(selectedRef.current!==key)return;
   const form=composerForm.current;
   const target=form?.querySelector<HTMLElement>('.reception-template-editor [role="combobox"]:not(:disabled),.reception-template-missing');
   if(!target)return;
   if(target.classList.contains('reception-template-missing'))target.tabIndex=-1;
   target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});
  });
 }
 function locatePermission(id:string){
  stopFollowing();setPane('chat');setContactEvidence(true);
  setRecordEvidence(undefined);setRecordFocus({kind:'message',id});
 }
 function locate(id:string){stopFollowing();setPane('chat');const node=messages.current?.querySelector<HTMLElement>('[data-message-id="'+CSS.escape(id)+'"]');if(node){stick.current=false;requestAnimationFrame(()=>{if(node.isConnected&&selectedRef.current===selected){node.scrollIntoView({block:'center',behavior:'smooth'});node.focus({preventScroll:true});}});}else setError('reception_evidence_not_loaded');}
 function updateDraft(value:string){stopFollowing();setDrafts(old=>({...old,[draftKey]:value}));}
 function insertEmoji(value:string){const input=compose.current,result=emojiInsert(draftsRef.current[draftKey]??'',value,input?.selectionStart??d.length,input?.selectionEnd??d.length);if(!result){setError('reception_reply_too_long');return;}updateDraft(result.value);setEmoji(false);requestAnimationFrame(()=>{compose.current?.focus();compose.current?.setSelectionRange(result.caret,result.caret);});}
 async function mutate(kind:'actions'|'messages',extra:any,target=c){
  if(!target||frozen||busy||uncertain||sending.current)return;
  stopFollowing();
  const key=target.channel+'/'+target.id;
  const replying=kind==='messages'&&extra.kind!=='note';
  if(replying&&target.channel==='whatsapp'){
   const template=extra.template;
   const category=template?detail.templates?.find((item:any)=>item.name===template.name&&item.language===template.language)?.category?.toLowerCase():'service';
   const charge=sendCharge(detail.billing,category??'unknown');
   if(charge){
    if(confirmation)return;
    const accepted=await new Promise<boolean>(resolve=>setConfirmation({key,revision:target.revision,charge,text:extra.text,resolve}));
    if(!accepted||key!==selectedRef.current||sending.current||target.revision!==detailRef.current?.thread?.revision)return;
    extra={...extra,chargeConfirmed:!!charge};
   }
  }
  const body={requestId:crypto.randomUUID(),revision:target.revision,...(replying?{
   ...(!extra.template&&target.channel==='whatsapp'&&inquiryDraft.current[key]?{permissionPrompt:selectedInquiry(inquiryDraft.current[key],extra.text)}:{}),
   inReplyTo:receptionIssueReplySources(target.help,issueTargets[key]??[],receptionVisibleReplyIds(detailRef.current?.messages??[]),target.contactServiceReturn?.messageIds??[]),
   issueIds:issueTargets[key]??[],
   ...(key===selected&&followupId?{consultationFollowupId:followupId}:{}),
  }:{}),...(kind==='actions'&&['finish','resume','mode','resolve'].includes(extra.action)?{continuePending:true}:{}),...extra};
  sending.current=true;setBusy(true);setError('');
  try{
   await request(base+'/'+key+'/'+kind,body);
   if(replying){
    delete inquiryDraft.current[key];
    setIssueTargets(old=>({...old,[key]:[]}));
    setReplyTarget(previous=>previous?.thread===key?undefined:previous);
   }
   if(kind==='messages'&&!extra.learnerPath&&!extra.template){
    const writtenKey=key+(extra.kind==='note'?':note':'');
    setDrafts(old=>old[writtenKey]===extra.text?{...old,[writtenKey]:''}:old);
   }
   if(extra.action==='verify'){const issueKey=key+':issue:'+extra.issueId;setDrafts(old=>old[issueKey]===extra.text?{...old,[issueKey]:''}:old);}
   if(extra.action==='finish')setDialog(null);
   await Promise.all([load(),read(key)]);return true;
  }catch(error){
   if(extra.learnerPath)setLearnerPreview(undefined);
   if(!(error as any).status||(error as any).status>=500)setUncertain({key,requestId:body.requestId,kind,issueIds:body.issueIds??[],draftKey:extra.template?key+':template':extra.action==='contact_stop'?key+':contact':key+(extra.kind==='note'?':note':''),submitted:extra.template?draftsRef.current[key+':template']:extra.action==='contact_stop'?draftsRef.current[key+':contact']:extra.text});
   if((error as Error).message==='consultation_followup_unavailable')setReplyTarget(undefined);
   if([401,403].includes((error as any).status))forget(true);
   setError((error as Error).message);if((error as any).status===409)void read(key);return false;
  }finally{sending.current=false;setBusy(false);}
 }
 async function replyToIssue(issueId:string){
  if(!c||frozen||busy||uncertain||!detail.canReply||c.ownerId&& !mine)return;
  const key=c.channel+'/'+c.id;stopFollowing();
  if(!mine&&!await mutate('actions',{action:'claim',mode:'manual'},c))return;
  if(selectedRef.current!==key)return;
  setIssueTargets(old=>({...old,[key]:[...new Set([...(old[key]??[]),issueId])]}));setNote(false);setPane('chat');
  if(windowState!=='open'||showTemplate)focusTemplate();
  else requestAnimationFrame(()=>{if(selectedRef.current===key)compose.current?.focus();});
 }
 async function reconcile(){if(!uncertain||busy)return;setBusy(true);try{await request(base+'/'+uncertain.key+'/results/'+uncertain.requestId);if(uncertain.submitted!==undefined)setDrafts(old=>old[uncertain.draftKey??uncertain.key]===uncertain.submitted?{...old,[uncertain.draftKey??uncertain.key]:''}:old);if(uncertain.kind==='messages'){setDrafts(old=>old[uncertain.draftKey??uncertain.key]===uncertain.submitted?{...old,[uncertain.draftKey??uncertain.key]:''}:old);setIssueTargets(old=>JSON.stringify(old[uncertain.key]??[])===JSON.stringify(uncertain.issueIds??[])?{...old,[uncertain.key]:[]}:old);}setUncertain(undefined);setError('');await Promise.all([load(),read(selected)]);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function suggest(){if(!c||frozen||busy||note||!mine)return;stopFollowing();setBusy(true);setError('');try{const key=selected,result=await request(base+'/'+key+'/draft',{});await read(key);if(selectedRef.current!==key||noteRef.current)return;if((draftsRef.current[key]??'').trim()){setDraftReplacement({key,text:result.draft});}else{setDrafts(old=>({...old,[key]:result.draft}));requestAnimationFrame(()=>compose.current?.focus());}}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const guide=<ReceptionLegend ref={legend} lang={lang}/>;
 const modeSwitch=<><span className="reception-mode-label">{t('回复模式','Reply mode','Mode balasan')}</span><AdminBinarySwitch label={t('回复模式','Reply mode','Mode balasan')} offLabel="AI" onLabel={t('人工','Human','Staf')} checked={replyMode.value} busy={busy} disabled={frozen||!!uncertain||replyMode.disabled} onChange={changeReplyMode}/></>;
 const listTools=<ReceptionListTools lang={lang} isLight={isLight} mobile={mobile} total={loading||!list?undefined:list.total}
      search={search} onSearch={value=>{stopFollowing();setSearch(value);}}
      sort={sort} onSort={value=>{stopFollowing();setSort(value);try{localStorage.setItem('reception-sort:'+actorId,value);}catch{}setPage(1);}}
      filters={filters} onChange={changeFilters}/>;
 const transcript=useMemo(()=>!detail?null:(
  <div ref={messages} className="reception-messages" role="log" aria-label={t('对话消息','Conversation messages','Pesan percakapan')} onScroll={()=>{const n=messages.current;if(n){stick.current=n.scrollHeight-n.scrollTop-n.clientHeight<60;if(stick.current)setNewer(false);else if(!recordFocus&&!detail.historyExpanded)setDetail((old:any)=>old&&old.thread.id===c.id?{...old,historyExpanded:true}:old);}}}>{!recordFocus&&detail.hasOlder&&<AdminPageAction className="reception-history-load" icon={History} loading={historyLoading} label={historyLoading?t('正在加载…','Loading…','Memuat…'):t('加载更早消息','Load earlier messages','Muat pesan sebelumnya')} onClick={()=>void older()}/>}{shownMessages.filter((m:any)=>m.kind!=='reaction').map((m:any)=>{const messageIssues=receptionMessageIssues(h,m),focused=recordFocus?.kind==='message'&&recordFocus.id===m.id;return <article key={m.id} ref={focused?focusedNode:undefined} data-monitor-focus={focused||undefined} data-message-id={m.id} data-needs-attention={messageIssues.length>0||undefined} data-tone={messageIssues.length?receptionAttentionTone(work.state,messageIssues):undefined} tabIndex={-1} className="reception-message" data-direction={m.direction} aria-label={m.direction==='note'?t('内部备注，仅团队可见','Internal note, team only','Catatan internal, hanya tim'):undefined}>
     {focused&&<span className="reception-record-marker"><AlertCircle size={14}/>{contactEvidence?t('联系许可 · 客户原话','Permission · Original message','Izin · Pesan asli'):m.direction==='in'?t('监控定位 · 原始来信','From monitor · Original message','Dari pemantauan · Pesan asli'):t('监控定位 · 目标回复','From monitor · Target reply','Dari pemantauan · Balasan tujuan')}</span>}
     {m.direction==='note'&&<header className="reception-note-header"><span className="admin-status" data-tone="warning"><LockKeyhole size={13}/>{t('仅内部可见','Internal only','Hanya internal')}</span><span>{m.data?.employeeName??m.actor}</span><time title={formatCrmEventTime(m.created_at)}>{shortTime(m.created_at)}</time></header>}
     <div className="reception-bubble">
       {c.channel==='whatsapp'&&m.direction==='in'&&m.data?.journey?.kind==='ad'&&<AdEvidence s={m.data.journey} lang={lang} isLight={isLight} compact/>}
      <ReceptionMessageAttention issues={messageIssues} state={work.state} lang={lang} selected={note?[]:explicit} windowState={windowState} onInspect={inspectIssue}/>
     <div className="reception-message-content">{isReceptionAttachment(m)&&<div className="reception-attachment"><FileX size={19}/><div><strong>{m.data?.media?.filename||({image:t('图片','Image','Gambar'),audio:t('语音','Audio','Audio'),video:t('视频','Video','Video'),sticker:t('贴纸','Sticker','Stiker')} as Record<string,string>)[m.kind]||t('附件','Attachment','Lampiran')}</strong><small>{t('暂不支持读取内容','Content cannot be read yet','Isi belum dapat dibaca')}{m.data?.media?.mime?' · '+m.data.media.mime:''}</small></div></div>}{m.body&&<MessageBody text={m.body}/>}{m.direction==='out'&&m.kind==='interactive'&&<WhatsAppInteractiveMessage value={m.data?.interactive}/>}</div></div>
     {c.channel==='whatsapp'&&m.direction==='out'&&['unknown','failed'].includes(m.state)&&
      <div className="reception-delivery-evidence" data-tone={m.state==='failed'?'danger':'warning'}>
       <strong><AlertCircle size={14} aria-hidden="true"/>{m.data?.reason?receptionReasonLabel(m.data.reason,lang):stateName(m.state)}</strong>
       <span>{m.state==='unknown'?t('客户可能已收到，请先核对，勿重复发送。','The customer may have received this. Check before resending.','Pelanggan mungkin sudah menerima. Periksa sebelum mengirim ulang.'):
        t('请核对失败原因和后续回复。','Check the failure and any later replies.','Periksa penyebab kegagalan dan balasan berikutnya.')}</span>
       {m.data?.dispatchHistory?.slice(-1).map((a:any)=><small key={a.number}>
        {t('排队 ','Queued ','Antre ')}{a.queueMs??'—'} ms · {t('平台请求 ','Request ','Permintaan ')}{a.requestMs??'—'} ms
       </small>)}
       {!recordFocus&&<button type="button" className="admin-page-action" disabled={detailLoading} onClick={()=>void read(selected)}>{t('刷新状态','Refresh status','Perbarui status')}</button>}
      </div>}
     {m.direction!=='note'&&<span className="reception-message-meta">{m.direction!=='in'&&<span className="reception-author" title={m.actor==='ai'?t('AI自动生成回复，详见后台记录','AI-generated reply; retained in the backend record','Balasan dibuat AI; tersimpan di catatan backend'):(m.data?.employeeName??m.actor)+' · '+m.actor}>{m.actor==='ai'?<><Bot size={13} aria-hidden="true"/>{t('AI 助手','AI assistant','Asisten AI')}</>:m.actor===actorId?t('我','Me','Saya'):m.actor==='enrollment'?t('报名通知','Enrollment update','Pembaruan pendaftaran'):m.actor==='service'?t('系统','System','Sistem'):m.data?.employeeName??m.actor}</span>}{m.direction==='out'&&c.channel==='whatsapp'&&<WhatsAppFeeBadge value={m.billing??(m.state==='simulated'?{state:'simulation'}:undefined)} lang={lang}/>}<time title={formatCrmEventTime(m.created_at)}>{shortTime(m.created_at)}</time>{m.direction==='out'&&<span title={stateName(m.state)}>{stateName(m.state)} {['delivered','read'].includes(m.state)&&<CheckCheck size={13}/>}</span>}
      {mine&&canTarget&&messageIssues.length===1&&(note||!explicit.includes(messageIssues[0].id))&&windowState!=='unavailable'&&
       <button type="button" className="reception-quick-answer" disabled={frozen||busy||!!uncertain} onClick={()=>void replyToIssue(messageIssues[0].id)}>
        <MessageCircle size={13}/>{windowState==='template'?t('选择模板','Choose template','Pilih templat'):explicit.length?t('一起回复','Reply together','Balas sekaligus'):t('回复这条','Reply to this','Balas pesan ini')}
       </button>}
     </span>}{reactions.get(m.provider_id)?.emoji&&<span className="reception-reaction" title={t('客户表情回应','Customer reaction','Reaksi pelanggan')} aria-label={t('客户表情回应','Customer reaction','Reaksi pelanggan')}>{reactions.get(m.provider_id).emoji}</span>}
    </article>;})}</div>
 ),[detail,contactEvidence,recordFocus,recordEvidence,historyLoading,detailLoading,read,lang,mine,actorId,selected,frozen,busy,uncertain,issueTargets,note,canTarget,windowState,isLight,work.state,query,new Date(now).toDateString()]);
 const backToList=<button type="button" className="reception-mobile-back" onClick={()=>{stopFollowing();setPane('list');}} aria-label={t('返回列表','Back to list','Kembali ke daftar')}><ArrowLeft size={21}/></button>;
 return <section className="reception-workspace" data-theme={isLight?'light':'dark'} data-pane={pane} data-standalone={standalone||undefined}>
  <ReceptionToolbar mobileTools={mobile?listTools:null} guide={guide} lang={lang} actorId={actorId} isLight={isLight} standalone={standalone}
    presence={presence} counts={list?.counts} filter={filter} onQueue={filter=>{changeFilters({...filters,filter});setPane('list');}} onWaiting={viewWaiting}
    follow={follow} followLabel={follow&&followPaused?t('跟随暂停','Follow paused','Ikuti dijeda'):follow&&!latestAutoReply?t('等待AI回复','Waiting for AI','Menunggu AI'):t('跟随AI','Follow AI','Ikuti AI')} followDescription={followDescription} onFollow={toggleFollow}
    onBilling={(list?.canReadBillingReport??detail?.canReadBillingReport)?()=>{stopFollowing();setBillingOpen(true);}:undefined}
    live={live} onRefresh={retry}/>
 {error&&<p className="reception-error" role="alert">{notice(error)}</p>}
  {frozen&&<div className="reception-sync-warning" role="status">
    <AlertCircle size={16}/><span>{failed&&!detail?t('无法读取当前会话，请核对访问权限。','Conversation unavailable. Check access.','Percakapan tidak tersedia. Periksa akses.'):listError?t('列表更新失败，已暂停发送和接手。','List update failed. Sending and takeover paused.','Daftar gagal diperbarui. Pengiriman dan pengambilalihan dijeda.'):t('更新中断，已暂停发送和接手。','Updates interrupted. Sending and takeover paused.','Pembaruan terputus. Pengiriman dan pengambilalihan dijeda.')}
    {detail&&!!lastSuccess&&t('会话更新于 ','Conversation updated at ','Percakapan diperbarui pukul ')+shortTime(new Date(lastSuccess))}</span>
    <button type="button" onClick={()=>void retry()}>{t('重新读取','Refresh','Muat ulang')}</button>
  </div>}
  {uncertain&&<div className="reception-unknown" role="status">{t('结果未知，草稿已保留。不要重复发送。','Result unknown. Draft retained. Do not send again.','Hasil belum diketahui. Draf disimpan. Jangan kirim ulang.')}<button disabled={busy} onClick={()=>void reconcile()}>{t('核对原请求','Check original request','Periksa permintaan asli')}</button></div>}

  <div className="reception-layout">
   <aside className="reception-list" aria-label={t('会话列表','Conversation list','Daftar percakapan')}>
    {!mobile&&listTools}
    <div ref={listScroll} onScroll={rememberPosition} className="reception-list-scroll" aria-busy={loading||listUpdating}>{loading?<p role="status">{t('正在读取…','Loading…','Memuat…')}</p>:!rows.length?<div className="reception-list-empty" role="status"><span className="reception-list-empty-icon" aria-hidden="true">{listReadFailed?<RefreshCw size={20}/>:emptyNarrowed?<SearchX size={20}/>:filter==='pending'?<Headset size={20}/>:<MessageCircle size={20}/>}</span><h3>{emptyTitle}</h3><p>{emptyDescription}</p>{listReadFailed?<AdminPageAction label={t('重新读取','Try again','Muat ulang')} icon={RefreshCw} onClick={()=>void retry()}/>:(emptyNarrowed||filter!=='all')&&<AdminPageAction label={emptyNarrowed?t('清除筛选','Clear filters','Hapus filter'):t('查看全部会话','View all conversations','Lihat semua percakapan')} icon={MessageCircle} onClick={()=>{setSearch('');setSearchQuery('');changeFilters(emptyFilters);}}/>}</div>:rows.map((r:any)=>{const key=r.channel+'/'+r.id,w=receptionWork(r,actorId,now);return <div className="reception-person reception-person-compact" key={r.customerKey} data-customer={r.customerKey} data-selected={r.threads.some((x:any)=>selected===x.channel+'/'+x.id)||undefined} data-work-state={w.state} data-priority={w.rank===1||undefined} data-handler={r.ownerId?(r.ownerId===actorId?'mine':'colleague'):undefined}><button type="button" className="reception-person-open" aria-label={t('查看对话：','Open conversation: ','Buka percakapan: ')+displayName(r)} onClick={()=>choose(key)}/><span className="reception-person-body" onClick={()=>choose(key)}><CustomerAvatar person={r} channel={channelName(r.channel)}/><span className="reception-person-top"><span className="reception-person-name"><strong>{displayName(r)}</strong>{r.threads.some((p:any)=>p.unread)&&<span className="reception-unread" title={t('有新消息','New message','Pesan baru')} aria-label={t('有新消息','New message','Pesan baru')}>{t('未读','Unread','Baru')}</span>}</span><time title={formatCrmEventTime(r.updatedAt)}>{shortTime(r.updatedAt)}</time></span><span className="reception-preview" title={w.reason||r.preview}>{r.entryHeadline&&<b>{r.entryHeadline} · </b>}{r.preview||w.reason||r.consultation?.summary||t('暂无文字消息','No text message','Belum ada pesan teks')}</span><span className="reception-person-status"><ReceptionWorkBadge work={w} lang={lang} now={now} owner={r.ownerId} compact onInspect={button=>legend.current?.inspect(button,w.state)} waitingAction={w.canClaim&&w.state==='waiting_human'&&<span className="reception-handler-slot"><button type="button" className="reception-row-claim" disabled={frozen||busy||!!uncertain} title={t('接手并回复','Take over and reply','Tangani dan balas')} aria-label={t('接手并回复：','Take over and reply: ','Tangani dan balas: ')+displayName(r)} onClick={event=>{event.stopPropagation();choose(key);void mutate('actions',{action:'claim',mode:'manual'},r);}}><Headset size={14} aria-hidden="true"/></button></span>}/>
     {['automatic','mine_replied','mine_waiting','assistance','assistance_blocked','waiting_human'].includes(w.state)&&<span className="admin-status reception-row-status" data-tone={w.tone}>{w.state==='automatic'?t('AI 接待','AI replies','Balasan AI'):w.state.startsWith('assistance')?t('AI 需协助','AI needs help','Bantu AI'):w.state==='waiting_human'?t('等待接手','Waiting','Menunggu'):t('我处理中','Mine','Saya')}</span>}
     {r.threads.some((x:any)=>x.channel!==r.channel)&&<span title={t('此客户另有其他渠道会话','This customer also has other channels','Pelanggan ini juga memiliki kanal lain')}>+{r.threads.filter((x:any)=>x.channel!==r.channel).length}</span>}</span></span></div>;})}</div>
    {list?.totalPages>1&&<div className="reception-pagination"><AdminListPagination lang={lang} page={list.page} pageCount={list.totalPages} busy={loading||listUpdating} summary={list.page+' / '+list.totalPages} onPageChange={value=>{stopFollowing();setPage(value);}}/></div>}
    {!mobile&&<footer className="reception-guide">{guide}<span>{t('接手不改变客户负责人','Customer owner stays the same','Pemilik pelanggan tetap')}</span></footer>}
   </aside>
  <main className="reception-conversation">{(detailLoading||!c)&&<header className="reception-chat-head reception-unavailable-head">{backToList}</header>}{detailLoading?<p role="status">{t('正在读取对话…','Loading conversation…','Memuat percakapan…')}</p>:!c?<div className="reception-empty"><MessageCircle size={34}/><h2>{t('选择会话开始接待','Choose a conversation','Pilih percakapan')}</h2><p>{t('优先回应需要帮助的用户；正常咨询持续自动接待。','Prioritise customers who need help. Routine advice continues automatically.','Utamakan pelanggan yang perlu bantuan. Konsultasi rutin tetap dijawab otomatis.')}</p></div>:<>
   <header className="reception-chat-head" data-work-state={work.state}>{backToList}{!mobile&&<CustomerAvatar person={c} channel={channelName(c.channel)}/>}<div className="reception-chat-identity"><strong>{displayName(c)}{mobile&&c.channel==='web'&&(!c.lastSeenAt||now-Date.parse(c.lastSeenAt)>=20000)&&<small className="reception-offline-label">{t('离线','Offline','Luring')}</small>}</strong><small className="reception-chat-subtitle"><span>{channelName(c.channel)}</span><ReceptionWorkBadge work={work} lang={lang} now={now} owner={c.ownerId}/>{c.ownerId&&!mine&&<span>{c.ownerId}</span>}{!mobile&&c.channel==='whatsapp'&&!customerWindow(c.lastInboundAt)&&<span title={whatsappReplyText(lang,'rule')}>{whatsappReplyText(lang,'templates')}</span>}{!mobile&&c.channel==='web'&&(!c.lastSeenAt||now-Date.parse(c.lastSeenAt)>=20000)&&<span>{t('学员当前不在线','Student not connected','Siswa tidak terhubung')}</span>}</small></div><div className="reception-chat-controls">{!mobile&&modeSwitch}<button className="reception-open-context" onClick={()=>{stopFollowing();setPane('context');}} title={t('客户资料','Customer details','Detail pelanggan')} aria-label={t('客户资料','Customer details','Detail pelanggan')}><PanelRight size={16}/><span>{t(mobile?'资料':'客户资料','Customer details','Detail pelanggan')}</span></button>
     {mobile&&<>
       <button type="button" className="reception-chat-more" ref={modePopup.trigger} popoverTarget={modePopup.id} aria-label={t('回复模式','Reply mode','Mode balasan')} aria-haspopup="dialog" aria-expanded={modePopup.open}><Ellipsis size={19}/></button>
       <div ref={modePopup.panel} popover="auto" className="reception-float reception-mode-panel" id={modePopup.id} role="dialog" aria-label={t('回复模式','Reply mode','Mode balasan')} onToggle={modePopup.onToggle}>{modeSwitch}</div>
     </>}
    </div></header>
    {list&&!listUpdating&&!listError&&!recordFocus&&!represented&&<div className="reception-filter-notice" role="status">{t('当前仍在查看 ','Viewing ','Masih melihat ')}<b>{displayName(c)}</b>{t('，该会话不在当前列表页。',' outside the current results page.',' di luar halaman hasil ini.')}</div>}
    {detail.peers.length>1&&<div className="reception-channel-strip">{detail.peers.map((p:any)=><button key={p.channel+'/'+p.id} data-active={selected===p.channel+'/'+p.id||undefined} onClick={()=>choose(p.channel+'/'+p.id)}>{channelName(p.channel)} {receptionNeedsAttention(p.help)?'•':''}</button>)}</div>}

    {!!detail.orders.length&&<button className="reception-order-strip" onClick={()=>{stopFollowing();setPane('context');}}>{t('关联订单','Linked orders','Pesanan terkait')} {detail.orders.length} · {detail.orders.filter(currentOrderFullyPaid).length} {t('当前已付清','currently paid','saat ini lunas')}<ChevronRight size={16}/></button>}

    {recordFocus&&<div className="reception-record-bar">{!contactEvidence&&<button type="button" className="admin-page-action" onClick={monitorBack}><ArrowLeft size={16}/>{backToMonitor}</button>}
     <span>{contactEvidence?t('核对联系许可与原话','Review contact evidence','Periksa bukti izin'):t('核对监控记录','Inspect monitor record','Periksa catatan pemantauan')}</span><button type="button" onClick={clearRecordFocus}>{t('返回最新对话','Return to latest messages','Kembali ke pesan terbaru')}</button></div>}
    {recordFocus?.kind==='message'&&!recordEvidence&&<p className="reception-record-notice" role="status">{t('正在定位原消息…','Locating original message…','Mencari pesan asli…')}</p>}
    {recordFocus?.kind==='message'&&recordEvidence?.error&&<p className="reception-record-notice" role="alert">{recordError}</p>}
    {transcript}
    {newer&&!recordFocus&&<button type="button" className="reception-jump" onClick={jumpToLatest}><ArrowDown size={14}/>{t('有新消息','New messages','Pesan baru')}</button>}
    {!recordFocus&&technicalPause&&<div className="reception-takeover reception-paused" role="status">
      <span><strong>{t('AI 已暂停','AI paused','AI dijeda')}</strong> · {shortTime(pause.at)} · {blockedRecovery?
        t('请先核对联系许可或待处理问题','Review permissions or pending issues first','Periksa izin atau masalah tertunda dahulu'):
        pause.kind==='delivery_unknown'?t('上一条发送未确认，请勿重发','Previous send unconfirmed. Do not resend.','Pengiriman sebelumnya belum pasti. Jangan kirim ulang.'):
        receptionReasonLabel(pause.code,lang)}</span>
      {mayRecover&&<button type="button" className="admin-page-action" disabled={busy||frozen||!!uncertain} onClick={requestRestore}>{t('恢复后续接待','Resume for new messages','Lanjutkan untuk pesan baru')}</button>}
     </div>}
    {!recordFocus&&work.state==='colleague'&&detail.canTakeOver&&<div className="reception-takeover reception-handover">
     <span>{t('当前接待人：','Currently handled by ','Sedang ditangani oleh ')}{c.ownerId}</span>
     <button type="button" className="admin-page-action" disabled={frozen||busy||!!uncertain} onClick={()=>{stopFollowing();setHandover({key:selected,owner:c.ownerId,revision:c.revision});}}>{t('接手会话','Take over','Ambil alih')}</button>
    </div>}
    {!recordFocus&&c.mode==='auto'&&!mine&&work.canClaim&&<div className="reception-takeover"><span>{work.state==='waiting_human'?t('等待人工接手','Waiting for staff','Menunggu staf'):t('AI 正在接待','AI is replying','AI sedang menjawab')}</span>
     <button className="admin-page-action" type="button" disabled={frozen||busy||!!uncertain||replyMode.disabled} onClick={()=>takeoverIssue?void replyToIssue(takeoverIssue.id):changeReplyMode(true)}>{t('接手并回复','Take over and reply','Tangani dan balas')}{takeoverIssue&&<span className="reception-takeover-subject"> · {issueCopy(takeoverIssue,lang).title}</span>}</button>
    </div>}

   {recordFocus||!detail.canReply||c.ownerId&&!mine?null:c.mode==='auto'&&!mine?null:<form ref={composerForm} className="reception-composer" aria-describedby={!note&&contactRestrictionText&&(c.channel!=='whatsapp'||customerWindow(c.lastInboundAt))?'reception-contact-reply-restriction':undefined} onSubmit={e=>{e.preventDefault();if(!showTemplate&&(note||!learnerPreview)&&canSend&&d.trim())void mutate('messages',{kind:note?'note':'text',text:d,...(!note&&c.channel==='web'?{issueIds:focusedIssues,inReplyTo:replySources}:{})});}}>

     {!note&&<ReceptionReplyFocus selected={issueTargets[selected]??[]} issues={receptionOpenIssues(h)} messages={detail.messages} lang={lang} busy={frozen||busy||!!uncertain} onLocate={locate} onDetails={inspectIssue} onRemove={id=>{stopFollowing();setIssueTargets(old=>({...old,[selected]:(old[selected]??[]).filter(i=>i!==id)}));}}/>}
     {!frozen&&!note&&canSend&&pendingRequests.length>0&&<div className="reception-requests">{pendingRequests.map((item:any)=><div className="reception-request" key={item.id}>
      <strong>{consultationOfferLabel(item.kind,lang)}</strong>
      <button type="button" aria-pressed={followupId===item.id} disabled={busy||!!uncertain}
       aria-label={`${followupId===item.id?t('取消回复','Cancel reply','Batalkan balasan'):t('回复此请求','Reply to this request','Balas permintaan ini')} · ${consultationOfferLabel(item.kind,lang)}`}
       onClick={()=>{stopFollowing();setReplyTarget(followupId===item.id?undefined:{thread:selected,id:item.id});compose.current?.focus();}}>
       {followupId===item.id?t('取消回复','Cancel reply','Batalkan balasan'):t('回复此请求','Reply to this request','Balas permintaan ini')}
      </button>
      {item.data?.proposal?.reason&&<p>{item.data.proposal.reason}</p>}
     </div>)}</div>}
     {!note&&automatic&&<p className="reception-answer-target" role="status">{t('正在答复','Replying to','Sedang menjawab')} · {issueCopy(candidates[0],lang).title}</p>}
     {!note&&needsChoice&&<fieldset><legend>{t('选择本次答复的问题','Choose a question to answer','Pilih pertanyaan untuk dijawab')}</legend>{candidates.map(issue=><button type="button" key={issue.id} onClick={()=>void replyToIssue(issue.id)}>{issueCopy(issue,lang).title}</button>)}</fieldset>}
     {(switchable||note||(!showTemplate&&c.channel==='whatsapp'))&&<div className="reception-reply-bar">
       {switchable&&<AdminDetailTabs id={replyPanelId} contentId={replyPanelId+'-content'} disabled={busy||!!uncertain}
         label={t('回复方式','Reply format','Jenis balasan')} value={showTemplate?'template':'text'}
         tabs={[{id:'text',icon:MessageCircle,label:t('普通回复','Reply','Balasan')},{id:'template',icon:PanelsTopLeft,label:t('消息模板','Templates','Templat')}]}
         onChange={(mode,keyboard)=>{
           setEmoji(false);stopFollowing();setTemplateThread(mode==='template'?selected:undefined);
           if(!keyboard){if(mode==='template')focusTemplate();else requestAnimationFrame(()=>compose.current?.focus());}
         }}/>}
       {!showTemplate&&<WhatsAppCostPreview billing={c.channel==='whatsapp'?detail.billing:null} note={note} lang={lang} now={now}/>}
     </div>}
     <div className="reception-reply-content" id={replyPanelId+'-content'} role={switchable?'tabpanel':undefined}
       aria-labelledby={switchable?replyPanelId+'-tab-'+(showTemplate?'template':'text'):undefined}>
     {!showTemplate&&emoji&&<ReceptionEmojiPicker lang={lang} isLight={isLight} actorId={actorId} onSelect={insertEmoji} onClose={()=>{setEmoji(false);compose.current?.focus();}}/>}
     {showTemplate&&<ReceptionTemplateComposer picker={templatePicker} summary={contactSummary(c)} onEvidence={()=>{stopFollowing();setPane('context');setPermissionFocus({thread:selected});}} key={selected} lastInboundAt={c.lastInboundAt} conversationId={c.id} canManageTemplates={detail.canManageTemplates===true} billing={detail.billing} now={now} templates={detail.templates??[]} profile={c.profile} lang={lang} isLight={isLight} busy={frozen||busy||!!uncertain||!mine||needsChoice||!!c.contactReviewPending} draft={drafts[selected+':template']??''} onDraft={value=>setDrafts(old=>({...old,[selected+':template']:value}))} onReuse={text=>{setTemplateThread(undefined);if(d.trim())setDraftReplacement({key:selected,text});else{updateDraft(text);requestAnimationFrame(()=>compose.current?.focus());}}} onSend={value=>mutate('messages',value)}/>}
     {!note&&c.contactReviewPending&&<p role="status">{t('正在核对客户来意；消息暂未发送。','Reviewing the customer instruction; messages are held.','Memeriksa permintaan pelanggan; pesan ditahan.')}</p>}
     {!note&&contactRestrictionText&&(c.channel!=='whatsapp'||customerWindow(c.lastInboundAt))&&<p className="reception-contact-restriction" id="reception-contact-reply-restriction" role="status">{contactRestrictionText}</p>}
     {!showTemplate&&!note&&learnerPreview?.thread===selected&&learnerPreview&&customerWindow(c.lastInboundAt)?<div className="learner-preview" role="group" aria-label={t('发送预览','Message preview','Pratinjau pesan')}>
       <strong>{t('发送预览','Message preview','Pratinjau pesan')} · {learnerPreview.name}</strong>
       <div><label>{t('发送内容（可直接修改默认话术）','Message (edit the suggested text)','Pesan (teks bawaan dapat diubah)')}
         <textarea rows={2} maxLength={1024} disabled={busy||!!uncertain} value={learnerPreview.text}
           onChange={event=>setLearnerPreview({...learnerPreview,text:event.currentTarget.value})}/>
       </label><span>↗ {learnerPreview.label}</span></div>
       <button type="button" className="learner-cancel" disabled={busy} onClick={()=>setLearnerPreview(undefined)}>{t('取消','Cancel','Batal')}</button>
       <button type="button" className="admin-page-action" disabled={!canSend||busy||!!uncertain||!learnerPreview.text.trim()} onClick={async()=>{
         const sent=await mutate('messages',{kind:'interactive',learnerPath:learnerPreview.path,text:learnerPreview.text.trim()});
         if(sent||uncertain)setLearnerPreview(current=>current===learnerPreview?undefined:current);
       }}>{t('确认发送','Confirm send','Konfirmasi kirim')}</button>
     </div>:
     !showTemplate&&<div className="reception-compose-surface" data-note={note||undefined}><textarea rows={1} ref={compose} disabled={!note&&!mine} onFocus={stopFollowing} aria-label={note?t('内部备注','Internal note','Catatan internal'):t('回复内容','Reply message','Isi balasan')} value={d} maxLength={4000} onChange={e=>updateDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia('(min-width: 761px)').matches){e.preventDefault();if(canSend&&d.trim()&&!busy&&!uncertain)void mutate('messages',{kind:note?'note':'text',text:d});}}} placeholder={note?t('仅团队可见，不发送给客户','Only your team can see this; not sent to the customer','Hanya terlihat oleh tim; tidak dikirim ke pelanggan'):t('输入回复…','Write a reply…','Tulis balasan…')}/><div className="reception-compose-toolbar"><div className="reception-compose-left"><button type="button" aria-label={t('表情','Emoji','Emoji')} aria-expanded={emoji} title={t('表情','Emoji','Emoji')} disabled={!note&&!mine} onClick={()=>{stopFollowing();setEmoji(!emoji);}}><Smile size={21}/></button><AdminSingleSelect className="reception-compose-audience" label={t('发送对象','Message audience','Tujuan pesan')} value={note?'note':'reply'} displayValue={note?t('内部备注','Internal note','Catatan internal'):t('回复客户','Reply to customer','Balas pelanggan')} onChange={value=>{stopFollowing();setNote(value==='note');setEmoji(false);}} options={[{value:'reply',label:t('回复客户','Reply to customer','Balas pelanggan'),disabled:!mine,description:mine?t('发送到当前会话','Send to this conversation','Kirim ke percakapan ini'):t('由当前接待人回复','Only the current handler can reply','Hanya petugas saat ini yang dapat membalas')},{value:'note',label:t('内部备注','Internal note','Catatan internal'),description:t('仅团队可见，不发送给客户','Team only; never sent to the customer','Hanya tim; tidak dikirim ke pelanggan')}]} lang={lang} isLight={isLight}/>
       {canSend&&!note&&mine&&!busy&&!uncertain&&selected==='whatsapp/'+c.id&&
        <ReceptionPermissionInquiry key={selected} thread={c} messages={detail.messages} draft={d} lang={lang} isLight={isLight} now={now}
         onInsert={(next,topic)=>{
          if(selectedRef.current!==selected||noteRef.current||!inquiryAvailable(c,Date.now())||(draftsRef.current[draftKey]??'')!==d)return;
          inquiryDraft.current[selected]=topic;
          updateDraft(next);
          requestAnimationFrame(()=>{if(selectedRef.current===selected&&!noteRef.current)compose.current?.focus();});
         }}/>}
      </div><div className="reception-compose-right">{mine&&!note&&<button type="button" className="reception-ai-tool" title={t('根据当前对话生成建议，不会自动发送','Suggest a reply from this conversation; never sends automatically','Buat saran dari percakapan ini; tidak mengirim otomatis')} disabled={frozen||busy||!!uncertain} onClick={()=>void suggest()}><Sparkles size={16}/><span>{busy?t('生成中…','Generating…','Membuat…'):t('AI建议','AI suggestion','Saran AI')}</span></button>}<button className="reception-send" type="submit" disabled={!canSend||!d.trim()||frozen||busy||!!uncertain} aria-label={note?t('保存备注','Save note','Simpan catatan'):t('发送','Send','Kirim')} title={note?t('保存内部备注，仅团队可见','Save internal note; team only','Simpan catatan internal; hanya tim'):t('发送给客户','Send to customer','Kirim ke pelanggan')}>{note?<Check size={19}/>:<Send size={19}/>}</button></div></div></div>}

     </div>
    </form>}
   </>}</main>
   {c&&<aside className="reception-context reception-context-workspace"><header><button className="reception-mobile-back" onClick={()=>setPane('chat')} title={t('返回对话','Back to chat','Kembali ke chat')} aria-label={t('返回对话','Back to chat','Kembali ke chat')}><ArrowLeft size={21}/></button><h2>{t('客户资料','Customer details','Detail pelanggan')}</h2>{detail.canShareLearnerLinks&&
      selected===c.channel+'/'+c.id&&<ReceptionLearnerLinks key={actorId+':'+selected} channel={c.channel} conversationId={c.id} lang={lang} isLight={isLight}
        blockedReason={c.channel!=='whatsapp'?undefined:!customerWindow(c.lastInboundAt)?t('已超过 24 小时，请使用获批模板。','Use an approved template after 24 hours.','Gunakan templat disetujui setelah 24 jam.'):
          !mine||c.mode==='auto'?t('接手后可发送按钮。','Take over to send buttons.','Ambil alih untuk mengirim tombol.'):undefined}
        onPreview={c.channel==='whatsapp'&&mine&&!note&&canSend&&!recordFocus&&!busy&&!uncertain?preview=>{
          stopFollowing();setTemplateThread(undefined);setPane('chat');setLearnerPreview({...preview,thread:selected});
        }:undefined}/>}
      <button className="reception-context-close" onClick={()=>setPane('chat')} title={t('关闭资料','Close details','Tutup detail')} aria-label={t('关闭资料','Close details','Tutup detail')}><X size={18}/></button></header><ReceptionCustomerWorkspace permissionFocus={permissionFocus} onContactLocate={locatePermission}
       selectedTemplate={readTemplateDraft(drafts[selected+':template']??'').selected}
       onTemplatePick={value=>{
        if(selectedRef.current!==selected||!templatePicker.current?.(value))return false;
        stopFollowing();setPane('chat');return true;
       }} issueFocus={issueFocus} detail={detail} lang={lang} isLight={isLight} now={now} onInteract={stopFollowing} onLocate={locate} onDenied={denied} onDiagnostics={records=>{stopFollowing();setAudit({key:selected,records});setDialog('help');}} queueControl={mine&&detail.canReply?<AdminPageAction icon={LogOut} label={t('交回人工队列','Return to staff queue','Kembalikan ke antrean staf')} description={t('交给其他销售接手，保留问题和等待时间，AI保持暂停。','Let another staff member take over. Keep questions and waiting time; AI stays paused.','Biarkan staf lain mengambil alih. Pertanyaan dan waktu tunggu tetap; AI tetap dijeda.')} disabled={frozen||busy||!!uncertain} onClick={()=>void mutate('actions',{action:'release'})}/>:null} issues={<ReceptionIssues key={selected} focus={issueFocus} state={work.state} selected={explicit} windowState={windowState} onLimit={focusTemplate} help={h} messages={detail.messages} lang={lang} canVerify={work.canVerify} busy={frozen||busy||!!uncertain} drafts={Object.fromEntries(receptionOpenIssues(h).map(i=>[i.id,drafts[selected+':issue:'+i.id]??'']))} onEdit={stopFollowing} onDraft={(id,text)=>{stopFollowing();setDrafts(old=>({...old,[selected+':issue:'+id]:text}));}} onVerify={(issueId,text)=>void mutate('actions',{action:'verify',issueId,text})} onLocate={locate} canReply={canTarget} replying={mine} onReply={replyToIssue}/>} contactControls={<ReceptionContactControls key={selected} thread={c} lang={lang} isLight={isLight} canReply={!!detail.canRecordContact} busy={frozen||busy||!!uncertain||!mine||needsChoice||!!c.contactReviewPending} draft={drafts[selected+':contact']??''} onDraft={value=>{stopFollowing();setDrafts(old=>({...old,[selected+':contact']:value}));}} onAction={value=>mutate('actions',value)} onOpen={id=>choose('whatsapp/'+id)}/>} emailControl={<>{!frozen&&detail.canReply&&detail.consultation?.subscription?.state==='confirmed'&&<CourseEmailControl key={selected} threadKey={selected} lang={lang} isLight={isLight}/> }</>}/>
   </aside>}
  </div>
  {billingOpen&&<WhatsAppBillingReport lang={lang} isLight={isLight} onClose={()=>setBillingOpen(false)}/>}
  {recordFocus?.kind==='event'&&<CrmOperationLayer customerContext={false} title={t('Meta回传记录','Meta conversion record','Catatan pengiriman Meta')} context={detail?.thread?.name} lang={lang} isLight={isLight} onClose={clearRecordFocus}
   navigation={<button type="button" className="admin-page-action" onClick={monitorBack}><ArrowLeft size={16}/>{backToMonitor}</button>}>
   {!recordEvidence?<p role="status">{t('正在定位回传记录…','Locating conversion record…','Mencari catatan pengiriman…')}</p>:recordEvidence.event?<div className="reception-diagnostic-content"><section ref={focusedNode} tabIndex={-1} data-monitor-focus="true" className="reception-event-focus">
    <h3>{recordEvidence.event.event_name} · {receptionDeliveryLabel(recordEvidence.event.state,lang)}</h3>
    <ReceptionConversionFacts event={recordEvidence.event} lang={lang}/>
   </section></div>:<p role="alert">{recordError}</p>}
  </CrmOperationLayer>}
  {dialog&&detail&&audit?.key===selected&&<CrmOperationLayer customerContext={false} title={t('发送状态与回传记录','Sending status & conversion records','Status pengiriman & catatan konversi')} context={c?.name} lang={lang} isLight={isLight} onClose={()=>setDialog(null)}><ReceptionDiagnostics diagnostics={audit.records.diagnostics} conversions={audit.records.conversions} consultation={detail?.consultation} thread={c} lang={lang}/><p>{t('结果未知时只核对回执，不重发。','For an unknown result, check receipts; never resend.','Jika hasil belum pasti, periksa tanda terima; jangan kirim ulang.')}</p></CrmOperationLayer>}
  {confirmation&&confirmation.key===selected&&<AdminConfirmation light={isLight}
   title={t('确认发送收费消息？','Send a billable message?','Kirim pesan berbayar?')}
   description={<><span className="reception-confirm-fee"><strong>{t('预计计费 1 条','1 billable message','1 pesan berbayar')}</strong>{confirmation.charge.amount&&<b>{confirmation.charge.amount}</b>}</span>{t('实际费用以 Meta 送达回执和账单为准。','Final charges depend on Meta delivery receipts and billing.','Biaya akhir mengikuti bukti pengiriman dan tagihan Meta.')}</>}
   cancelLabel={t('取消','Cancel','Batal')} confirmLabel={t('确认发送','Confirm send','Konfirmasi kirim')}
   confirmDisabled={!!busy||!!uncertain||!mine||frozen||!!c?.contactReviewPending||needsChoice}
   onCancel={()=>setConfirmation(undefined)} onConfirm={()=>{confirmation.resolve(true);setConfirmation(undefined);}}>
   <div className="reception-confirm-message"><strong>{t('消息预览','Message preview','Pratinjau pesan')}</strong><p>{confirmation.text}</p></div>
  </AdminConfirmation>}
  {restore&&restore.key===selected&&mayRecover&&<AdminDiscardDialog isLight={isLight} lang={lang} announceDescription
   title={t('恢复 AI 接待新来信？','Resume AI for new messages?','Lanjutkan AI untuk pesan baru?')}
   description={t('请先核对原消息。恢复后仅处理新来信，保留待核实问题，不重发旧消息。','Check the original first. Only new messages will be handled. Open issues stay open and earlier messages will not be resent.','Periksa pesan asli dahulu. Hanya pesan baru yang ditangani. Masalah tetap terbuka dan pesan lama tidak dikirim ulang.')}
   keepLabel={t('取消','Cancel','Batal')} discardLabel={t('确认恢复','Resume','Lanjutkan')}
   onKeep={()=>setRestore(undefined)} onDiscard={()=>{
     setRestore(undefined);
     if(busy||frozen||uncertain||restore.key!==selectedRef.current||restore.key!==c.channel+'/'+c.id||restore.revision!==c.revision)return;
     void mutate('actions',{action:'resume',confirmed:true,continuePending:false});
   }}/>}
  {handover&&handover.key===selected&&c&&<AdminDiscardDialog isLight={isLight} lang={lang} announceDescription
   title={t('接手与 '+displayName(c)+' 的会话？','Take over the chat with '+displayName(c)+'?','Ambil alih percakapan dengan '+displayName(c)+'?')}
   description={t(handover.owner+' 正在接待。确认后由你回复，对方将变为只读。客户归属不变，系统不会自动发送消息。请先查看最新消息，避免重复回复。',handover.owner+' is handling this chat. Only you can reply after the handover. The customer owner stays the same. No message will be sent. Check the latest messages before replying.',handover.owner+' sedang menangani percakapan ini. Setelah diambil alih, hanya Anda yang dapat membalas. Pemilik pelanggan tidak berubah. Tidak ada pesan yang dikirim otomatis. Periksa pesan terakhir sebelum membalas.')}
   keepLabel={t('取消','Cancel','Batal')} discardLabel={t('确认接手','Confirm takeover','Konfirmasi pengambilalihan')}
   onKeep={()=>setHandover(undefined)} onDiscard={async()=>{
    setHandover(undefined);
    if(frozen||busy||uncertain||!detail.canTakeOver||handover.key!==selectedRef.current||handover.key!==c.channel+'/'+c.id||handover.owner!==c.ownerId||handover.revision!==c.revision){setError('reception_changed');return;}
    setNote(false);
    if(await mutate('actions',{action:'takeover',previousOwner:handover.owner,confirmed:true}))requestAnimationFrame(()=>{if(selectedRef.current===handover.key)compose.current?.focus();});
   }}/>}
  {returnAuto&&<AdminDiscardDialog isLight={isLight} lang={lang} title={t('结束人工并恢复自动？','End manual service and resume automatic replies?','Akhiri layanan manual dan lanjutkan otomatis?')} description={t('仍有问题尚未确认送达。求助会保留；仅续接本版待回复的新消息，不重发已接受或结果未知的消息。','Some replies have no confirmed delivery. Keep the help request and continue only new pending messages; accepted or uncertain sends are never replayed.','Sebagian balasan belum dipastikan sampai. Simpan bantuan dan lanjutkan pesan baru yang tertunda; pengiriman diterima atau tidak pasti tidak diulang.')} keepLabel={t('继续人工接待','Keep manual service','Tetap layanan manual')} discardLabel={t('恢复自动，保留求助','Resume and keep help','Lanjutkan dan simpan bantuan')} onKeep={()=>setReturnAuto(false)} onDiscard={()=>{setReturnAuto(false);void mutate('actions',{action:'finish',acknowledgePending:true});}}/>}
  {draftReplacement&&<AdminDiscardDialog isLight={isLight} lang={lang} title={t('替换当前草稿？','Replace current draft?','Ganti draf saat ini?')} description={t('新内容会替换这条未发送的草稿，不会发送消息。','New text replaces this unsent draft. No message is sent.','Teks baru menggantikan draf yang belum dikirim ini. Tidak ada pesan dikirim.')} keepLabel={t('保留草稿','Keep draft','Simpan draf')} discardLabel={t('替换草稿','Replace draft','Ganti draf')} onKeep={()=>setDraftReplacement(null)} onDiscard={()=>{if(draftReplacement.key===selectedRef.current){updateDraft(draftReplacement.text);requestAnimationFrame(()=>compose.current?.focus());}setDraftReplacement(null);}}/>}
 </section>;
}
