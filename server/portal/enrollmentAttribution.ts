import {attachWhatsAppEnrollment} from './whatsappEnrollment.ts';
import {whatsAppMetaSource} from '../../src/utils/metaWhatsApp.ts';
import {chatLandingPage} from '../../src/utils/chatLanding.ts';
import {createHash,randomUUID} from 'node:crypto';
import {promotionAttribution,resolvePromotion} from './attribution.ts';
import type {EnrollmentOrderSalesAssistance,EnrollmentSalesAssistanceRow} from '../../src/utils/crmEnrollmentManagement.ts';
import {normalizeEnrollmentLevels} from '../../src/utils/enrollmentLevelFilter.ts';
import {enrollmentFirstPaidSql} from './enrollmentFinancialFacts.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
import {metaSource,type MetaSource} from '../../src/utils/metaConversions.ts';
import { enrollmentConsultationParameter, enrollmentConsultationSurfaces, enrollmentSalesReferenceParameter, metaAdAttribution, promotionEntryPoint, promotionEvidenceKeys, promotionIdentity, promotionKindForMedium, type EnrollmentConsultationSurface } from '../../src/utils/promotionNavigation.ts';

type Client = { query:(sql:string,params?:unknown[])=>Promise<{rows:any[]}> };

const referencePattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const codePattern=/^[a-f0-9]{8}-[a-f0-9]{4}$/;
const consultationLifetime=30*24*60*60*1000;

function promotionQuery(query:unknown) {
  return new URLSearchParams(typeof query==='string'&&query.length<=4096?query:'');
}

async function enrollmentAttribution(c:Client, params:URLSearchParams) {
  const {p,invalid}=promotionIdentity(params);
  const attribution=await promotionAttribution(c,{},{
    promotionLinkId:p??(params.has('p')?'':undefined),
    promotionParametersInvalid:invalid,
    promotionParameters:promotionEvidenceKeys.flatMap(key=>params.getAll(key).map(value=>({key,value}))),
    utmCampaign:params.get('utm_campaign')||undefined,
  },true);
  const entry=promotionEntryPoint(params.get('entry_point')) ?? 'direct';
  const language=params.get('lang');
  const via=params.get('enrollment_via');
  const medium=attribution.promotionSnapshot?.medium;
  const source=attribution.promotionSnapshot?.source;
  const metaAds=typeof medium==='string'&&
    (attribution.promotionSnapshot?.promotionKind??promotionKindForMedium(medium))==='paid'&&
    typeof source==='string'&&['instagram','facebook','meta','ig','fb'].includes(source.toLowerCase())
    ?metaAdAttribution(params):{};
  return {
    entry,via:via==='ai_chat'||via==='whatsapp'?via:undefined,lang:['zh','id','en'].includes(language??'')?language:undefined,
    campaignId:attribution.campaignId,campaign:attribution.campaign,
    promotionId:attribution.promotionLinkId,verified:attribution.promotionLinkStatus==='verified',
    promotionName:attribution.promotionSnapshot?.name,
    source,medium,landingPath:attribution.promotionSnapshot?.landingPath,
    enrollmentLevels:normalizeEnrollmentLevels(attribution.promotionSnapshot?.enrollmentLevels),
    metaAds:Object.keys(metaAds).length?metaAds:undefined,
    evidence:promotionEvidenceKeys.flatMap(key=>params.getAll(key).slice(0,4).map(value=>({key,value:value.slice(0,191)}))),
  };
}

type OrderAttribution=Awaited<ReturnType<typeof enrollmentAttribution>>;
type SalesAssistance={employeeId:string;displayName:string};
type SalesLink=SalesAssistance&{reference:string};
type ConsultationSource=Partial<OrderAttribution>&{
  verified:boolean; expiresAt:number; consultationSurface?:EnrollmentConsultationSurface;
  salesLinks?:SalesLink[];
  reportedSource?:MetaSource;observationKey?:string;firstReportedSource?:MetaSource;priorConsultationReference?:string;
};

async function activeConsultation(c:Client,source:ConsultationSource|undefined,now:number,lock=false) {
  if(!source||!(source.expiresAt>now))return undefined;
  if(!source.verified)return source.consultationSurface&&enrollmentConsultationSurfaces.includes(source.consultationSurface)?source:undefined;
  if(!source.promotionId)return undefined;
  const promotion=await resolvePromotion(c,source.promotionId,lock);
  return promotion?.campaign.code===source.campaignId?source:undefined;
}

