import {deliveryEvidence} from './deliveryEvidence.ts';
import {chatLandingPage} from './chatLanding.ts';
import {metaSource} from './metaConversions.ts';
/** Public, field-level evidence. No message bodies, raw URLs, contact or match identifiers. */
export type JourneySource = {
  verifiedAccountId?:string; adId?:string; campaignId?:string; adsetId?:string; adName?:string; campaignName?:string; adsetName?:string;
  site?:string; placement?:string; promotion?:string; landing?:string; channel?:string;
  kind:'ad'|'post'|'link'|'unknown'; status:'matched'|'reported'|'conflict';
  headline?:string; copy?:string; media?:'image'|'video'; preview?:string; video?:string;
};
export type JourneyEvent = {
  kind:'registered'|'whatsapp'|'web'|'visit'|'qualified'|'order'|'paid'|'refund'|'followup'|'opportunity'|'response';
  at:string; source?:JourneySource; via?:string; thread?:string; message?:string; order?:string; assisted?:boolean;
};
export type JourneyView = {events:JourneyEvent[];limited:boolean;first?:JourneySource};
export function journeyText(value:unknown,limit=150){
  if(typeof value!=='string'||!value.trim()||/https?:\/\/|[\u0000-\u0008\u000b\u000c\u000e-\u001f]/i.test(value))return;
  return value.trim().slice(0,limit);
}
const numericId=(v:unknown)=>typeof v==='string'&&/^\d{1,32}$/.test(v)?v:undefined;
export function journeySource(raw:any):JourneySource{
  const page=chatLandingPage(raw?.page);
  if(page&&!raw?.source_type){
    const url=new URL(page,'https://portal.invalid');
    return journeySource(metaSource(url.searchParams,url.pathname));
  }
  const native=raw?.source_type==='ad', post=raw?.source_type==='post';
  const p=native||post?{}:raw?.parameters??raw?.metaAds??raw??{};
  const adId=numericId(native?raw.source_id:p.meta_ad_id);
  const {site,placement,conflict}=deliveryEvidence(p);
  const promotion=journeyText(p.p??raw?.promotionId??raw?.promotionLinkId);
  const channel=journeyText(p.utm_source??raw?.source??raw?.promotionSnapshot?.source,64);
  const landing=journeyText(raw?.landingPath,120)?.split(/[?#]/)[0];
  const bad=raw?.status==='conflicting'||raw?.status==='conflict'||raw?.conflicts?.length||conflict||(!adId&&p.meta_ad_id)
    ||p.meta_campaign_id&&!numericId(p.meta_campaign_id)||p.meta_adset_id&&!numericId(p.meta_adset_id);
  return {kind:native||adId?'ad':post?'post':channel||promotion||landing||site?'link':'unknown',
    status:bad?'conflict':'reported',adId,site,placement,promotion,channel,verifiedAccountId:numericId(raw?.verifiedAccountId),landing:landing?.startsWith('/')&&!landing.startsWith('//')?landing:undefined,
    campaignId:numericId(p.meta_campaign_id),adsetId:numericId(p.meta_adset_id),
    ...(native||post?{headline:journeyText(raw.headline,240),copy:journeyText(raw.body,1200),
      media:raw.media_type==='image'||raw.media_type==='video'?raw.media_type:undefined}:{})};
}
export function matchJourneyAd(source:JourneySource,ad?:{adId:string;campaignId:string;adsetId:string;adName?:string;campaignName?:string;adsetName?:string},account?:string){
  if(source.verifiedAccountId&&account&&account!==source.verifiedAccountId)return {...source,status:'conflict' as const};
  if(!ad||source.adId!==ad.adId||source.status==='conflict')return source;
  if(source.campaignId&&source.campaignId!==ad.campaignId||source.adsetId&&source.adsetId!==ad.adsetId)
    return {...source,status:'conflict' as const};
  return {...source,status:'matched' as const,adName:journeyText(ad.adName),adsetName:journeyText(ad.adsetName),
    campaignName:journeyText(ad.campaignName),campaignId:ad.campaignId,adsetId:ad.adsetId};
}
/** A prior referral is historical unless it belongs to this inbound message. */
export function receptionEntry(thread:any,messages:any[]){
  if(thread.channel==='web')return {source:journeySource(thread.source)};
  const reversed=[...(messages??[])].reverse();
  const last=reversed.find(m=>m.direction==='in'&&m.kind!=='reaction');
  const entry=last?.data?.journey as JourneySource|undefined;
  const prior=reversed.find(m=>m.direction==='in'&&m.data?.journey);
  return {source:entry??journeySource(null),message:entry?last.id:undefined,
    previous:!entry&&prior?{source:prior.data.journey as JourneySource,at:prior.created_at as string,message:prior.id as string}:undefined};
}
