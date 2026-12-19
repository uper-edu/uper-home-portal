import {journeySource,matchJourneyAd,type JourneyEvent,type JourneySource,type JourneyView} from '../../src/utils/customerJourney.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {inboundSource} from './journeyMedia.ts';
import {enrollmentFirstPaidSql} from './enrollmentFinancialFacts.ts';

export type JourneyDb={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
export function journeyTime(input:any){
  const date=input instanceof Date?input:typeof input==='string'?crmInstant(input):null;
  return date&&Number.isFinite(date.getTime())?date.toISOString():'';
}
export function publicOrderSource(row:any){
  const a=row.attribution??{};
  // A previous consultation is history, never a substitute for this order's source.
  const candidates=[a,a.reportedSource,row.wa_source?.last]
    .filter(Boolean).map(journeySource);
  const ids=new Set(candidates.map(s=>s.adId).filter(Boolean));
  const direct=candidates.find(s=>s.adId&&s.verifiedAccountId)??candidates.find(s=>s.adId)??candidates.find(s=>s.kind!=='unknown')??journeySource(null);
  if(ids.size>1||a.crmAssistance?.registration?.status==='conflicting'||candidates.some(s=>s.status==='conflict')
    ||(['site','placement','campaignId','adsetId'] as const).some(k=>new Set(candidates.map(s=>s[k]).filter(Boolean)).size>1))direct.status='conflict';
  const via=a.salesAssistance?'sales_link':a.crmAssistance?'assisted':a.via==='whatsapp'||row.wa_source?'whatsapp':a.via==='ai_chat'?'web':undefined;
  return {source:direct,via,assisted:!!(a.salesAssistance||a.crmAssistance)};
}
// Cache only catalogue metadata. Recheck the active account on every request.
type AdRecord={adId:string;campaignId:string;adsetId:string;adName?:string;adsetName?:string;campaignName?:string};
const catalogues=new Map<string,{account:string;expires:number;ads:Map<string,AdRecord>}>();
/** Resolve only against reports of the selected ad account. Never contact Meta on the inbox path. */
export async function matchRecordedAds(db:JourneyDb,env:string,sources:JourneySource[]){
  const ids=new Set(sources.map(s=>s.adId).filter(Boolean));
  if(!ids.size)return;
  const account=(await db.query("SELECT state->>'$.active.metaAds.accountId' AS account FROM integration_credentials WHERE environment=:p1 AND kind='meta-ads' AND resource='default'",[env])).rows[0]?.account;
  if(!account)return;
  const cached=catalogues.get(env);
  let ads=cached?.account===account&&cached.expires>Date.now()?cached.ads:undefined;
  if(!ads){
    const reports=await db.query(`SELECT value FROM portal_settings WHERE (id LIKE :p1 OR id LIKE :p2 OR id LIKE :p3 OR id LIKE :p4)
      AND value->>'$.accountId'=:p5 ORDER BY value->>'$.extractedAt' DESC LIMIT 12`,
      ['meta_ads_daily_v1:'+env+':%:'+account,...['range','open','today'].map(kind=>'meta_ads_'+kind+'_v1:'+env+':'+account+':%'),account]);
    ads=new Map<string,AdRecord>();
    for(const row of reports.rows)if(row.value?.accountId===account&&Array.isArray(row.value.ads))
      for(const {adId,campaignId,adsetId,adName,campaignName,adsetName} of row.value.ads)
        if(adId&&!ads.has(adId))ads.set(adId,{adId,campaignId,adsetId,adName,campaignName,adsetName});
    catalogues.set(env,{account,expires:Date.now()+60000,ads});
  }
  for(const source of sources)Object.assign(source,matchJourneyAd(source,ads.get(source.adId??''),account));
}
/** Called only after leadAccess. Use confirmed canonical links; no contact, browser or name joins. */
export async function readCustomerJourney(db:JourneyDb,env:string,customer:{id:string;profile:any;created_at?:unknown}):Promise<JourneyView>{
  const profile=customer.profile;
  let first=journeySource({promotionLinkId:profile.promotionLinkId??profile.rawPromotionLinkId,
    promotionSnapshot:profile.promotionSnapshot,source:profile.promotionSnapshot?.source??profile.campaign??profile.entryPoint,
    status:profile.promotionException?'conflict':undefined});
  const events:JourneyEvent[]=[{kind:'registered',at:journeyTime(customer.created_at),source:first}];
  if(profile.identityLifecycle==='pending')return {events,limited:true,first};
  const ids=(await db.query("SELECT id FROM portal_leads WHERE id=:p1 OR (profile->>'$.identityMergedInto'=:p1 AND COALESCE(profile->>'$.identityLifecycle','')<>'pending')",[customer.id])).rows.map(r=>r.id);
  if(!ids.includes(customer.id))return {events:[],limited:true};
  let limited=false;
  async function rows(sql:string,params:any[]){
    const result=(await db.query(sql+' LIMIT 201',params)).rows;
    if(result.length>200)limited=true;
    return result.slice(0,200);
  }
  const wa=await rows(`SELECT m.id,m.created_at,c.id AS thread,m.data->'$.referral' AS referral,m.data->'$.journeyEntry' AS entry_data,
    (m.data->>'$.journeyNew'='true' OR (m.data->>'$.firstAdEntry'='true'
      AND EXISTS (SELECT 1 FROM whatsapp_identities i JOIN portal_leads l ON l.id=i.lead_id
        WHERE i.environment=c.environment AND i.id=c.identity_id AND l.id=c.lead_id AND i.created_at=l.created_at))) AS initial_ad,c.lead_id
    FROM whatsapp_conversations c JOIN whatsapp_messages m ON m.environment=c.environment AND m.conversation_id=c.id
    WHERE c.environment=:p1 AND c.lead_id IN (:p2) AND m.direction='in' AND m.kind<>'reaction'
    AND (JSON_TYPE(m.data->'$.referral')='OBJECT' OR JSON_TYPE(m.data->'$.journeyEntry')='OBJECT' OR
    m.id=(SELECT i.id FROM whatsapp_messages i WHERE i.environment=c.environment AND i.conversation_id=c.id AND i.direction='in'
      AND i.kind<>'reaction' ORDER BY i.created_at,i.id LIMIT 1))
    ORDER BY m.created_at DESC,m.id DESC`,[env,ids]);
  for(const m of wa){
    const source=inboundSource(m.referral??m.entry_data,m.thread,m.id);
    events.push({kind:'whatsapp',at:journeyTime(m.created_at),source,thread:m.thread,message:m.id});
    if(source.kind!=='unknown'&&Number(m.initial_ad)===1&&m.lead_id===customer.id&&profile.entryPoint==='whatsapp')first=source;
  }
  const visits=await rows(`SELECT business_kind,lead_id,first_source,created_at,updated_at FROM meta_conversion_touches
    WHERE environment=:p1 AND lead_id IN (:p2) AND business_kind IN ('visitor_source','lead') ORDER BY created_at DESC,id DESC`,[env,ids]);
  for(const row of visits){
    const source=journeySource(row.first_source);
    if(row.business_kind==='lead'){
      if(row.lead_id===customer.id&&row.first_source?.journeyNew!==false&&profile.entryPoint!=='whatsapp'&&
        (source.adId||first.kind==='unknown'&&source.kind!=='unknown'))first=source;
      else if(row.first_source?.journeyNew===false&&source.kind!=='unknown')
        events.push({kind:'visit',at:journeyTime(row.created_at),source});
    }else events.push({kind:'visit',at:journeyTime(row.first_source?.observedAt??row.updated_at),source});
  }
  const web=await rows(`SELECT c.id,c.attribution,MIN(m.created_at) AS received_at FROM conversations c
    JOIN messages m ON m.conversation_id=c.id AND m.role='user' AND m.status='saved'
    LEFT JOIN consultation_records q ON q.environment=:p2 AND q.channel='web' AND q.conversation_id=c.id
    WHERE COALESCE(c.lead_id,q.lead_id) IN (:p1) GROUP BY c.id ORDER BY received_at DESC`,[ids,env]);
  for(const r of web)events.push({kind:'web',at:journeyTime(r.received_at),thread:r.id,source:journeySource(r.attribution)});
  const milestones=await rows(`SELECT 'qualified' AS kind,first_qualified_at AS at_time FROM consultation_records WHERE environment=:p1 AND lead_id IN (:p2) AND first_qualified_at IS NOT NULL
    UNION ALL SELECT 'opportunity',created_at FROM enrollment_opportunities WHERE lead_id IN (:p2)
    UNION ALL SELECT 'followup',created_at FROM enrollment_opportunity_progress WHERE opportunity_id IN
    (SELECT id FROM enrollment_opportunities WHERE lead_id IN (:p2)) ORDER BY at_time DESC`,[env,ids]);
  for(const r of milestones)events.push({kind:r.kind,at:journeyTime(r.at_time)});
  const orders=await rows(`SELECT o.id,o.created_at,a.attribution,w.source AS wa_source,${enrollmentFirstPaidSql('o',':p1')} AS paid_at
    FROM enrollment_customer_records l JOIN enrollment_orders o ON l.kind='order' AND l.record_id=o.id
    LEFT JOIN whatsapp_enrollment_links w ON w.environment=:p1 AND w.kind='order' AND w.record_id=o.id AND w.lead_id=l.lead_id
      AND EXISTS (SELECT 1 FROM whatsapp_conversations own WHERE own.environment=w.environment
        AND own.id=w.conversation_id AND own.lead_id=w.lead_id)
    LEFT JOIN enrollment_record_attribution a ON a.kind='order' AND a.record_id=o.id WHERE l.lead_id IN (:p2)
    ORDER BY o.created_at DESC,o.id DESC`,[env,ids]);
  for(const r of orders){
    events.push({kind:'order',at:journeyTime(r.created_at),order:r.id,...publicOrderSource(r)});
    if(r.paid_at)events.push({kind:'paid',at:journeyTime(r.paid_at),order:r.id});
  }
  if(orders.length){
    const refunds=await rows('SELECT order_id,created_at FROM enrollment_refund_payments WHERE order_id IN (:p1) ORDER BY created_at DESC',[orders.map(o=>o.id)]);
    for(const r of refunds)events.push({kind:'refund',at:journeyTime(r.created_at),order:r.order_id});
  }
  events[0].source=first;
  await matchRecordedAds(db,env,events.flatMap(e=>e.source?[e.source]:[])).catch(()=>{limited=true;});
  events.sort((a,b)=>(a.at||'~').localeCompare(b.at||'~'));
  return {events,limited,first};
}
