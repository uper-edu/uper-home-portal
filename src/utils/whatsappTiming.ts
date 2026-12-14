import {crmInstant} from './crmOperatingTime.ts';

// Observation thresholds only. They never control dispatch, retries or ownership.
export const inboundWarning=10,inboundCritical=30,receiptWarning=60,receiptCritical=300;
export const timeStages=['total','reply','processing','arrival','beforeAi','generation','prepare','dispatch','request','delivery'] as const;
export type TimeStage=typeof timeStages[number];
export type TimingRow={stage:TimeStage;n:number;mean:number;median:number;min:number;max:number;p95:number};
export type ReplyTiming={
  seconds:Partial<Record<TimeStage,number>>;
  status:'delivered'|'readOnly'|'noTimestamp'|'waiting'|'unknown'|'failed'|'pending'|'other'|'missing';
  ad:boolean;
};
type Evidence={
  event:string;webhook?:string;actor?:string;state?:string;ad:boolean;delivered?:string;
  generation?:{startedAt?:string;generatedAt?:string;queuedAt?:string};
  attempt?:{startedAt?:string;requestMs?:number};
};

export function replyTiming(e:Evidence):ReplyTiming{
  const seconds:ReplyTiming['seconds']={};
  const measure=(key:TimeStage,start?:string,end?:string)=>{
    const a=crmInstant(start),b=crmInstant(end);
    if(a&&b&&b>=a)seconds[key]=(+b-+a)/1000;
  };
  measure('arrival',e.event,e.webhook);
  const result=(status:ReplyTiming['status'])=>({seconds,status,ad:e.ad});
  if(e.actor!=='ai')return result(e.actor?'other':'missing');
  const {generation:g,attempt:a}=e;
  measure('beforeAi',e.webhook,g?.startedAt);
  measure('generation',g?.startedAt,g?.generatedAt);
  measure('reply',e.event,g?.generatedAt);
  measure('processing',e.webhook,g?.generatedAt);
  measure('prepare',g?.generatedAt,g?.queuedAt);
  measure('dispatch',g?.queuedAt,a?.startedAt);
  if(typeof a?.requestMs==='number'&&Number.isFinite(a.requestMs)&&a.requestMs>=0)seconds.request=a.requestMs/1000;
  // Provider timestamps have second precision. Never substitute read, claim or local callback time.
  if(e.delivered){
    measure('total',e.event,e.delivered);
    measure('delivery',a?.startedAt,e.delivered);
    return result(seconds.total==null?'noTimestamp':'delivered');
  }
  if(e.state==='read')return result('readOnly');
  if(e.state==='delivered')return result('noTimestamp');
  if(e.state==='accepted'||e.state==='sent')return result('waiting');
  if(e.state==='failed'||e.state==='cancelled')return result('failed');
  return result(e.state==='unknown'?'unknown':'pending');
}

export function summarizeTimings(samples:ReplyTiming[]):TimingRow[]{
  return timeStages.flatMap(stage=>{
    const values=samples.map(s=>s.seconds[stage]).filter((x):x is number=>x!=null).sort((a,b)=>a-b);
    const n=values.length;
    if(!n)return [];
    return [{stage,n,mean:values.reduce((a,b)=>a+b,0)/n,
      median:(values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2,
      min:values[0],max:values[n-1],p95:values[Math.ceil(n*.95)-1]}];
  });
}
