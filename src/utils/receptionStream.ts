type Change={channel:'web'|'whatsapp';id:string};
type Source=Pick<EventSource,'onopen'|'onerror'|'addEventListener'|'close'>;
type Channel={onmessage:((event:{data:any})=>void)|null;postMessage:(value:any)=>void;close:()=>void};
type Options={identity:string;source:()=>Source;channel?:()=>Channel;lock?:(name:string,signal:AbortSignal,held:()=>Promise<void>)=>Promise<unknown>;onConnection:(value:boolean)=>void;onReady:()=>void;onChange:(value:Change)=>void;onPresence:()=>void;onAuthExpired:()=>void};
/** One live SSE stream per account and browser origin. Only invalidation references are shared. */
export function receptionStream(options:Options){
 let active=false,closed=false,blocked=false,leader=false,connected=false,source:Source|undefined,wait:AbortController|undefined,release:(()=>void)|undefined;
 const channel=options.channel&&options.lock?options.channel():undefined;
 const emit=(value:any)=>{try{channel?.postMessage(value);}catch{/* A closing tab must still release its stream and lock. */}};
 const state=(value:boolean)=>{if(connected===value)return;connected=value;options.onConnection(value);if(value)options.onReady();};
 const change=(value:any)=>{if(value&&['web','whatsapp'].includes(value.channel)&&typeof value.id==='string'&&value.id.length<=191)options.onChange(value);};
 const stopSource=()=>{source?.close();source=undefined;state(false);};
 const expire=()=>{blocked=true;options.onAuthExpired();deactivate();};
 function open(){
  source=options.source();
  source.onopen=()=>{if(!active||closed)return;state(true);emit({type:'state',connected:true});};
  source.onerror=()=>{if(!active||closed)return;state(false);emit({type:'state',connected:false});};
  source.addEventListener('change',event=>{if(!active||closed)return;let value;try{value=JSON.parse((event as MessageEvent).data);}catch{return;}change(value);emit({type:'change',value});});
  source.addEventListener('presence',()=>{if(!active||closed)return;options.onPresence();emit({type:'presence'});});
  source.addEventListener('auth-expired',()=>{if(!active||closed)return;emit({type:'auth-expired'});expire();});
 }
 function deactivate(){
  active=false;wait?.abort();wait=undefined;release?.();release=undefined;
  if(leader){stopSource();emit({type:'state',connected:false});}else state(false);
 }
 function activate(){
  if(active||closed||blocked)return;active=true;
  if(!channel||!options.lock){leader=true;open();return;}
  const controller=new AbortController();wait=controller;
  void options.lock('uper-reception-stream:'+options.identity,controller.signal,async()=>{
   if(!active||closed||blocked)return;
   leader=true;open();
   try{await new Promise<void>(resolve=>{release=resolve;});}
   finally{stopSource();leader=false;release=undefined;emit({type:'state',connected:false});}
  }).catch(error=>{if(error?.name!=='AbortError')state(false);}).finally(()=>{if(wait===controller)wait=undefined;});
  emit({type:'hello'});
 }
 if(channel)channel.onmessage=event=>{
  if(!active||closed||blocked)return;const value=event.data;
  if(value?.type==='hello'){if(leader)emit({type:'state',connected});}
  else if(value?.type==='state'&&!leader&&typeof value.connected==='boolean')state(value.connected);
  else if(value?.type==='change')change(value.value);
  else if(value?.type==='presence')options.onPresence();
  else if(value?.type==='auth-expired')expire();
 };
 return{activate,deactivate,reconnect(){deactivate();activate();},close(){deactivate();closed=true;channel?.close();}};
}
