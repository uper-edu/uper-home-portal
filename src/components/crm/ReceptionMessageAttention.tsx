import {whatsappReplyText} from '../../utils/whatsappNotices';
import {Headset,HandHelping,MessageCircle,TriangleAlert,ArrowUpRight} from 'lucide-react';
import {receptionAttentionTone,type ReceptionIssue,type ReceptionWorkState} from '../../utils/receptionWork';
import {issueCopy,type ReplyWindow} from '../../utils/receptionIssueDisplay';

type Props={
 issues:ReceptionIssue[];state:ReceptionWorkState;lang:string;selected:string[];
 onInspect:(id:string)=>void;windowState:ReplyWindow;
};
export function ReceptionMessageAttention({issues,state,lang,selected,onInspect,windowState}:Props){
 if(!issues.length)return null;
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const waiting=state==='waiting_human',mine=state==='mine_waiting'||state==='mine_replied';
 return <aside className="reception-message-attention" aria-label={t('待处理问题标记，仅团队可见','Open question marker, team only','Penanda pertanyaan terbuka, hanya tim')}>
  {issues.map(i=>{
   const tone=receptionAttentionTone(state,[i]),Icon=waiting?Headset:tone==='danger'?TriangleAlert:mine?MessageCircle:HandHelping;
   const label=state==='colleague'?t('同事处理中','With a colleague','Ditangani rekan'):
    state==='stopped'?t('联系受限','Contact restricted','Kontak dibatasi'):
    state==='unknown'?t('发送结果待核对','Check delivery','Periksa pengiriman'):
    state==='closed'?t('会话已结束','Conversation closed','Percakapan ditutup'):
    state==='paused'?t('回复已暂停','Replies paused','Balasan dijeda'):
    waiting?t('待接手 · AI 已暂停','Awaiting staff · AI paused','Menunggu staf · AI dijeda'):
    windowState!=='open'?whatsappReplyText(lang,'templates'):
    mine?(selected.includes(i.id)?t('正在回复','Replying','Sedang membalas'):t('待我回复','My reply needed','Perlu saya balas')):
    i.blocking?t('受阻 · 需协助','Blocked · help needed','Terhambat · perlu bantuan'):
    t('需协助 · AI 接待中','Needs help · AI active','Perlu bantuan · AI aktif');
   const {title}=issueCopy(i,lang);
   return <div key={i.id} className="reception-message-attention-item" data-tone={tone}>
    <span><Icon size={14} aria-hidden="true"/>{label}</span>
    <button type="button" onClick={()=>onInspect(i.id)} title={t('查看待处理事项','View action','Lihat tindakan')+' · '+title}>{title}<ArrowUpRight size={13} aria-hidden="true"/></button>
   </div>;
  })}
 </aside>;
}
