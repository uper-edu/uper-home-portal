import {useReceptionPopover} from './useReceptionPopover';
import {useState,type ReactNode} from 'react';
import {Ellipsis,ChartNoAxesCombined,Inbox,ArrowLeft, ChevronDown, Coins, ExternalLink, HandHelping, Headset, MessageCircle, RefreshCw} from 'lucide-react';
import {AdminRefreshAction} from '../admin/AdminRefreshAction';
import type {CrmLanguage} from '../../utils/crmLanguage';
import type {ReceptionPresenceController} from '../../hooks/useReceptionPresence';
import {receptionWorkspaceUrl} from '../../utils/receptionNavigation';
import {ReceptionAvailability} from './ReceptionAvailability';
import {ReceptionPresence} from './ReceptionPresence';

type Props={
 actorId:string; lang:CrmLanguage; isLight:boolean; standalone:boolean;
 presence:ReceptionPresenceController; mobileTools?:ReactNode;guide?:ReactNode;counts?:{all?:number;pending:number;waiting:number;mine:number;assistance:number};
 filter:string; onQueue:(queue:string)=>void; onWaiting:()=>void;
 follow:boolean; followLabel:string; followDescription:string; onFollow:()=>void;
 onBilling?():void; live:boolean; onRefresh:()=>Promise<void>;
};

function LiveUpdates({lang,live,onRefresh}:Pick<Props,'lang'|'live'|'onRefresh'>){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const {id,panel,trigger,open,onToggle}=useReceptionPopover('end');
 const [busy,setBusy]=useState(false);
 const refreshLabel=t('手动刷新','Refresh now','Segarkan sekarang');
 const detail=t('收到新消息时，列表和当前会话会自动更新。','The list and current conversation update as new messages arrive.','Daftar dan percakapan saat ini diperbarui saat pesan baru masuk.');
 async function refresh(){
   if(busy)return;
   setBusy(true);
   try{await onRefresh()}finally{setBusy(false)}
 }
 if(!live)return <button type="button" className="reception-tool reception-reconnect" aria-busy={busy} aria-disabled={busy} onClick={refresh}
   title={t('自动更新正在重连。手动刷新会保留当前筛选。','Reconnecting. Refreshing keeps your filters.','Menyambungkan kembali. Filter tetap berlaku saat disegarkan.')}>
   <RefreshCw size={15} aria-hidden="true"/>{refreshLabel}<small>{t('正在重连','Reconnecting','Menyambungkan')}</small>
 </button>;
 return <div className="reception-live">
   <button ref={trigger} className="reception-tool" popoverTarget={id} aria-expanded={open} aria-haspopup="dialog" type="button" title={detail}>
     <span className="reception-online-dot"/>{t('实时更新','Live updates','Pembaruan langsung')}<ChevronDown size={14} aria-hidden="true"/>
   </button>
   <div ref={panel} id={id} popover="auto" role="dialog" className="reception-float reception-live-panel" aria-labelledby={id+'-heading'}
    onToggle={onToggle}>
     <h3 id={id+'-heading'}>{t('实时更新已连接','Live updates connected','Pembaruan langsung terhubung')}</h3>
     <p>{detail}</p>
     <AdminRefreshAction label={refreshLabel} loading={busy} onClick={refresh}/>
   </div>
 </div>;
}

