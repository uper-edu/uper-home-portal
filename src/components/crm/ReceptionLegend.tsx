import {forwardRef,useImperativeHandle,useState} from 'react';
import {Ban,Bot,ChevronDown,CircleHelp,Clock,Globe,HandHelping,Headset,LockKeyhole,MessageCircle,TriangleAlert,Users,X} from 'lucide-react';
import type {CrmLanguage} from '../../utils/crmLanguage';
import type {ReceptionWorkState} from '../../utils/receptionWork';
import {SocialProfileIcon} from '../SocialProfileIcon';
import {useReceptionPopover} from './useReceptionPopover';

export interface ReceptionLegendHandle {inspect:(source:HTMLButtonElement,state:ReceptionWorkState)=>void}

export const ReceptionLegend=forwardRef<ReceptionLegendHandle,{lang:CrmLanguage}>(function ReceptionLegend({lang},ref){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const pop=useReceptionPopover();
 const [highlight,setHighlight]=useState('');
 const title=t('图标说明','Icon guide','Panduan ikon');
 const entries=[
  {key:'waiting_human',icon:Headset,tone:'danger',name:t('等待人工接手','Waiting for staff','Menunggu staf'),help:t('AI 已暂停。有接待权限时，点击列表里的红色耳机即可接手。','AI is paused. If allowed, click the red headset in the list to take over.','AI dijeda. Jika diizinkan, klik headset merah di daftar untuk mengambil alih.')},
  {key:'assistance',icon:HandHelping,tone:'warning',name:t('AI 在岗，需人工支持','AI needs staff support','AI perlu bantuan staf'),help:t('AI 仍在回复，请帮忙核实客户的问题。','AI is still replying. Check the customer’s question.','AI masih membalas. Mohon periksa pertanyaan pelanggan.')},
  {key:'mine',icon:MessageCircle,tone:'info',name:t('我处理中','Handling by me','Sedang saya tangani'),help:t('你已接手，请查看最近来信是否需要回复。','You took over. Check if the last message needs a reply.','Anda sudah mengambil alih. Periksa apakah pesan terbaru perlu dibalas.')},
  {key:'automatic',icon:Bot,tone:'ai',name:t('AI 自动回复','AI replies','Balasan AI'),help:t('暂时无需人工介入。','No staff action needed right now.','Belum perlu tindakan staf.')},
  {key:'colleague',icon:LockKeyhole,tone:'muted',name:t('同事接待中','With a colleague','Ditangani rekan'),help:t('你可以查看会话，由接手的同事回复。','You can read the conversation. The assigned colleague replies.','Anda dapat membaca percakapan. Rekan yang mengambil alih akan membalas.')},
  {key:'paused',icon:TriangleAlert,tone:'danger',name:t('自动回复暂停','AI paused','AI dijeda'),help:t('先查看暂停原因，再决定如何处理。','Check the reason before acting.','Periksa alasannya sebelum bertindak.')},
  {key:'unknown',icon:TriangleAlert,tone:'warning',name:t('发送结果待确认','Delivery unknown','Status pengiriman belum pasti'),help:t('先核对发送记录，避免重复发送。','Check delivery records to avoid sending twice.','Periksa catatan pengiriman agar pesan tidak terkirim dua kali.')},
  {key:'stopped',icon:Ban,tone:'danger',name:t('停止联系','Contact stopped','Kontak dihentikan'),help:t('客户已要求停联，请遵守当前渠道的联系限制。','Respect the customer’s contact restrictions on this channel.','Patuhi permintaan pelanggan untuk menghentikan kontak di kanal ini.')}
 ];
 useImperativeHandle(ref,()=>({inspect(source,state){
   const node=pop.panel.current;if(!node)return;
   const key=state.startsWith('mine_')?'mine':state.startsWith('assistance')?'assistance':state;
   pop.anchor.current=source;
   setHighlight(key);
   if(!node.matches(':popover-open'))node.showPopover();
   pop.place();
   node.querySelector('button')?.focus({preventScroll:true});
 }}));
 function rows(items:typeof entries){
   return items.map(({key,icon:Icon,tone,name,help})=><li key={key} data-highlight={highlight===key||undefined}>
     <span className="reception-legend-icons">{key==='assistance'&&<Bot size={16} className="admin-status" data-tone="ai"/>}<Icon size={16} className="admin-status" data-tone={tone}/></span>
     <div><strong>{name}</strong><p>{help}</p></div>
   </li>);
 }
 return <>
  <button type="button" className="reception-icon-tool" popoverTarget={pop.id} ref={pop.trigger} aria-expanded={pop.open} aria-haspopup="dialog" aria-label={title} data-hint={title} onClick={()=>{pop.anchor.current=null;setHighlight('')}}><CircleHelp size={16}/>{title}</button>
  <div ref={pop.panel} id={pop.id} popover="auto" className="reception-float reception-legend" role="dialog" aria-labelledby={pop.id+'-title'} onToggle={pop.onToggle}
    onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();pop.close()}}}>
   <header><h3 id={pop.id+'-title'}>{title}</h3><button type="button" data-initial-focus aria-label={t('关闭图标说明','Close icon guide','Tutup panduan ikon')} onClick={pop.close}><X size={16}/></button></header>
   <ul>{rows(entries.slice(0,4))}</ul>
   <div className="reception-legend-owner"><Users size={15}/>{t('接手只切换会话接待人，客户负责人不变。','Taking over a conversation keeps the same customer owner.','Mengambil alih percakapan tidak mengubah penanggung jawab pelanggan.')}</div>
   <section>
    <h4>{t('列表标记','List markers','Penanda daftar')}</h4>
    <div><span><Clock size={15}/></span>{t('“剩余”指距响应目标的时间，红色表示已超时。','Remaining time is for the response target. Red means overdue.','Sisa waktu mengacu pada target respons. Merah berarti terlambat.')}</div>
    <div><span><i className="reception-unread">{t('未读','Unread','Baru')}</i></span>{t('未读仅表示你尚未阅读，不表示客户在线或等待回复。','Unread does not mean online or waiting for a reply.','Belum dibaca bukan berarti online atau menunggu balasan.')}</div>
    <div><span>+1</span>{t('这位客户还在另一个渠道咨询过。','This customer also used another channel.','Pelanggan ini juga bertanya di kanal lain.')}</div>
    <div><span><SocialProfileIcon platform="whatsapp"/><Globe size={15}/></span>{t('分别代表 WhatsApp 和官网 Chat。','WhatsApp and website Chat, respectively.','WhatsApp dan Chat situs web.')}</div>
   </section>
   <details><summary>{t('其他接待状态','Other statuses','Status lainnya')}<ChevronDown size={14}/></summary><ul>{rows(entries.slice(4))}</ul></details>
  </div>
 </>;
});
