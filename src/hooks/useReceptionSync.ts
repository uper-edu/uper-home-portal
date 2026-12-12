import {useCallback,useEffect,useLayoutEffect,useRef,useState,type RefObject} from 'react';
import {useReceptionUpdates} from './useReceptionUpdates';
import {bridgeReceptionHistory} from '../utils/receptionHistory';
import {scheduleReconciliation,mergeTranscript,receptionRequest} from '../utils/receptionRefresh';

const base='/api/crm/reception';
const revoked=(e:any)=>[401,403,404,410].includes(e?.status);

export function useReceptionSync(actorId:string,query:string,selected:string,selectedRef:RefObject<string>,onPresence:()=>void){
 const [list,setList]=useState<any>(),[raw,setRaw]=useState<any>();
 const [listError,setListError]=useState(''),[failed,setFailed]=useState(false);
 const [loading,setLoading]=useState(true),[listUpdating,setListUpdating]=useState(false),[detailLoading,setDetailLoading]=useState(!!selected);
 const [lastSuccess,setLastSuccess]=useState<number>();
 const [connectionLost,setConnectionLost]=useState(!navigator.onLine);
 const detail=raw?.thread&&raw.thread.channel+'/'+raw.thread.id===selected?raw:undefined;
 const detailRef=useRef(detail);detailRef.current=detail;
 const listJob=useRef<AbortController|null>(null),threadJob=useRef<AbortController|null>(null);
 const revokedSession=useRef(false);
 const forget=useCallback((all=false)=>{
   threadJob.current?.abort();setRaw(undefined);setLastSuccess(undefined);setDetailLoading(false);setFailed(true);
   if(all){listJob.current?.abort();setList(undefined);setListUpdating(false);setLoading(false);setListError('access_denied')}
 },[]);
 const load=useCallback(async()=>{
   if(revokedSession.current)return;
   listJob.current?.abort();
   const controller=new AbortController();listJob.current=controller;
   setListUpdating(true);
   try{
     const data=await receptionRequest(base+'?'+query,undefined,controller.signal);
     if(controller.signal.aborted)return;
     if(data.actorId&&data.actorId!==actorId){revokedSession.current=true;forget(true);return}
     setList(data);setListError('');if(!selectedRef.current&&navigator.onLine)setConnectionLost(false);
   }catch(error){
     if(controller.signal.aborted)return;
     if(revoked(error)){if((error as any).status===401)revokedSession.current=true;forget(true);}
     else setListError((error as Error).message);
   }finally{if(!controller.signal.aborted){setLoading(false);setListUpdating(false)}}
 },[query,forget,actorId,selectedRef]);
 const read=useCallback(async(key:string)=>{
   if(!key||key!==selectedRef.current||revokedSession.current)return;
   threadJob.current?.abort();
   const controller=new AbortController();threadJob.current=controller;
   const current=()=>!controller.signal.aborted&&key===selectedRef.current;
   try{
     const data=await receptionRequest(base+'/'+key+'?view=conversation',undefined,controller.signal);
     if(!current())return;
     if(data.actorId&&data.actorId!==actorId){revokedSession.current=true;forget(true);return}
     if(data.thread?.channel+'/'+data.thread?.id!==key)throw Error('reception_thread_mismatch');
     const previous=detailRef.current;
     if(previous?.historyExpanded&&previous.thread.channel+'/'+previous.thread.id===key){
       data.messages=await bridgeReceptionHistory(previous.messages,data,cursor=>receptionRequest(base+'/'+key+'/history?before='+encodeURIComponent(cursor),undefined,controller.signal),current);
     }
     if(!current())return;
     setRaw((old:any)=>old?.historyExpanded&&old.thread.channel+'/'+old.thread.id===key?{
       ...data,historyExpanded:true,messages:mergeTranscript(old.messages,data.messages),hasOlder:old.hasOlder,nextBefore:old.nextBefore
     }:data);
     setLastSuccess(Date.now());setFailed(false);
     if(navigator.onLine)setConnectionLost(false);
   }catch(error){
     if(!current())return;
     if(revoked(error)){if((error as any).status===401)revokedSession.current=true;forget(true);if(!revokedSession.current)void loadRef.current()}
     else setFailed(true);
   }finally{if(current())setDetailLoading(false)}
 },[actorId,forget,selectedRef]);
 const loadRef=useRef(load);loadRef.current=load;
 const [schedule]=useState(()=>scheduleReconciliation(async(keys)=>{
   const key=selectedRef.current;
   await Promise.all([loadRef.current(),(!keys||keys.has(key))&&read(key)]);
 }));
 // On the initial mount wait briefly for the stream handshake, with a bounded
 // fallback for slow or unsupported streams. Reconnects always reconcile.
 const [started,start]=useState(typeof EventSource==='undefined');
 const ready=useRef(false);
 useEffect(()=>{if(!started){const timer=setTimeout(()=>start(true),240);return()=>clearTimeout(timer)}},[started]);
 const live=useReceptionUpdates(keys=>schedule.change(keys),()=>{
   if(!ready.current&&!started){ready.current=true;start(true);return}
   ready.current=true;schedule.refresh();
 },onPresence,actorId,()=>{
   revokedSession.current=true;forget(true);
 });
 useEffect(()=>{
   if(!started)return;
   void load();return()=>listJob.current?.abort();
 },[load,started]);
 useLayoutEffect(()=>{
   setRaw(undefined);setFailed(false);setLastSuccess(undefined);setDetailLoading(!!selected);
   if(started&&selected)void read(selected);
   return()=>threadJob.current?.abort();
 },[selected,read,started]);
 useEffect(()=>{
   const offline=()=>setConnectionLost(true);
   window.addEventListener('offline',offline);
   return()=>{schedule.cancel();window.removeEventListener('offline',offline)};
 },[schedule]);
 const wasLive=useRef(false);
 useEffect(()=>{
   if(!live&&wasLive.current)setConnectionLost(true);
   if(live)wasLive.current=true;
 },[live]);
 const stale=failed||connectionLost||!!listError;
 useEffect(()=>{
   if(!stale||!detail)return;
   const timeout=setTimeout(()=>forget(true),120000);
   return()=>clearTimeout(timeout);
 },[stale,!!detail,forget]);
 const retry=useCallback(async()=>{if(revokedSession.current){window.location.reload();return}schedule.cancel();await Promise.all([loadRef.current(),read(selectedRef.current)])},[schedule,read,selectedRef]);
 return {list,setList,listError,loading,listUpdating,detail,detailRef,setDetail:setRaw,detailLoading,read,load,live,forget,retry,
   stale,failed,lastSuccess};
}

