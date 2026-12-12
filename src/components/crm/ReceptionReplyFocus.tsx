import {MessageCircle,X} from 'lucide-react';
import type {ReceptionIssue} from '../../utils/receptionWork';
import {issueCopy,issueSources} from '../../utils/receptionIssueDisplay';

type Props={selected:string[];issues:ReceptionIssue[];messages:{id:string}[];lang:string;busy:boolean;onLocate:(id:string)=>void;onDetails:(id:string)=>void;onRemove:(id:string)=>void};
export function ReceptionReplyFocus({selected,issues,messages,lang,busy,onLocate,onDetails,onRemove}:Props){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 if(!selected.length)return null;
 return <section className="reception-reply-issues" aria-label={t('本次答复的问题','Questions answered by this reply','Pertanyaan yang dijawab balasan ini')}>
  <strong><MessageCircle size={14} aria-hidden="true"/>{t('本次回复','Replying to','Membalas')}{selected.length>1?' · '+selected.length:''}</strong>
  {selected.map(id=>{
   const issue=issues.find(i=>i.id===id);
   const source=issue&&issueSources(issue).find(key=>messages.some(m=>m.id===key));
   const title=issue?issueCopy(issue,lang).title:t('问题已变化，请移除后核对','Question changed. Remove and review.','Pertanyaan berubah. Hapus dan periksa.');
   const remove=t('移出本次回复，保留待办','Remove from this reply only','Lepas dari balasan ini saja');
   return <div key={id} className="reception-reply-focus-item" data-stale={!issue||undefined}>
    {issue?<button type="button" onClick={()=>source?onLocate(source):onDetails(id)} title={(source?t('定位原话','Locate message','Cari pesan asli'):t('查看详情','View details','Lihat detail'))+' · '+issue.reason}>{title}</button>:<span role="status">{title}</span>}
    <button type="button" className="reception-reply-remove" disabled={busy} onClick={()=>onRemove(id)} title={remove} aria-label={remove+' · '+title}><X size={13} aria-hidden="true"/></button>
   </div>
  })}
 </section>;
}
