import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {CrmLeadRecord} from '../../types/crmLead';
import type {CrmLanguage} from '../../utils/crmLanguage';
import {crmError} from '../../utils/crmLanguage';
import {customerConversationSelection,customerConversationMessage,mergeCustomerConversationMessages} from '../../utils/customerConversations';
import type {ConversationMessage,ConversationRecord,ConversationTask} from '../../utils/crmConversations';
import {bridgeReceptionHistory} from '../../utils/receptionHistory';
import {useReceptionUpdates} from '../../hooks/useReceptionUpdates';
import {CrmConversationTimeline} from './CrmConversationTimeline';
import {AdminPageAction} from '../admin/AdminPageAction';
import {RefreshCw} from 'lucide-react';
type Page={key:string;leadId:string;customerId:string;messages:ConversationMessage[];hasOlder:boolean;nextBefore:string|null};
type Context={conversationId?:string;messageId?:string;requestId?:string};
/** Read-only customer view: never generate, claim, acknowledge delivery or send. */
export function CrmCustomerConversationHistory({lead,lang,timezone,isLight,onOpenTask,conversationContext}:{lead:CrmLeadRecord;lang:CrmLanguage;timezone:string;isLight:boolean;onOpenTask:(id:string,message:ConversationMessage)=>void;conversationContext?:Context}){
 const t=(zh:string,en:string,id:string)=>lang==='zh'?zh:lang==='id'?id:en;
 const [index,setIndex]=useState<{leadId:string;customerId:string;conversations:ConversationRecord[];tasks:ConversationTask[]}>(),[selected,setSelected]=useState(''),[page,setPage]=useState<Page>(),[error,setError]=useState(''),[pageError,setPageError]=useState(''),[loading,setLoading]=useState(false),[olderBusy,setOlderBusy]=useState(false),[revision,setRevision]=useState(0);
 const root=useRef<HTMLDivElement>(null),cache=useRef(new Map<string,Page>()),scope=useRef(lead.id),customerScope=useRef(''),selection=useRef(selected),generation=useRef(0),contextApplied=useRef(''),anchor=useRef<{node:HTMLElement;top:number;height:number}|undefined>(undefined);
 selection.current=selected;
 if(scope.current!==lead.id){scope.current=lead.id;cache.current.clear();generation.current++;}
 const refresh=()=>setRevision(v=>v+1);
 useReceptionUpdates(()=>refresh(),refresh);
 const base='/api/crm/leads/'+encodeURIComponent(lead.id)+'/conversation-history';
 const read=async(url:string,signal?:AbortSignal)=>{const r=await fetch(url,{signal,cache:'no-store'}),data=await r.json();if(!r.ok)throw Object.assign(Error(data.error||String(r.status)),{status:r.status});return data;};
 useEffect(()=>{
  const controller=new AbortController(),id=lead.id;setError('');
  Promise.all([read(base,controller.signal),read('/api/crm/leads/'+encodeURIComponent(id)+'/tasks',controller.signal)]).then(([list,tasks])=>{
   if(controller.signal.aborted)return;
   const customerKey=id+':'+list.customerId;
   if(customerScope.current!==customerKey){cache.current.clear();setPage(undefined);generation.current++;customerScope.current=customerKey;}
   const visible=new Set(list.conversations.map((r:ConversationRecord)=>r.id));for(const key of cache.current.keys())if(!visible.has(key))cache.current.delete(key);
   setIndex({leadId:id,customerId:list.customerId,conversations:list.conversations,tasks});
   const contextKey=id+':'+(conversationContext?.conversationId??'');
   const changedContext=contextApplied.current!==contextKey;contextApplied.current=contextKey;
   setSelected(current=>customerConversationSelection(list.conversations,changedContext||!current?conversationContext:undefined,current));
  }).catch(e=>{if(!controller.signal.aborted){setError(e.message);setIndex(undefined);setPage(undefined);cache.current.clear();}});
  return()=>controller.abort();
 },[lead.id,revision,lead.updatedAt,lead.attention?.latest?.at,conversationContext?.conversationId]);
 const record=index?.leadId===lead.id?index.conversations.find(r=>r.id===selected):undefined;
 const historyUrl=record?base+'/'+record.channel+'/'+encodeURIComponent(record.conversationId!):'';
 useEffect(()=>{
  if(!record)return;
  const controller=new AbortController(),token=++generation.current,id=lead.id,key=record.id;
  setLoading(true);setPageError('');setOlderBusy(false);
  const active=()=>!controller.signal.aborted&&generation.current===token&&scope.current===id&&selection.current===key;
  const scoped=async(url:string)=>{const data=await read(url,controller.signal);if(data.customerId!==index?.customerId)throw Object.assign(Error('reception_not_found'),{status:404});return data;};
  const more=(cursor:string)=>scoped(historyUrl+'?before='+encodeURIComponent(cursor));
  (async()=>{
   const latest=await scoped(historyUrl),previous=cache.current.get(key);
   let messages:ConversationMessage[],hasOlder=latest.hasOlder,nextBefore=latest.nextBefore;
   if(previous?.leadId===id){const bridged=await bridgeReceptionHistory(previous.messages.map(m=>({id:m.id,direction:m.direction})),latest,more,active);messages=mergeCustomerConversationMessages(previous.messages,bridged.map(m=>customerConversationMessage(m,record)));hasOlder=previous.hasOlder;nextBefore=previous.nextBefore;}
   else messages=latest.messages.map((m:any)=>customerConversationMessage(m,record));
   const target=conversationContext,found=()=>!target?.messageId&&!target?.requestId||messages.some(m=>target.messageId?m.id===target.messageId:m.role==='user'&&m.request_id===target.requestId);
   const visited=new Set<string>();
   while(!found()&&nextBefore&&active()){
    if(visited.has(nextBefore))throw Error('reception_history_cursor_repeated');visited.add(nextBefore);
    const earlier=await more(nextBefore);messages=mergeCustomerConversationMessages(earlier.messages.map((m:any)=>customerConversationMessage(m,record)),messages);hasOlder=earlier.hasOlder;nextBefore=earlier.nextBefore;
   }
   if(active()){const value={leadId:id,customerId:latest.customerId,key,messages,hasOlder,nextBefore};cache.current.set(key,value);setPage(value);}
  })().catch(e=>{if(active()){setPageError(e.message);if([401,403,404].includes(e.status)){cache.current.clear();setPage(undefined);}}}).finally(()=>{if(active())setLoading(false);});
  return()=>controller.abort();
 },[lead.id,index?.customerId,record?.id,revision,conversationContext?.messageId,conversationContext?.requestId]);
 useLayoutEffect(()=>{const saved=anchor.current;if(saved){saved.node.scrollTop=saved.top+saved.node.scrollHeight-saved.height;anchor.current=undefined;}},[page]);
 const loadOlder=async()=>{
  if(!page||!record||!page.nextBefore||olderBusy||loading)return;
  const token=generation.current,key=record.id,id=lead.id;setOlderBusy(true);setPageError('');
  try{const earlier=await read(historyUrl+'?before='+encodeURIComponent(page.nextBefore));if(generation.current!==token||selection.current!==key||scope.current!==id)return;
   if(earlier.customerId!==page.customerId)throw Object.assign(Error('reception_not_found'),{status:404});
   const node=root.current?.closest<HTMLElement>('.crm-customer-panel-body');if(node)anchor.current={node,top:node.scrollTop,height:node.scrollHeight};
   const value={...page,messages:mergeCustomerConversationMessages(earlier.messages.map((m:any)=>customerConversationMessage(m,record)),page.messages),hasOlder:earlier.hasOlder,nextBefore:earlier.nextBefore};cache.current.set(key,value);setPage(value);
  }catch(e){if(generation.current===token){setPageError((e as Error).message);if([401,403,404].includes((e as any).status)){cache.current.clear();setPage(undefined);}}}finally{if(generation.current===token)setOlderBusy(false);}
 };
 const retry=<AdminPageAction icon={RefreshCw} label={t('重试','Retry','Coba lagi')} onClick={refresh}/>;
 if(error)return <div role="alert">{crmError(error,lang)} {retry}</div>;
 if(!index||index.leadId!==lead.id)return <p role="status">{t('正在加载对话…','Loading conversations…','Memuat percakapan…')}</p>;
 const current=page?.leadId===lead.id&&page.key===selected?page:undefined;
 return <div ref={root}><CrmConversationTimeline lead={lead} lang={lang} timezone={timezone} isLight={isLight} messages={current?.messages??[]} conversations={index.conversations} tasks={index.tasks} onOpenTask={onOpenTask} conversationContext={conversationContext}
 history={{selectedId:selected,onSelect:key=>{generation.current++;setSelected(key);setPageError('');},loading:loading||!!record&&!current&&!pageError,hasOlder:current?.hasOlder??false,olderBusy,onLoadOlder:()=>void loadOlder(),onRefresh:refresh,error:pageError?crmError(pageError,lang):''}}/></div>;
}