async function readConsultationReference(c:Client, params:URLSearchParams, now:number, lock=false) {
  const refs=params.getAll(enrollmentConsultationParameter);
  if(refs.length!==1||!referencePattern.test(refs[0]))return undefined;
  const {rows}=await c.query(`SELECT attribution FROM enrollment_record_attribution
      WHERE kind='consultation' AND record_id=:p1`,[refs[0]]);
  const source=await activeConsultation(c,rows[0]?.attribution,now,lock);
  return source?{reference:refs[0],source}:undefined;
}

export async function createEnrollmentConsultation(c:Client, query:unknown, visitor:string, now=Date.now(), surfaceInput?:unknown, observation?:string, receptionVia?:'ai_chat'|'whatsapp') {
  const params=promotionQuery(query);
  const reportedSource=metaSource(params,typeof surfaceInput==='string'?surfaceInput:'/enrollment');
  const observationKey=createHash('sha256').update(JSON.stringify([reportedSource.parameters,reportedSource.conflicts,observation??''])).digest('hex');
  const inherited=await readConsultationReference(c,params,now);
  if(inherited&&(!Object.keys(reportedSource.parameters).length&&!reportedSource.conflicts.length||inherited.source.observationKey===observationKey||!inherited.source.observationKey&&!observation))return {code:inherited.reference.slice(0,13).toUpperCase(),reference:inherited.reference};
  const surface=enrollmentConsultationSurfaces.find(value=>value===surfaceInput);
  const attribution=await enrollmentAttribution(c,params);
  const verified=attribution.verified&&!!attribution.promotionId;
  if(!verified&&!surface)return null;
  const source:ConsultationSource={
    ...(verified?attribution:{entry:attribution.entry,lang:attribution.lang,verified:false}),
    ...(receptionVia&&{via:receptionVia}),
    expiresAt:now+consultationLifetime,consultationSurface:surface,
    reportedSource,observationKey,
    ...(inherited?{firstReportedSource:inherited.source.firstReportedSource??inherited.source.reportedSource,priorConsultationReference:inherited.reference}:{}),
  };
  // Same observation retries share a code; another ad or click on the same day does not.
  const digest=createHash('sha256').update(JSON.stringify(['enrollment-consultation',visitor,verified?attribution.promotionId:surface,
    Math.floor(now/86_400_000),observationKey])).digest('hex');
  const reference=[digest.slice(0,8),digest.slice(8,12),digest.slice(12,16),digest.slice(16,20),digest.slice(20,32)].join('-');
  await c.query(`INSERT INTO enrollment_record_attribution(kind,record_id,attribution)
    VALUES('consultation',:p1,:p2) ON DUPLICATE KEY UPDATE record_id=record_id`,
  [reference,source]);
  return {code:reference.slice(0,13).toUpperCase(),reference};
}

export async function findEnrollmentConsultation(c:Client, input:unknown, now=Date.now()) {
  const code=typeof input==='string'?input.trim().toLowerCase():'';
  if(!codePattern.test(code)) return null;
  const {rows}=await c.query(`SELECT record_id,attribution FROM enrollment_record_attribution
    WHERE kind='consultation' AND record_id LIKE :p1 LIMIT 2`,[code+'-%']);
  if(rows.length!==1) return null;
  const source=await activeConsultation(c,rows[0].attribution,now);
  if(!source) return null;
  return {reference:String(rows[0].record_id),verified:source.verified,consultationSurface:source.consultationSurface,
    landingPath:source.landingPath,promotionName:source.promotionName,
    campaign:source.campaign,source:source.source,enrollmentLevels:source.enrollmentLevels};
}

