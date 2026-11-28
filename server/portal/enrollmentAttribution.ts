import {createHash} from 'node:crypto';
import {promotionAttribution,resolvePromotion} from './attribution.ts';
import { enrollmentConsultationParameter, enrollmentConsultationSurfaces, metaAdAttribution, promotionEntryPoint, promotionEvidenceKeys, promotionIdentity, promotionKindForMedium, type EnrollmentConsultationSurface } from '../../src/utils/promotionNavigation.ts';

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
    metaAds:Object.keys(metaAds).length?metaAds:undefined,
    evidence:promotionEvidenceKeys.flatMap(key=>params.getAll(key).slice(0,4).map(value=>({key,value:value.slice(0,191)}))),
  };
}

type OrderAttribution=Awaited<ReturnType<typeof enrollmentAttribution>>;
type ConsultationSource=Partial<OrderAttribution>&{
  verified:boolean; expiresAt:number; consultationSurface?:EnrollmentConsultationSurface;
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

export async function createEnrollmentConsultation(c:Client, query:unknown, visitor:string, now=Date.now(), surfaceInput?:unknown) {
  const params=promotionQuery(query);
  const inherited=await readConsultationReference(c,params,now);
  if(inherited)return {code:inherited.reference.slice(0,13).toUpperCase()};
  const surface=enrollmentConsultationSurfaces.find(value=>value===surfaceInput);
  const attribution=await enrollmentAttribution(c,params);
  const verified=attribution.verified&&!!attribution.promotionId;
  if(!verified&&!surface)return null;
  const source:ConsultationSource={
    ...(verified?attribution:{entry:attribution.entry,lang:attribution.lang,verified:false}),
    expiresAt:now+consultationLifetime,consultationSurface:surface,
  };
  // A retry in the same UTC day keeps the original source and does not create a second row.
  const digest=createHash('sha256').update(JSON.stringify(['enrollment-consultation',visitor,verified?attribution.promotionId:surface,
    Math.floor(now/86_400_000)])).digest('hex');
  const reference=[digest.slice(0,8),digest.slice(8,12),digest.slice(12,16),digest.slice(16,20),digest.slice(20,32)].join('-');
  await c.query(`INSERT INTO enrollment_record_attribution(kind,record_id,attribution)
    VALUES('consultation',:p1,:p2) ON DUPLICATE KEY UPDATE record_id=record_id`,
  [reference,source]);
  return {code:reference.slice(0,13).toUpperCase()};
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
    campaign:source.campaign,source:source.source};
}

export async function recordEnrollmentAttribution(c:Client, kind:string, id:string, query:unknown) {
  const params=promotionQuery(query);
  const assisted=await readConsultationReference(c,params,Date.now(),true);
  const attribution=assisted
    ? {...assisted.source,expiresAt:undefined,via:'whatsapp',consultationReference:assisted.reference}
    : await enrollmentAttribution(c,params);
  await c.query(`INSERT INTO enrollment_record_attribution(kind,record_id,attribution)
    VALUES(:p1,:p2,:p3) ON DUPLICATE KEY UPDATE record_id=record_id`, [kind,id,attribution]);
}
