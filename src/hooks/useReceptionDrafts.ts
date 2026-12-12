import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {crmInstant} from '../utils/crmOperatingTime';

// Keep the existing per-account session format. Coalesce keystrokes but synchronously
// flush on blur, thread switch, unmount, page hide and before leaving the workspace.
export function useReceptionDrafts(actorId:string,selected:string,onDirty:(v:boolean)=>void){
 const key='reception-drafts:'+actorId;
 const [drafts,setDrafts]=useState<Record<string,string>>(()=>{
   try{const saved=JSON.parse(sessionStorage.getItem(key)??'{}');return Object.fromEntries(Object.entries(saved).filter(([,v])=>typeof v==='string')) as Record<string,string>}catch{return {}}
 });
 const change=useRef(onDirty);change.current=onDirty;
 const latest=useRef(drafts),pending=useRef(false);
 const flush=useCallback(()=>{
   if(!pending.current)return;
   try{sessionStorage.setItem(key,JSON.stringify(latest.current));pending.current=false}catch{/* Keep the in-memory draft and unload protection. */}
 },[key]);
 const dirty=Object.values(drafts).some(v=>v.trim());
 useEffect(()=>{change.current(dirty)},[dirty]);
 useLayoutEffect(()=>{
   if(latest.current===drafts)return;
   latest.current=drafts;pending.current=true;
   const timer=setTimeout(flush,250);return()=>clearTimeout(timer);
 },[drafts,flush]);
 useLayoutEffect(()=>()=>flush(),[selected,flush]);
 useEffect(()=>{
   const protect=(e:BeforeUnloadEvent)=>{flush();if(Object.values(latest.current).some(v=>v.trim()))e.preventDefault()};
   document.addEventListener('focusout',flush);document.addEventListener('visibilitychange',flush);
   window.addEventListener('pagehide',flush);window.addEventListener('beforeunload',protect);
   return()=>{change.current(false);document.removeEventListener('focusout',flush);document.removeEventListener('visibilitychange',flush);
     window.removeEventListener('pagehide',flush);window.removeEventListener('beforeunload',protect)};
 },[flush]);
 return [drafts,setDrafts] as const;
}

// Only re-evaluate the workbench at an actual window / presence / billing boundary.
// Tick labels have their own clock and never invalidate the full transcript.
export function useReceptionDeadline(detail:any){
 const [,tick]=useState(0),now=Date.now(),thread=detail?.thread;
 const at=(v?:string)=>crmInstant(v)?.getTime()??0;
 const next=Math.min(new Date(now).setHours(24,0,0,0),...[
   at(thread?.lastSeenAt)+20000,at(thread?.lastInboundAt)+86400000,at(thread?.freeEntryWindow?.expiresAt),
   ...(detail?.billing?.previews??[]).map((p:any)=>at(p.expiresAt))
 ].filter(x=>x>now));
 useEffect(()=>{const id=setTimeout(()=>tick(n=>n+1),Math.max(0,next-Date.now())+5);return()=>clearTimeout(id)},[next]);
 return now;
}
