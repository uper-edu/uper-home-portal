import {useReceptionTick} from '../../hooks/useReceptionViewport';
import {ReceptionHint} from './ReceptionHint';
import type {ReactNode} from 'react';
import {Bot,Headset,MessageCircle,LockKeyhole,TriangleAlert,Clock,Check,HandHelping,Ban} from 'lucide-react';
import {receptionDuration} from '../../utils/reception';
import {receptionWorkLabel,type ReceptionWork} from '../../utils/receptionWork';
export function ReceptionWorkBadge({work,lang,now,owner,compact=false,waitingAction,onInspect}:{onInspect?:(trigger:HTMLButtonElement)=>void;work:ReceptionWork;lang:string;now:number;owner?:string;compact?:boolean;waitingAction?:ReactNode}){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const Icon=work.state==='waiting_human'?Headset:work.state==='colleague'?LockKeyhole:work.state==='mine_waiting'?MessageCircle:work.state==='mine_replied'?(compact?MessageCircle:Check):work.state==='stopped'?Ban:work.state==='unknown'||work.state==='paused'?TriangleAlert:work.state.startsWith('assistance')?HandHelping:Bot;
 const timed=!!work.since&&(work.rank<=2||work.state==='colleague'&&(work.pendingCount>0||work.issueCount>0));
 now=useReceptionTick(now,timed);
 const expired=work.expired||!!work.dueAt&&Date.parse(work.dueAt)<=now;
 const elapsed=work.since?Math.max(0,(now-Date.parse(work.since))/1000):0,remaining=work.dueAt?Math.max(0,(Date.parse(work.dueAt)-now)/1000):null;
 const aiLabel=t('AI自动回复','AI replies','Balasan AI');
 const label=compact&&['mine_waiting','mine_replied'].includes(work.state)?t('我处理中','Handling by me','Sedang saya tangani'):compact&&work.state==='automatic'?aiLabel:compact&&work.state.startsWith('assistance')?t('需要人工支持','Staff support needed','Perlu bantuan staf'):compact&&work.state==='waiting_human'?t('等待人工接手','Waiting for staff','Menunggu staf'):receptionWorkLabel(work.state,lang);
 const hint=compact&&work.state.startsWith('assistance')?t('AI继续回复，需要人工支持','AI continues replying; staff support needed','AI tetap membalas; perlu bantuan staf'):compact&&work.state==='waiting_human'?t('等待人工接手，AI已暂停','Waiting for staff; AI paused','Menunggu staf; AI dijeda'):owner?label+' · '+owner:label;
 const iconOnly=compact&&['automatic','assistance','assistance_blocked','waiting_human','mine_waiting','mine_replied'].includes(work.state);
 return <>{compact&&work.state.startsWith('assistance')&&<ReceptionHint onInspect={onInspect} label={aiLabel} tone="ai"><Bot size={16} aria-hidden="true"/></ReceptionHint>}{compact&&work.state==='waiting_human'&&waitingAction?waitingAction:iconOnly?<ReceptionHint onInspect={onInspect} label={label} explanation={hint} tone={work.state==='automatic'?'ai':work.tone}><Icon size={16} aria-hidden="true"/></ReceptionHint>:<span className="admin-status reception-work-badge" data-tone={work.tone} data-emphasis={work.rank===1||undefined} title={hint}><Icon size={16} aria-hidden="true"/>{label}</span>}{timed&&<time className="reception-work-time" data-overdue={expired||undefined} title={expired?t('从本次待处理开始累计；接手不重置','Elapsed since this work began; takeover never resets it','Sejak tugas ini dimulai; pengambilalihan tidak mengulang waktu'):t('现有响应目标；不是自动关闭期限','Existing response target; not an automatic closing deadline','Target respons; bukan batas penutupan otomatis')}><Clock size={11}/>{remaining!==null&&!expired?t('剩余 ','Due in ','Sisa ')+receptionDuration(remaining):t('已等 ','Waiting ','Menunggu ')+receptionDuration(elapsed)}</time>}</>;
}
