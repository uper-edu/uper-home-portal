import {reportRequestFailure} from '../services/clientDiagnostics';
import{useEffect,useRef,useState}from'react';
import{receptionPresenceHeartbeatMs,type ReceptionPresenceSnapshot}from'../utils/receptionPresence';

export function useReceptionPresence(actorId:string,version:number){
 const [snapshot,setSnapshot]=useState<ReceptionPresenceSnapshot>(),[connected,setConnected]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const command=useRef<((action:'refresh'|'availability',available?:boolean)=>Promise<void>)|undefined>(undefined),state=useRef(snapshot);state.current=snapshot;
 useEffect(()=>{
  let disposed=false,id=crypto.randomUUID(),sequence=0,issued=0,applied=0,eligible:boolean|undefined,released=false,registered=false;
  setSnapshot(undefined);setConnected(false);setError('');
  const send=async(action:'refresh'|'heartbeat'|'availability',available?:boolean)=>{
   const serial=++issued,body=action==='refresh'?undefined:{connectionId:id,sequence:++sequence,action,...(action==='availability'?{available,revision:state.current?.self.revision??0}:{})};
   try{
    const response=await fetch('/api/crm/reception/presence',{method:body?'POST':'GET',cache:'no-store',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
    const value=await response.json();if(disposed||serial<applied)return;applied=serial;
    if(!response.ok)throw Object.assign(Error(value.error||'reception_presence_unavailable'),{status:response.status});
    eligible=value.self.eligible;
    if(action==='refresh'&&eligible&&!released&&(!registered||!value.self.online))return send('heartbeat');
    if(action==='heartbeat')registered=true;
    state.current=value;setSnapshot(value);setConnected(true);setError('');
   }catch(e){reportRequestFailure(e);if(!disposed&&serial>=applied){applied=serial;setConnected(false);setError((e as Error).message);if([401,403].includes((e as any).status)){setSnapshot(undefined);eligible=undefined;}}}
  };
  command.current=async(action,available)=>{
   if(action==='availability'){setBusy(true);try{await send(action,available);}finally{if(!disposed)setBusy(false);}}
   else if(!released)await send(eligible===true?'heartbeat':'refresh');
  };
  const beat=()=>{if(!released)void send(eligible===true?'heartbeat':'refresh');};
  const release=()=>{
   if(released||eligible===false)return;released=true;
   const body=JSON.stringify({connectionId:id,sequence:++sequence,action:'leave'});
   void fetch('/api/crm/reception/presence',{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:true}).catch(()=>{});
  };
  const visible=()=>{if(!document.hidden)beat();},offline=()=>setConnected(false);
  const restore=(event:PageTransitionEvent)=>{if(event.persisted){id=crypto.randomUUID();sequence=0;released=false;registered=false;void send('refresh');}};
  void send('refresh');
  const timer=setInterval(beat,receptionPresenceHeartbeatMs);
  window.addEventListener('online',beat);window.addEventListener('offline',offline);window.addEventListener('pagehide',release);window.addEventListener('pageshow',restore);document.addEventListener('visibilitychange',visible);
  return()=>{disposed=true;command.current=undefined;clearInterval(timer);window.removeEventListener('online',beat);window.removeEventListener('offline',offline);window.removeEventListener('pagehide',release);window.removeEventListener('pageshow',restore);document.removeEventListener('visibilitychange',visible);release();};
 },[actorId]);
 useEffect(()=>{if(version)void command.current?.('refresh');},[version]);
 return{snapshot,connected,busy,error,retry:()=>command.current?.('refresh'),setAvailable:(value:boolean)=>command.current?.('availability',value)};
}

export type ReceptionPresenceController=ReturnType<typeof useReceptionPresence>;
