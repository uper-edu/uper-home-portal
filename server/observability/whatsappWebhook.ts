import type {Histogram} from '@opentelemetry/api';
import type {RequestHandler} from 'express';
import {log} from '../logger.ts';
import {onMeter} from './telemetry.ts';

let response:Histogram|undefined,phase:Histogram|undefined,transaction:Histogram|undefined;
onMeter(meter=>{
  const options={unit:'s',advice:{explicitBucketBoundaries:[.01,.025,.05,.1,.25,.5,.75,1,2,5,10,30,60]}};
  transaction=meter.createHistogram('uper.wa.webhook.transaction.seconds',options);
  response=meter.createHistogram('uper.wa.webhook.response.seconds',options);
  phase=meter.createHistogram('uper.wa.webhook.phase.seconds',options);
});

// Only fixed stage names supplied by the route. Never tag metrics with a message or request ID.
export function webhookClock(now=()=>performance.now()){
  const start=now(),phases:Record<string,number>={};
  let previous=start,stage='body',done=false;
  let entered:number|undefined,transactionMs:number|undefined;
  const change=(next:string)=>{
    if(done)return;
    const at=now();
    if(next==='transaction')entered=at;
    if(next==='publish'&&entered!=null)transactionMs=at-entered;
    phases[stage]=(phases[stage]??0)+at-previous;
    previous=at;stage=next;
  };
  return {change,finish(){
    if(done)return;
    change('end');done=true;
    // Failure includes rollback up to the error response. A disconnect can truncate a running transaction.
    return {durationMs:previous-start,transactionMs:transactionMs??(entered==null?undefined:previous-entered),phases};
  }};
}

export const observeWhatsAppPost:RequestHandler=(_q,r,next)=>{
  const clock=webhookClock();
  const observation={at:new Date().toISOString(),change:clock.change,duplicate:false};
  r.locals.waPost=observation;
  const finish=(aborted:boolean)=>{
    const sample=clock.finish();
    if(!sample)return;
    const outcome=aborted?'aborted':r.statusCode>=400?'error':observation.duplicate?'duplicate':'ok';
    response?.record(sample.durationMs/1000,{outcome});
    if(sample.transactionMs!=null)transaction?.record(sample.transactionMs/1000,{outcome});
    for(const [stage,ms] of Object.entries(sample.phases))phase?.record(ms/1000,{stage});
    if(sample.durationMs>=1000||aborted||r.statusCode>=400)
      log.warn('whatsapp.webhook.timing',{traceId:r.locals.traceId,status:r.statusCode,outcome,...sample});
  };
  r.once('finish',()=>finish(false));
  r.once('close',()=>finish(true));
  next();
};
