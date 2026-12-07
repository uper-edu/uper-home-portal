import {useEffect,useRef,useState} from 'react';

/** One stream per visible page. Background pages reconnect and reconcile on return. */
export function useReceptionUpdates(onChange:(keys:string[])=>void,onReconcile:()=>void){
  const callbacks=useRef({onChange,onReconcile});callbacks.current={onChange,onReconcile};
  const [connected,setConnected]=useState(false);
  useEffect(()=>{
    let stream:EventSource|undefined,stopped=false,lastSync=Date.now(),batch:ReturnType<typeof setTimeout>|undefined;
    const changed=new Set<string>();
    const reconcile=()=>{lastSync=Date.now();callbacks.current.onReconcile();};
    const close=()=>{stream?.close();stream=undefined;setConnected(false);if(batch)clearTimeout(batch);batch=undefined;changed.clear();};
    const connect=()=>{
      if(stopped||document.hidden||stream)return;
      if(typeof EventSource==='undefined')return;
      stream=new EventSource('/api/crm/reception/events');
      stream.onopen=()=>{if(stopped)return;setConnected(true);reconcile();};
      stream.addEventListener('change',event=>{
        try{const value=JSON.parse((event as MessageEvent).data);if(!['web','whatsapp'].includes(value.channel)||typeof value.id!=='string'||value.id.length>191)return;changed.add(value.channel+'/'+value.id);}catch{return;}
        if(!batch)batch=setTimeout(()=>{batch=undefined;const keys=[...changed];changed.clear();callbacks.current.onChange(keys);},120);
      });
      stream.addEventListener('auth-expired',()=>{close();callbacks.current.onReconcile();});
      stream.onerror=()=>{setConnected(false);};
    };
    const visibility=()=>{if(document.hidden)close();else{reconcile();connect();}};
    const online=()=>{close();if(!document.hidden){reconcile();connect();}};
    connect();
    // A low-frequency safety check covers missed process-local invalidations,
    // permission changes and transient transport failures. Never replay writes.
    const safety=setInterval(()=>{if(!document.hidden&&Date.now()-lastSync>=60000)reconcile();},15000);
    document.addEventListener('visibilitychange',visibility);window.addEventListener('online',online);
    return()=>{stopped=true;close();clearInterval(safety);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('online',online);};
  },[]);
  return connected;
}
