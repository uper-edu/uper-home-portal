import {metaSourceHeader,metaRetentionMs,type MetaSource} from '../utils/metaConversions';
type RecordEntry={signature:string;captureId:string;observedAt:string;receipt?:string;scope?:string};
type Store={getItem:(key:string)=>string|null;setItem:(key:string,value:string)=>void};
type Options={storage:()=>Store|undefined;session:()=>Promise<{cacheScope:string}>;scope:()=>string;request:typeof fetch;uuid:()=>string;hash:(value:string)=>Promise<string>;clock?:()=>number;observed?:(source:MetaSource)=>void};
const storageKey='uper.marketing.capture.v1';
/** This cache contains opaque correlation IDs and digests, never raw clicks or contact details. */
export function createMarketingCapture(options:Options){
 const now=options.clock??Date.now,pending=new Map<string,Promise<void>>();let memory:RecordEntry[]=[];
 const read=()=>{
  try{const value=JSON.parse(options.storage()?.getItem(storageKey)??'null');if(value?.version===1&&Array.isArray(value.entries))memory=value.entries;}catch{/* keep the live cache */}
  memory=memory.filter(e=>/^[a-f0-9]{64}$/.test(e?.signature??'')&&/^[a-f0-9-]{36}$/.test(e.captureId??'')&&Number.isFinite(Date.parse(e.observedAt))&&Date.parse(e.observedAt)<=now()+60000&&now()-Date.parse(e.observedAt)<metaRetentionMs).slice(-64);
  return memory;
 };
 const save=(entry:RecordEntry)=>{
  memory=[...read().filter(e=>e.signature!==entry.signature),entry].slice(-64);
  try{options.storage()?.setItem(storageKey,JSON.stringify({version:1,entries:memory}));}catch{/* Source capture remains usable without storage. */}
 };
 async function capture(source:MetaSource,clicks:Record<string,string>,browserClick?:string){
  const signature=await options.hash(JSON.stringify([source.parameters,source.conflicts,clicks,browserClick??'']));
  const active=pending.get(signature);if(active)return active;
  const task=(async()=>{
   const previous=read().find(e=>e.signature===signature),entry=previous??{signature,captureId:options.uuid(),observedAt:source.observedAt??new Date(now()).toISOString()};
   const original={...source,observedAt:entry.observedAt};save(entry);options.observed?.(original);
   if(entry.receipt&&entry.scope&&entry.scope===options.scope())return;
   const session=await options.session();if(entry.receipt&&entry.scope===session.cacheScope)return;
   const response=await options.request('/api/portal/marketing/journey',{method:'POST',headers:{'Content-Type':'application/json','X-Visitor-Scope':session.cacheScope},body:JSON.stringify({captureId:entry.captureId,source:metaSourceHeader(original),clicks}),signal:AbortSignal.timeout(5000)});
   if(!response.ok)throw Error('marketing_capture_unconfirmed');
   const result=await response.json();if(options.scope()!==session.cacheScope)throw Error('marketing_visitor_changed');
   if(result.state!=='saved'||typeof result.receipt!=='string')throw Error('marketing_capture_unconfirmed');
   save({...entry,receipt:result.receipt,scope:session.cacheScope});
  })();
  pending.set(signature,task);try{await task;}finally{if(pending.get(signature)===task)pending.delete(signature);}
 }
 return {capture,pending:()=>Promise.allSettled([...pending.values()])};
}
