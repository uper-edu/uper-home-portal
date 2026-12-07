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
    const {clicks:_privateClicks,...publicTouch}=touch;
    return {...publicTouch,reportStatus:conflict?'conflict':match?'verified':'reported',...(match&&!conflict?{advertising:match}:{})};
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
