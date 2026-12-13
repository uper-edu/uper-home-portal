import {onMeter} from './telemetry.ts';
import type {Counter,Histogram} from '@opentelemetry/api';

export type AiChannel='web'|'whatsapp'|'other';
const active={web:0,whatsapp:0,other:0};
let duration:Histogram|undefined,wait:Histogram|undefined,calls:Counter|undefined;
let snapshot:{pending:number;oldest:number;limit:number;at:number}|undefined;
const buckets=[0.1,0.5,1,2,3,5,8,10,15,20,30,45,60,90,120,180];

onMeter(meter=>{
  const options={unit:'s',advice:{explicitBucketBoundaries:buckets}};
  duration=meter.createHistogram('uper.ai.call.duration.seconds',options);
  wait=meter.createHistogram('uper.wa.queue.wait.seconds',options);
  calls=meter.createCounter('uper.ai.calls');
  meter.createObservableGauge('uper.ai.inflight').addCallback(result=>{
    for(const [channel,count] of Object.entries(active))result.observe(count,{channel});
  });
  const capacity=meter.createObservableGauge('uper.wa.worker.limit');
  const pending=meter.createObservableGauge('uper.wa.queue.pending');
  const oldest=meter.createObservableGauge('uper.wa.queue.oldest.seconds',{unit:'s'});
  const age=meter.createObservableGauge('uper.wa.snapshot.age.seconds',{unit:'s'});
  meter.addBatchObservableCallback(result=>{
    if(!snapshot)return;
    result.observe(age,Math.max(0,Date.now()-snapshot.at)/1000);
    result.observe(capacity,snapshot.limit);
    result.observe(pending,snapshot.pending);
    result.observe(oldest,snapshot.oldest);
  },[capacity,pending,oldest,age]);
});

export function observeQueue(pending:number,oldest:number,limit:number){
  snapshot={pending,oldest,limit,at:Date.now()};
}
export function observeWait(seconds:number){
  if(Number.isFinite(seconds))wait?.record(Math.max(0,seconds));
}
export function beginAiCall(channel:AiChannel){
  active[channel]++;
  return (milliseconds:number,status:string,errorCode?:string)=>{
    active[channel]--;
    const outcome=errorCode==='provider_http_429'?'limited':errorCode==='provider_timeout'?'timeout':status;
    duration?.record(Math.max(0,milliseconds)/1000,{channel});
    calls?.add(1,{channel,outcome});
  };
}
