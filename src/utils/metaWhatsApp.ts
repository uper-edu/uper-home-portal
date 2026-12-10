import {metaRetentionMs,metaSource,type MetaSource} from './metaConversions.ts';
export const ctwaMatchingKeys=['ctwa_clid','whatsapp_business_account_id','ctwa_observed_at','ctwa_phone_hash','ctwa_ad_id'] as const;
export function validCtwaClick(value:unknown):value is string{return typeof value==='string'&&value.length>0&&value.length<=2000&&/^[A-Za-z0-9._-]+$/.test(value);}
export function usableCtwaMatching(value:Record<string,string>,now=Date.now()){
 const at=Date.parse(value.ctwa_observed_at??'');
 return validCtwaClick(value.ctwa_clid)&&/^\d{1,32}$/.test(value.whatsapp_business_account_id??'')&&/^[a-f0-9]{64}$/.test(value.ctwa_phone_hash??'')&&Number.isFinite(at)&&at<=now+60000&&now-at<metaRetentionMs;
}
/** Keep the original observation time. A fresh visit cannot extend the click's retention. */
export function preserveCtwaMatching(current:Record<string,string>,previous:Record<string,string>,now=Date.now()){
 if(usableCtwaMatching(current,now)||!usableCtwaMatching(previous,now)||!current.ph||current.ph!==previous.ctwa_phone_hash||current.em&&previous.em&&current.em!==previous.em)return;
 for(const key of ctwaMatchingKeys)if(previous[key])current[key]=previous[key];
}
export function withoutCtwaMatching(value:Record<string,string>){const result={...value};for(const key of ctwaMatchingKeys)delete result[key];return result;}
/** Only source evidence is public. Never put the click or contact identifiers in a URL/projection. */
export function whatsAppMetaSource(raw:any):MetaSource{
 const observed=(source:MetaSource)=>{const at=Date.parse(raw?.observedAt??'');return Number.isFinite(at)?{...source,observedAt:new Date(at).toISOString()}:source;};
 if(raw?.kind==='first_party_entry'){
  const params=new URLSearchParams();for(const [key,value] of Object.entries(raw.parameters??{}))if(typeof value==='string')params.set(key,value);
  const source=metaSource(params,raw.landingPath??'/enrollment');if(raw.status==='conflict'||raw.conflicts?.length){source.status='conflict';source.conflicts=[...new Set([...source.conflicts,...(raw.conflicts??[])])];}return observed(source);
 }
 if(raw?.source_type==='ad'&&/^\d{1,32}$/.test(raw.source_id??''))return observed(metaSource(new URLSearchParams({utm_source:'meta',utm_medium:'paid_social',meta_ad_id:raw.source_id}),'/enrollment'));
 return metaSource('','/enrollment');
}
