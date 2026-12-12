import {hasMetaSource,metaSourceHeader,metaSourceFromHeader,metaRetentionMs,type MetaSource} from './metaConversions.ts';
export type MarketingJourney={version:1;touches:MetaSource[];trimmed:boolean};
export const marketingJourneyKey='uper.marketing.journey.v1';
export function readMarketingJourney(raw:string|null|undefined,now=Date.now()):MarketingJourney{
 const empty:MarketingJourney={version:1,touches:[],trimmed:false};
 try{
  const data=JSON.parse(raw??'null');if(data?.version!==1||!Array.isArray(data.touches)||data.touches.length>32)return empty;
  const touches:MetaSource[]=[];
  for(const item of data.touches){
   if(typeof item!=='string'||item.length>8192)continue;
   const touch=metaSourceFromHeader(item,now),at=Date.parse(touch.observedAt??'');
   if(hasMetaSource(touch)&&Number.isFinite(at)&&at<=now+60000&&now-at<metaRetentionMs)touches.push(touch);
  }
  return {version:1,touches,trimmed:data.trimmed===true};
 }catch{return empty;}
}
const identity=(source:MetaSource)=>JSON.stringify([source.parameters,source.conflicts]);
/** Non-personal, reported source dimensions only. Never cache contacts, permissions or raw click IDs here. */
export function appendMarketingTouch(journey:MarketingJourney,source:MetaSource,now=Date.now(),clickAt?:number):MarketingJourney{
 if(!hasMetaSource(source))return journey;
 const last=journey.touches.at(-1),same=last&&identity(last)===identity(source)&&(!clickAt||Date.parse(last.observedAt??'')===clickAt);
 if(same)return journey;
 const at=clickAt&&clickAt<=now+60000&&now-clickAt<metaRetentionMs?clickAt:now;
 const touches=[...journey.touches,{...source,observedAt:new Date(at).toISOString()}];
 if(touches.length<=32)return {...journey,touches};
 // This browser cache is a bounded, unverified projection. Business records
 // must preserve their own source evidence independently of this cache.
 return {version:1,touches:[touches[0],...touches.slice(-31)],trimmed:true};
}
export function marketingJourneyValue(journey:MarketingJourney){
 return JSON.stringify({version:1,touches:journey.touches.map(metaSourceHeader),trimmed:journey.trimmed});
}
export function mergeMarketingJourneys(a:MarketingJourney,b:MarketingJourney):MarketingJourney{
 const seen=new Map<string,MetaSource>();
 for(const touch of [...a.touches,...b.touches])seen.set(JSON.stringify([identity(touch),touch.observedAt]),touch);
 const sorted=[...seen.values()].sort((x,y)=>Date.parse(x.observedAt??'')-Date.parse(y.observedAt??'')||identity(x).localeCompare(identity(y)));
 return {version:1,touches:sorted.length<=32?sorted:[sorted[0],...sorted.slice(-31)],trimmed:a.trimmed||b.trimmed||sorted.length>32};
}
