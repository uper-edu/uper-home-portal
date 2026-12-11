import{useEffect,useRef,useState}from'react';
import{receptionStream}from'../utils/receptionStream';

/** Visible workbenches share one live connection per account; background pages reconcile on return. */
export function useReceptionUpdates(onChange:(keys:string[])=>void,onReconcile:()=>void,onPresenceChange?:()=>void,actorId='current'){
 const callbacks=useRef({onChange,onReconcile,onPresenceChange});callbacks.current={onChange,onReconcile,onPresenceChange};
 const[connected,setConnected]=useState(false);
 useEffect(()=>{
  let lastSync=Date.now(),batch:ReturnType<typeof setTimeout>|undefined;const changed=new Set<string>();
  const reconcile=()=>{lastSync=Date.now();callbacks.current.onReconcile();};
  if(typeof EventSource==='undefined')return;
  const transport=receptionStream({identity:actorId,source:()=>new EventSource('/api/crm/reception/events'),
   ...(typeof BroadcastChannel!=='undefined'&&navigator.locks?{channel:()=>new BroadcastChannel('uper-reception-stream:'+actorId),lock:(name:string,signal:AbortSignal,held:()=>Promise<void>)=>navigator.locks.request(name,{signal},held)}:{}),
   onConnection:setConnected,onReady:reconcile,onAuthExpired:()=>callbacks.current.onReconcile(),onPresence:()=>callbacks.current.onPresenceChange?.(),
   onChange:value=>{changed.add(value.channel+'/'+value.id);if(!batch)batch=setTimeout(()=>{batch=undefined;const keys=[...changed];changed.clear();callbacks.current.onChange(keys);},120);}
  });
  const visibility=()=>{if(document.hidden)transport.deactivate();else{reconcile();transport.activate();}};
  const online=()=>{if(!document.hidden){reconcile();transport.reconnect();}};
  if(!document.hidden)transport.activate();
  // Safety reconciliation covers missed process-local invalidations and permission changes.
  const safety=setInterval(()=>{if(!document.hidden&&Date.now()-lastSync>=60000)reconcile();},15000);
  document.addEventListener('visibilitychange',visibility);window.addEventListener('online',online);
  return()=>{transport.close();if(batch)clearTimeout(batch);clearInterval(safety);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('online',online);};
 },[actorId]);
 return connected;
}