export function ReceptionToolbar({mobileTools,guide,lang,isLight,actorId,standalone,presence,counts,filter,onQueue,onWaiting,follow,followLabel,followDescription,onFollow,onBilling,live,onRefresh}:Props){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const more=useReceptionPopover('end'),mobile=!!mobileTools;
 const queues=[
   {key:'all',count:counts?.all,label:t('全部','All','Semua'),Icon:Inbox,tone:'muted'},
   {key:'pending',count:counts?.pending,label:t('待处理','Pending','Perlu tindakan'),Icon:Headset,tone:'danger'},
   {key:'mine',count:counts?.mine,label:t(mobile?'处理中':'我处理中','Mine','Saya'),Icon:MessageCircle,tone:'info'},
   {key:'assistance',count:counts?.assistance,label:t(mobile?'需协助':'AI 需协助','AI needs help','Bantu AI'),Icon:HandHelping,tone:'warning'}
 ];
 const destination=standalone?t('返回 CRM','Back to CRM','Kembali ke CRM'):t('独立窗口','Open inbox','Buka kotak masuk');
 const tools=t('会话工具','Conversation tools','Alat percakapan');
 const roster=<ReceptionPresence actorId={actorId} lang={lang} isLight={isLight} presence={presence}/>;
 const followControl=<label className="admin-field reception-follow" data-on={follow||undefined} title={followDescription}>
         <input className="admin-switch" type="checkbox" role="switch" checked={follow} aria-label={t('跟随AI回复','Follow AI replies','Ikuti balasan AI')} aria-description={followDescription} onChange={onFollow}/>
         <span>{followLabel}</span>
       </label>;
 const monitor=<a className="reception-tool reception-monitor" href={'/monitor?lang='+lang} target="_blank" rel="noreferrer" title={t('咨询运营监控','Consultation monitor','Pemantauan konsultasi')}><ChartNoAxesCombined size={16}/>{t('运营监控','Monitor','Monitor')}</a>;
 const updates=<LiveUpdates lang={lang} live={live} onRefresh={onRefresh}/>;
 return <header className="reception-title">
   <div className="reception-brand">
     <h1>{t('客户会话','Conversations','Percakapan')}</h1>
     {!mobile&&roster}
   </div>
   <div className="reception-toolbar-groups">
     <div className="reception-queue-counts" role="group" aria-label={t('处理队列','Work queues','Antrean kerja')}>
       {queues.map(({key,count,label,Icon,tone})=><button key={key} type="button" className="admin-status" data-tone={tone} data-active={!!count||undefined} aria-pressed={filter===key}
         onClick={()=>onQueue(filter===key?'all':key)}>
         {!mobile&&key!=='all'&&<Icon size={16} aria-hidden="true"/>}{label}<strong>{count??'—'}</strong>
       </button>)}
     </div>
     {!mobile&&monitor}
     <div className="reception-title-actions" role="group" aria-label={t('我的工作状态','My work status','Status saya')}>
       <ReceptionAvailability actorId={actorId} lang={lang} presence={presence} waitingCount={counts?.waiting} onWaiting={onWaiting}/>
       {!mobile&&followControl}
     </div>
     {mobileTools}
     <div className="reception-tools" role="group" aria-label={tools}>
       {!mobile&&updates}
       <button type="button" className="reception-tool reception-more" ref={more.trigger} aria-label={tools} aria-haspopup="dialog" popoverTarget={more.id} aria-expanded={more.open}><Ellipsis size={18}/></button>
       <div ref={more.panel} id={more.id} popover="auto" role="dialog" className="reception-float reception-more-panel" onToggle={more.onToggle} aria-label={tools}>
         {mobile&&<>{roster}{followControl}{updates}{monitor}{guide}</>}
         {onBilling&&<button className="reception-tool" type="button" onClick={()=>{more.close();onBilling()}} title={t('查看 WhatsApp 消息用量和费用','WhatsApp usage and costs','Penggunaan dan biaya WhatsApp')}>
         <Coins size={16} aria-hidden="true"/>{t('用量与费用','Usage & costs','Penggunaan & biaya')}
       </button>}
       <a className="reception-tool" href={receptionWorkspaceUrl(location.href,!standalone)} target={standalone?undefined:'_blank'} rel={standalone?undefined:'noopener noreferrer'}
         title={standalone?destination:t('在独立窗口打开','Open in a separate tab','Buka di tab terpisah')}>
         {standalone?<ArrowLeft size={16} aria-hidden="true"/>:<ExternalLink size={16} aria-hidden="true"/>}{destination}
       </a>

       </div>
     </div>
   </div>
 </header>;
}
