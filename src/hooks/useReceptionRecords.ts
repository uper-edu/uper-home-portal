import {useEffect,useState} from 'react';
import {receptionRequest} from '../utils/receptionRefresh';

// Defer audit trails, not the counts that drive the attention badges.
export function useReceptionRecords(detail:any,tab:string,onDenied:()=>void){
 const [version,setVersion]=useState(0);
 const [result,setResult]=useState<{detail:any;tab:string;data?:any;error?:boolean}>();
 const needed=detail.recordsDeferred&&(tab==='followup'||tab==='history');
 useEffect(()=>{
   if(!needed){setResult(undefined);return}
   const controller=new AbortController();
   const {channel,id}=detail.thread;
   receptionRequest('/api/crm/reception/'+channel+'/'+id+'/records?tab='+tab,undefined,controller.signal)
    .then(data=>{
      if(controller.signal.aborted)return;
      if(data.channel!==channel||data.id!==id||data.actorId!==detail.actorId||data.customerId!==detail.customerId){onDenied();return}
      setResult({detail,tab,data});
    }).catch(error=>{
      if(controller.signal.aborted)return;
      if([401,403,404,410].includes(error.status))onDenied();
      else setResult({detail,tab,error:true});
    });
   return()=>controller.abort();
 },[needed,detail,tab,version,onDenied]);
 const current=result?.detail===detail&&result?.tab===tab?result:undefined;
 return {data:current?.data,loading:needed&&!current,error:current?.error,retry:()=>{setResult(undefined);setVersion(n=>n+1)}};
}