// The caller owns the transaction. Lock the consultation so concurrent copies keep every seller's link.
export async function issueEnrollmentSalesLink(c:Client,reference:unknown,employee:{id:string;displayName?:string},now=Date.now()) {
  if(typeof reference!=='string'||!referencePattern.test(reference))return null;
  const {rows}=await c.query(`SELECT attribution FROM enrollment_record_attribution
    WHERE kind='consultation' AND record_id=:p1 FOR UPDATE`,[reference]);
  const source=await activeConsultation(c,rows[0]?.attribution,now,true);
  if(!source)return null;
  const links=source.salesLinks??[];
  const existing=links.find(link=>link.employeeId===employee.id);
  if(existing)return {salesReference:existing.reference};
  const link={
    reference:randomUUID(),
    employeeId:employee.id,
    displayName:employee.displayName?.trim()||employee.id,
  };
  await c.query(`UPDATE enrollment_record_attribution SET attribution=:p2
    WHERE kind='consultation' AND record_id=:p1`,[reference,{...source,salesLinks:[...links,link]}]);
  return {salesReference:link.reference};
}

export async function receptionSalesLink(db:Client,channel:'web'|'whatsapp',conversation:any,employee:{id:string;displayName?:string},now=Date.now()) {
  const touch=conversation.source?.last??conversation.source?.first??conversation.source;
  const page=new URL(chatLandingPage(conversation.attribution?.page)||'/chat','https://portal.invalid');
  const evidence=channel==='web'?metaSource(page.searchParams,page.pathname):whatsAppMetaSource(touch);
  const params=new URLSearchParams(evidence.status==='conflict'?{}:evidence.parameters);
  const original=channel==='web'?page.searchParams:new URLSearchParams(touch?.parameters??{});
  const language=original.get('lang');
  if(language&&['en','zh','id'].includes(language))params.set('lang',language);
  const entry=promotionEntryPoint(original.get('entry_point'));
  if(entry)params.set('entry_point',entry);
  const via=channel==='web'?'ai_chat':'whatsapp';
  params.set('enrollment_via',via);
  const surface=channel==='web'?page.pathname:touch?.landingPath;
  const origin=enrollmentConsultationSurfaces.find(path=>path===surface)??'/chat';
  const scope=JSON.stringify(['reception',channel,conversation.id,via]);
  const consultation=await createEnrollmentConsultation(db,params.toString(),scope,now,origin,scope,via);
  if(!consultation)return null;
  const link=await issueEnrollmentSalesLink(db,consultation.reference,employee,now);
  if(!link)return null;
  const source=await readConsultationReference(db,new URLSearchParams({consult_ref:consultation.reference}),now);
  if(!source)return null;
  return {...link,reference:consultation.reference,query:params.toString(),enrollmentLevels:source.source.enrollmentLevels};
}

function assistedAttribution(assisted:{reference:string;source:ConsultationSource},params:URLSearchParams,kind:string) {
  const {expiresAt,salesLinks,...source}=assisted.source;
  const refs=params.getAll(enrollmentSalesReferenceParameter);
  const link=kind==='order'&&refs.length===1?salesLinks?.find(link=>link.reference===refs[0]):undefined;
  return {...source,via:source.via??'whatsapp',consultationReference:assisted.reference,
    ...(link&&{salesAssistance:{employeeId:link.employeeId,displayName:link.displayName}})};
}

export async function recordEnrollmentAttribution(c:Client, kind:string, id:string, query:unknown) {
  const waTokens=promotionQuery(query).getAll('wa_context');
  const waToken=waTokens.length===1?waTokens[0]:null;
  if(waToken){
    await c.query('SAVEPOINT whatsapp_attribution');
    try{await attachWhatsAppEnrollment(c,waToken,kind,id);}
    catch(error){
      // A deadlock or lost connection must still retry/roll back the entire business transaction.
      if(['ER_LOCK_DEADLOCK','PROTOCOL_CONNECTION_LOST','ECONNRESET'].includes((error as any).code))throw error;
      await c.query('ROLLBACK TO SAVEPOINT whatsapp_attribution');
      await c.query("INSERT INTO portal_audit(actor,action,data) VALUES('system','whatsapp.enrollment_attribution.failed',:p1)",[{kind,id}]);
    }
  }
  const params=promotionQuery(query);
  const assisted=await readConsultationReference(c,params,Date.now(),true);
  const reportedSource=metaSource(params,'/enrollment');
  const attribution={...(assisted?assistedAttribution(assisted,params,kind):await enrollmentAttribution(c,params)),
    reportedSource,...(assisted?{sourceRelationship:'consultation_reference',
      firstReportedSource:assisted.source.firstReportedSource??assisted.source.reportedSource}:{}),
  };
  await c.query(`INSERT INTO enrollment_record_attribution(kind,record_id,attribution)
    VALUES(:p1,:p2,:p3) ON DUPLICATE KEY UPDATE record_id=record_id`, [kind,id,attribution]);
  await recordEnrollmentFirstTouch(c,kind,id);
}

