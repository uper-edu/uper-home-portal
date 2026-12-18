/** Read-only projection over the imported, selected-account Meta reports. Raw referral stays immutable. */
export async function whatsAppAdIndex(db:any,environment:string){
  const selected=(await db.query("SELECT state FROM integration_credentials WHERE environment=:p1 AND kind='meta-ads' AND resource='default'",[environment])).rows[0]?.state?.active?.metaAds?.accountId;
  const index=new Map<string,any>();if(!selected)return index;
  const reports=(await db.query("SELECT value FROM portal_settings WHERE id LIKE :p1 ORDER BY id DESC LIMIT 180",['meta_ads_daily_v1:'+environment+':%'])).rows;
  for(const report of reports)if(report.value?.accountId===selected)
    for(const ad of report.value.ads??[])if(typeof ad.adId==='string'&&!index.has(ad.adId))index.set(ad.adId,{accountId:selected,meta_ad_id:ad.adId,meta_adset_id:ad.adsetId,meta_campaign_id:ad.campaignId});
  return index;
}
export function whatsAppSourceProjection(source:any,index:Map<string,any>){
  const project=(touch:any)=>{
    if(!touch)return null;
    const parameters=touch.parameters??{};
    const adId=touch.source_type==='ad'?touch.source_id:parameters.meta_ad_id;
    const match=index.get(adId);
    const conflict=touch.status==='conflict'||match&&(
      parameters.meta_campaign_id&&parameters.meta_campaign_id!==match.meta_campaign_id||
      parameters.meta_adset_id&&parameters.meta_adset_id!==match.meta_adset_id);
    const {clicks:_privateClicks,ctwa_clid:_privateCtwa,...publicTouch}=touch;
    return {...whatsAppPublicSource(publicTouch),hasAdClick:typeof _privateCtwa==='string'&&_privateCtwa.length>0,reportStatus:conflict?'conflict':match?'verified':'reported',...(match&&!conflict?{advertising:match}:{})};
  };
  return {first:project(source?.first),last:project(source?.last)};
}
export function whatsAppSourcePlatform(source:any){
  const touch=source?.last??source?.first;
  if(touch?.source_type==='ad'||touch?.source_type==='post')return 'meta';
  const sourceName=String(touch?.parameters?.utm_source??'').toLowerCase();
  if(['meta','facebook','fb','instagram','ig'].includes(sourceName))return 'meta';
  if(['google','tiktok'].includes(sourceName))return sourceName;
  return touch?.kind==='direct'?'direct':'unknown';
}

/** CRM responses carry source evidence, never the private matching click or prefill material. */
export function whatsAppPublicSource(source:any){
 if(!source||typeof source!=='object')return source;
 const {ctwa_clid,clicks,encryptedContact,source_url,image_url,video_url,thumbnail_url,...safe}=source;
 if(source.source_type==='ad'||source.source_type==='post'){
   const {source_type,source_id,media_type,headline,body,observedAt,receivedAt,status}=source;
   return {source_type,source_id,media_type,headline,body,observedAt,receivedAt,status,...(ctwa_clid?{hasAdClick:true}:{})};
 }
 return {...safe,...(ctwa_clid?{hasAdClick:true}:{}),...(safe.first?{first:whatsAppPublicSource(safe.first)}:{}),...(safe.last?{last:whatsAppPublicSource(safe.last)}:{})};
}
export function whatsAppMessageProjection(message:any){
 if(!message.data)return message;
 const {enrollmentBrowseContext,dispatchHistory,...data}=message.data;
 // Never expose infrastructure trace or instance identifiers to the conversation UI.
 if(Array.isArray(dispatchHistory))data.dispatchHistory=dispatchHistory.map(({number,queueMs,requestMs,startedAt,finishedAt,claimedAt,result,reason}:any)=>
   ({number,queueMs,requestMs,startedAt,finishedAt,claimedAt,result,reason}));
 return {...message,data:{...data,...(data.referral?{referral:whatsAppPublicSource(data.referral)}:{}),...(enrollmentBrowseContext?{enrollmentBrowseContext:{expiresAt:enrollmentBrowseContext.expiresAt,source:whatsAppPublicSource(enrollmentBrowseContext.source)}}:{})}};
}
