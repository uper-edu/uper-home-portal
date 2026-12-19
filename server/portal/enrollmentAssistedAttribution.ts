import type {EnrollmentAssistedAttribution,AssistedAttributionSource} from '../../src/utils/enrollmentAssistedAttribution.ts';
import {resolvePromotion} from './attribution.ts';
import {metaAdAttribution,promotionLandingPaths} from '../../src/utils/promotionNavigation.ts';

type Client={query:(sql:string,params?:unknown[])=>Promise<{rows:any[]}>};
const text=(value:unknown)=>typeof value==='string'&&value.trim()?value.trim().slice(0,200):undefined;
function facts(a:any){
  const params=new URLSearchParams();
  for(const key of ['meta_campaign_id','meta_adset_id','meta_ad_id','ad_site','ad_placement'])if(typeof a?.metaAds?.[key]==='string')params.set(key,a.metaAds[key]);
  const metaAds=metaAdAttribution(params);
  return {promotionId:text(a?.promotionId),promotionName:text(a?.promotionName),campaignId:text(a?.campaignId),
    campaign:text(a?.campaign),source:text(a?.source),medium:text(a?.medium),
    landingPath:promotionLandingPaths.find(p=>p===a?.landingPath),...(Object.keys(metaAds).length?{metaAds}:{})};
}

/** Only call after the existing opportunity/identity authorization and inside its transaction. */
export async function captureEnrollmentAssistedAttribution(c:Client,customer:{id:string;profile:any},opportunityId:string,
  employee:{id:string;displayName?:string},now=Date.now()):Promise<EnrollmentAssistedAttribution>{
  const p=customer.profile??{},saved=p.promotionSnapshot;
  const acquisition:AssistedAttributionSource={
    ...facts({promotionId:p.promotionLinkId,promotionName:saved?.name,campaignId:p.campaignId,campaign:p.campaign,
      source:saved?.source,medium:saved?.medium,landingPath:saved?.landingPath}),
    status:p.promotionLinkStatus==='verified'&&saved?.id===p.promotionLinkId?'recorded':
      p.promotionLinkId||p.rawPromotionLinkId||p.campaignId&&p.campaignId!=='organic'?'unverified':'unknown',
    evidence:[{kind:'customer',id:customer.id}],
  };
  // Active requests on this exact opportunity are evidence. Previous orders and another customer's requests are not.
  const {rows}=await c.query(`SELECT r.kind,r.record_id,DATE_FORMAT(r.created_at,'%Y-%m-%dT%H:%i:%sZ') AS recorded_at,a.attribution
    FROM enrollment_customer_records r JOIN portal_leads l ON l.id=r.lead_id
    LEFT JOIN enrollment_demands d ON r.kind='demand' AND d.id=r.record_id
    LEFT JOIN enrollment_waitlist w ON r.kind='waitlist' AND w.id=r.record_id
    LEFT JOIN enrollment_record_attribution a ON a.kind=r.kind AND a.record_id=r.record_id
    WHERE r.opportunity_id=:p1 AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2)
      AND ((r.kind='demand' AND d.state='active') OR (r.kind='waitlist' AND w.state='waiting'))
    ORDER BY r.created_at DESC,r.kind,r.record_id`,[opportunityId,customer.id]);
  const evidence:AssistedAttributionSource['evidence']=rows.map(row=>({kind:row.kind as 'demand'|'waitlist',id:String(row.record_id),
    recordedAt:text(row.recorded_at),consultationReference:text(row.attribution?.consultationReference),source:facts(row.attribution),verified:false}));
  let registration:AssistedAttributionSource={status:'unknown',evidence};
  if(rows.length){
    const valid=[];
    for(const [index,row] of rows.entries()){
      const a=row.attribution;
      if(a?.verified!==true||!text(a.promotionId)||!text(a.campaignId))continue;
      const promotion=await resolvePromotion(c,a.promotionId,true);
      if(!promotion||promotion.campaign.code!==a.campaignId)continue;
      if(a.consultationReference){
        const ref=(await c.query("SELECT attribution FROM enrollment_record_attribution WHERE kind='consultation' AND record_id=:p1",[a.consultationReference])).rows[0]?.attribution;
        if(!ref?.verified||!(ref.expiresAt>now)||ref.promotionId!==a.promotionId||ref.campaignId!==a.campaignId)continue;
      }
      valid.push(facts(a));
      evidence[index].verified=true;
    }
    const identities=new Set(valid.map(a=>JSON.stringify([a.campaignId,a.promotionId,a.metaAds??{}])));
    if(identities.size>1)registration={status:'conflicting',evidence};
    else if(valid.length!==rows.length)registration={status:'unverified',evidence};
    else registration={...facts(valid[0]),status:'verified',evidence};
  }
  return {version:1,capturedAt:new Date(now).toISOString(),acquisition,registration,
    assistedBy:{employeeId:employee.id,displayName:employee.displayName?.trim()||employee.id}};
}

/** Immutable order attribution. Never reconstruct a historical application from today's CRM profile. */
export async function recordEnrollmentAssistedAttribution(c:Client,id:string,snapshot:EnrollmentAssistedAttribution|undefined){
  if(!snapshot||snapshot.version!==1)return false;
  const registration=snapshot.registration;
  const attribution={entry:'direct',verified:registration.status==='verified',
    ...(registration.status==='verified'?facts(registration):{}),crmAssistance:snapshot};
  // salesAssistance is deliberately absent: the existing dedicated-link sales report keeps its original scope.
  await c.query(`INSERT INTO enrollment_record_attribution(kind,record_id,attribution)
    VALUES('order',:p1,:p2) ON DUPLICATE KEY UPDATE record_id=record_id`,[id,attribution]);
  return true;
}
export async function readEnrollmentAssistedAttribution(c:Client,id:string):Promise<EnrollmentAssistedAttribution|undefined>{
  const a=(await c.query("SELECT attribution FROM enrollment_record_attribution WHERE kind='order' AND record_id=:p1",[id])).rows[0]?.attribution?.crmAssistance;
  return a?.version===1?a:undefined;
}