/**
 * A CRM customer created by a learner's own enrollment has no earlier visit to credit, so its first
 * enrollment record's verified promotion becomes the customer's first touch, exactly as a site
 * registration records it. Existing, merged or already attributed customers are left unchanged.
 */
export async function recordEnrollmentFirstTouch(c:Client,kind:string,id:string) {
  const row=(await c.query(`SELECT r.lead_id,a.attribution FROM enrollment_customer_records r
    JOIN enrollment_record_attribution a ON a.kind=r.kind AND a.record_id=r.record_id
    WHERE r.kind=:p1 AND r.record_id=:p2`,[kind,id])).rows[0];
  const attribution=row?.attribution;
  if(attribution?.verified!==true||typeof attribution.promotionId!=='string')return false;
  const first=(await c.query(`SELECT kind,record_id FROM enrollment_customer_records WHERE lead_id=:p1
    ORDER BY created_at,kind,record_id LIMIT 1`,[row.lead_id])).rows[0];
  if(first?.kind!==kind||first.record_id!==id)return false;
  const profile=(await c.query('SELECT profile FROM portal_leads WHERE id=:p1 FOR UPDATE',[row.lead_id])).rows[0]?.profile;
  if(!profile||profile.entryPoint!=='enrollment'||profile.identityMergedInto||profile.campaignId||profile.campaign||profile.promotionLinkStatus)return false;
  const resolved=await resolvePromotion(c,attribution.promotionId,true);
  if(!resolved||resolved.campaign.code!==attribution.campaignId)return false;
  const {campaign,link}=resolved;
  await c.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[row.lead_id,{...profile,
    campaignId:campaign.code,campaign:campaign.name,rawPromotionLinkId:attribution.promotionId,promotionLinkId:link.id,
    promotionLinkStatus:'verified',promotionSnapshot:{...link},placement:link.medium}]);
  return true;
}

export async function readEnrollmentOrderSalesAssistance(c:Client,id:string):Promise<EnrollmentOrderSalesAssistance|undefined> {
  const {rows}=await c.query('SELECT attribution FROM enrollment_record_attribution WHERE kind=:p1 AND record_id=:p2',['order',id]);
  const attribution=rows[0]?.attribution;
  if(!attribution?.salesAssistance?.displayName)return;
  return {
    displayName:attribution.salesAssistance.displayName,
    landingPath:attribution.landingPath,
    promotionName:attribution.promotionName,
    campaign:attribution.campaign,
  };
}

export async function readEnrollmentSalesAssistanceReport(c:Client):Promise<EnrollmentSalesAssistanceRow[]> {
  // Financial facts are independent of notification delivery, retries and simulation.
  const {rows}=await c.query(`SELECT employee_id AS employeeId,MAX(CASE WHEN name_rank=1 THEN employee_name END) AS displayName,
    COUNT(*) AS applications,SUM(fully_paid) AS fullyPaid
    FROM (
      SELECT a.attribution->>'$.salesAssistance.employeeId' AS employee_id,
        a.attribution->>'$.salesAssistance.displayName' AS employee_name,
        ROW_NUMBER() OVER(PARTITION BY a.attribution->>'$.salesAssistance.employeeId' ORDER BY o.created_at DESC,o.id DESC) AS name_rank,
        ${enrollmentFirstPaidSql('o',':p1')} IS NOT NULL AS fully_paid
      FROM enrollment_record_attribution a JOIN enrollment_orders o ON o.id=a.record_id
      WHERE a.kind='order' AND JSON_TYPE(JSON_EXTRACT(a.attribution,'$.salesAssistance.employeeId'))='STRING'
    ) ranked
    GROUP BY employee_id ORDER BY fullyPaid DESC,applications DESC,employee_id`,[metaEnvironment()]);
  return rows.map(row=>({...row,applications:Number(row.applications),fullyPaid:Number(row.fullyPaid)}));
}