export function useVisibleReceipt(messages:RefObject<HTMLDivElement|null>,selected:string,detail:any,enabled:boolean,pane:string,onSaved:(id:string)=>void,onDenied:()=>void){
 const last=detail?.messages?.findLast((m:any)=>m.direction==='in'&&m.kind!=='reaction')?.id;
 const pending=useRef(new Set<string>());
 const sent=useRef(new Map<string,string>()),saved=useRef(onSaved),denied=useRef(onDenied);
 saved.current=onSaved;denied.current=onDenied;
 useEffect(()=>{
   const root=messages.current;
   if(!root||!enabled||!last||sent.current.get(selected)===last)return;
   const target=root.querySelector<HTMLElement>('[data-direction="in"][data-message-id="'+CSS.escape(last)+'"]');
   if(!target)return;

   let timer:ReturnType<typeof setTimeout>|undefined,inFlight=false,active=true;
   const visible=()=>{
     if(!active||document.hidden||!document.hasFocus()||!target.isConnected||!root.clientHeight)return false;
     const r=target.getBoundingClientRect(),box=root.getBoundingClientRect();
     const top=Math.max(box.top,r.top,0),bottom=Math.min(box.bottom,r.bottom,window.innerHeight);
     if(bottom-top<Math.min(r.height,32)||!r.width||!r.height)return false;
     return target.contains(document.elementFromPoint((r.left+r.right)/2,(top+bottom)/2));
   };
   async function acknowledge(){
     timer=undefined;if(inFlight||!visible()||sent.current.get(selected)===last)return;
     const key=selected+"/"+last;if(pending.current.has(key))return;
     inFlight=true;pending.current.add(key);
     try{
       const result=await receptionRequest(base+'/'+selected+'/read',{messageId:last,actorId:detail.actorId});
       if(result.saved){sent.current.set(selected,last);if(active)saved.current(last)}
     }catch(error){if(active&&revoked(error))denied.current()}
     finally{inFlight=false;pending.current.delete(key)}
   }
   const check=()=>{
     if(timer)clearTimeout(timer);
     if(visible()&&!inFlight&&sent.current.get(selected)!==last)timer=setTimeout(acknowledge,240);
   };
   const observer=new IntersectionObserver(check,{root,threshold:[0,.1,.5,1]});
   observer.observe(target);
   root.addEventListener('scroll',check);
   window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);document.addEventListener('toggle',check,true);
   check();
   return()=>{active=false;observer.disconnect();clearTimeout(timer);root.removeEventListener('scroll',check);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);document.removeEventListener('toggle',check,true)};
 },[selected,last,enabled,pane,messages,detail?.historyExpanded]);
}
