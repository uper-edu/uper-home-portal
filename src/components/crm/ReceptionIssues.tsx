import {useEffect,useRef,useState} from 'react';
import {Check,ChevronDown,ChevronUp,Ellipsis,LocateFixed,MessageCircle,SquarePen} from 'lucide-react';
import {receptionAttentionTone,receptionIssues,type ReceptionIssue,type ReceptionWorkState} from '../../utils/receptionWork';
import {issueCopy,issueSources,type IssueFocus,type ReplyWindow} from '../../utils/receptionIssueDisplay';
import {formatCrmEventTime,formatCrmSummaryTime} from '../../utils/crmOperatingTime';
import type {ReceptionHelp} from '../../utils/reception';

type Props={
 help?:ReceptionHelp;messages:{id:string;body?:string}[];lang:string;state?:ReceptionWorkState;focus?:IssueFocus;
 canVerify:boolean;busy:boolean;drafts:Record<string,string>;onDraft:(id:string,text:string)=>void;
 onVerify:(id:string,text:string)=>void;onLocate:(id:string)=>void;onEdit:()=>void;
 canReply?:boolean;replying?:boolean;onReply?:(id:string)=>void;selected?:string[];
 windowState?:ReplyWindow;onLimit?:()=>void;
};
export function ReceptionIssues({help,messages,lang,state,focus,canVerify,busy,drafts,onDraft,onVerify,onLocate,onEdit,canReply=false,replying=false,onReply,selected=[],windowState='open',onLimit}:Props){
 const [editing,setEditing]=useState<string|null>(null),[history,setHistory]=useState(false);
 const [active,setActive]=useState<string|null>(),[expanded,setExpanded]=useState<string>();
 const list=useRef<HTMLElement>(null);
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const items=receptionIssues(help),open=items.filter(i=>i.status==='open'),done=items.filter(i=>i.status!=='open');
 const lastSelected=selected.at(-1);
 useEffect(()=>{if(lastSelected)setActive(lastSelected);},[lastSelected]);
 // null means the operator deliberately collapsed the open card.
 const current=active===null&&open.length>1 ? undefined : open.find(i=>i.id===active)??open.find(i=>i.blocking)??open[0];
 useEffect(()=>{
  if(!focus)return;
  setActive(focus.id);
  const frame=requestAnimationFrame(()=>{
   const target=list.current?.querySelector<HTMLElement>('[data-issue-id="'+CSS.escape(focus.id)+'"]');
   target?.scrollIntoView({block:'nearest'});target?.focus({preventScroll:true});
  });
  return ()=>cancelAnimationFrame(frame);
 },[focus]);
 if(!items.length)return null;
 function item(i:ReceptionIssue){
  const closed=i.status!=='open',visible=closed||current?.id===i.id,more=closed||expanded===i.id;
  const {title,step}=issueCopy(i,lang);
  const sources=issueSources(i).map(id=>({id,message:messages.find(m=>m.id===id)}));
  const source=sources.find(s=>s.message),text=drafts[i.id]??'';
  const verify=!closed&&canVerify&&['knowledge_gap','business_action'].includes(i.category);
  const chosen=selected.includes(i.id),tone=receptionAttentionTone(state??(replying?'mine_waiting':'assistance'),[i]);
  const label=!replying?t('接手并回复','Take over and reply','Tangani dan balas'):
   windowState==='template'?t('选择模板','Choose template','Pilih templat'):
   chosen?t('继续写回复','Continue reply','Lanjutkan balasan'):
   selected.length?t('一起回复','Reply together','Balas sekaligus'):t('去回复','Reply','Balas');
  const details=t('处理依据','Details','Rincian');
  const heading=<>{chosen&&!closed&&<MessageCircle size={13} aria-hidden="true"/>}{i.blocking&&t('受阻 · ','Blocked · ','Terhambat · ')}{title}</>;
  function edit(){onEdit();setEditing(i.id);setExpanded(i.id);}
  const editButton=verify&&editing!==i.id&&<button type="button" disabled={busy} onClick={edit}><SquarePen size={13} aria-hidden="true"/>{t('补充核实信息','Add verified information','Tambahkan informasi terverifikasi')}</button>;
  const inlineVerify=verify&&!replying&&state==='assistance'&&open.length===1&&canReply&&windowState==='open';
  return <article key={i.id} className="reception-issue" tabIndex={-1} data-issue-id={i.id} data-compact={!visible||undefined} data-closed={closed||undefined} data-tone={closed?undefined:tone}>
   <div className="reception-ticket-head">
    {!closed&&open.length>1?<button type="button" className="reception-ticket-toggle" aria-expanded={visible}
      onClick={()=>{onEdit();setActive(visible?null:i.id);}}>
      <span>{heading}</span>
      <time title={formatCrmEventTime(i.createdAt)}>{formatCrmSummaryTime(i.createdAt).slice(0,-3)}</time>
      {visible?<ChevronUp size={16} aria-hidden="true"/>:<ChevronDown size={16} aria-hidden="true"/>}
    </button>:<strong>{heading}</strong>}
    {!closed&&visible&&<button type="button" className="reception-ticket-more" title={details} aria-label={details+' · '+title} aria-expanded={more} onClick={()=>{onEdit();setExpanded(more?undefined:i.id);if(editing===i.id)setEditing(null);}}><Ellipsis size={17}/></button>}
   </div>
   {visible&&<>
    {step&&<p>{step}</p>}
    {!closed&&<div className="reception-ticket-actions">
     {!!sources.length&&<button type="button" disabled={!source} onClick={()=>source&&onLocate(source.id)}><LocateFixed size={14} aria-hidden="true"/>{source?t('定位原话','Locate message','Cari pesan asli'):t('原话未加载','Message not loaded','Pesan belum dimuat')}</button>}
     {inlineVerify?editButton:canReply&&onReply&&(windowState==='unavailable'&&replying?
      <button type="button" disabled={busy} onClick={onLimit}>{t('查看限制','View restriction','Lihat batasan')}</button>:
      <button type="button" className="reception-ticket-reply" disabled={busy} onClick={()=>onReply(i.id)}>{label}</button>)}
    </div>}
    {more&&<div className="reception-ticket-details">
     {i.reason&&step!==i.reason&&<p>{i.reason}</p>}
     {sources.map(({id,message},index)=><div key={id}>
      {message?.body&&message.body!==i.reason&&<blockquote>{message.body}</blockquote>}
      {(sources.length>1||closed)&&<button type="button" disabled={!message} onClick={()=>onLocate(id)}>{t('查看原消息','View original message','Lihat pesan asli')}{sources.length>1?' '+(index+1):''}</button>}
     </div>)}
     {!inlineVerify&&editButton}
     {verify&&editing===i.id&&<div className="reception-verify">
      <label>{t('仅内部核实信息，不会发送给客户','Internal verified information only. Not sent to the customer.','Khusus internal. Tidak dikirim ke pelanggan.')}
       <textarea value={text} maxLength={1000} onFocus={onEdit} onChange={e=>onDraft(i.id,e.target.value)}/>
      </label>
      <div><button type="button" disabled={busy} onClick={()=>setEditing(null)}>{t('收起','Close','Tutup')}</button>
       <button type="button" disabled={busy||!text.trim()} onClick={()=>onVerify(i.id,text)}>{t('保存核实信息','Save verified information','Simpan informasi terverifikasi')}</button></div>
     </div>}
     {closed&&<small><Check size={12}/>{i.status==='verified'?t('已补充核实信息','Verified information added','Informasi terverifikasi ditambahkan'):t('已回复','Replied','Sudah dibalas')}
      {i.resolution&&<> · {i.resolution.actor} · {formatCrmEventTime(i.resolution.at)}<p>{i.resolution.text}</p></>}</small>}
    </div>}
   </>}
  </article>;
 }
 return <section ref={list} className="reception-issues" aria-label={t('具体待处理问题','Questions needing action','Pertanyaan perlu ditangani')}>
  {open.map(item)}
  {!!done.length&&<><button type="button" className="reception-issue-history" aria-expanded={history} onClick={()=>setHistory(!history)}>{t('已处理','Handled','Ditangani')} {done.length}{history?<ChevronUp size={13}/>:<ChevronDown size={13}/>}</button>{history&&done.map(item)}</>}
 </section>;
}
