export async function receptionRequest(url:string,body?:unknown,signal?:AbortSignal){
 const timeout=AbortSignal.timeout(25000);
 const response=await fetch(url,{method:body?'POST':'GET',cache:'no-store',
   headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,
   signal:signal?AbortSignal.any([signal,timeout]):timeout});
 if(!response.ok){
   const error=await response.json().catch(()=>({}));
   throw Object.assign(Error(error?.error||'reception_request_failed'),{status:response.status});
 }
 return response.json();
}

export function mergeTranscript(previous:any[],next:any[]){
 const byId=new Map(previous.map(m=>[m.direction+':'+m.id,m]));
 for(const m of next)byId.set(m.direction+':'+m.id,m);
 return [...byId.values()].sort((a,b)=>String(a.historyAt??a.created_at).localeCompare(String(b.historyAt??b.created_at))||String(a.historyKey??a.id).localeCompare(String(b.historyKey??b.id)));
}

// Bound bursts without dropping the trailing invalidation or delaying explicit actions.
export function scheduleReconciliation(run:(keys:Set<string>|null)=>Promise<void>,period=680){
 let timer:ReturnType<typeof setTimeout>|undefined,running=false,all=false,earliest=0;
 const pending=new Set<string>();
 function schedule(){
   if(timer||running||(!all&&!pending.size))return;
   timer=setTimeout(async()=>{
     timer=undefined;const keys=all?null:new Set(pending);all=false;pending.clear();
     running=true;earliest=Date.now()+period;
     try{await run(keys)}finally{running=false;schedule()}
   },Math.max(0,earliest-Date.now()));
 }
 return {
   change(keys:string[]){for(const key of keys)pending.add(key);schedule()},
   refresh(){all=true;earliest=0;schedule()},
   cancel(){clearTimeout(timer);timer=undefined;pending.clear();all=false;earliest=0}
 };
}
