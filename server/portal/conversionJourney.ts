import {conversionSourceProjection} from '../../src/utils/conversionSourceProjection.ts';
import {createHash,randomUUID} from 'node:crypto';
import {metaSourceFromHeader,hasMetaSource,metaRetentionMs,type MetaSource} from '../../src/utils/metaConversions.ts';
import {metaEnvironment,type MetaDb} from './metaConversionSettings.ts';
import {sealMetaData,openMetaData,usableMetaIdentifier,metaContact} from './metaConversions.ts';
import {sameConversionContact,freshConversionMatching} from '../../src/utils/conversionMatching.ts';
import {preserveCtwaMatching} from '../../src/utils/metaWhatsApp.ts';
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const captureId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const browserJourneyOwner=(visitor:string)=>hash(JSON.stringify(['uper-source-visitor-v1',metaEnvironment(),visitor]));
const fail=(message:string,status=400):never=>{throw Object.assign(Error(message),{status});};
export type BrowserJourney={id:string;first_source:MetaSource;last_source:MetaSource;payload:string;lead_id:string|null;created_at:unknown;business_kind?:string;business_id?:string};
/** A real browser observation only. This creates no customer, qualification, order or event. */
export async function captureBrowserJourney(db:MetaDb,visitor:string,body:any,browser:Record<string,string>,clock=new Date()){
 if(!captureId.test(body?.captureId??'')||typeof body.source!=='string'||body.source.length>8192)fail('marketing_source_invalid');
 const source=metaSourceFromHeader(body.source,clock.getTime()),at=Date.parse(source.observedAt??'');
 if(!Number.isFinite(at))fail('marketing_source_time_invalid');
 const clicks:Record<string,string>={};
 for(const key of ['gclid','gbraid','wbraid','ttclid']){
  const value=body.clicks?.[key];if(value===undefined)continue;
  if(typeof value!=='string'||!value||value.length>1000||/[\x00-\x20\x7f]/.test(value))fail('marketing_source_invalid');
  clicks[key]=value;
 }
 if(!hasMetaSource(source)&&!Object.keys(clicks).length&&!usableMetaIdentifier(browser.fbc,'fbc',clock.getTime()))return {state:'empty' as const};
 const env=metaEnvironment(),owner=browserJourneyOwner(visitor),key=owner+':'+body.captureId;
 // Do not gap-lock an absent unique key: two tabs inserting the same capture
 // would deadlock in the default MySQL isolation. The unique upsert arbitrates.
 const prior=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='visitor_source' AND business_id=:p2",[env,key])).rows[0];
 const inputDigest=hash(JSON.stringify([source,clicks]));
 if(prior){
  let matching:Record<string,string>;try{matching=openMetaData(env,prior.id,prior.payload);}catch{return {state:'unavailable' as const};}
  if(matching.visitorDigest!==owner||matching.inputDigest!==inputDigest)fail('marketing_source_request_conflict',409);
  return {state:'saved' as const,receipt:prior.id};
 }
 const count=Number((await db.query("SELECT COUNT(*) n FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='visitor_source' AND business_id LIKE :p2 AND created_at>:p3",[env,owner+':%',new Date(clock.getTime()-3600000)])).rows[0]?.n??0);
 if(count>=120)fail('marketing_source_rate_limited',429);
 const id=randomUUID(),matching={...browser,...clicks,visitorDigest:owner,inputDigest,capturedAt:new Date(at).toISOString(),identifierProvenance:JSON.stringify({metaCookieContext:{fbc:browser.fbc?'browser_cookie':undefined,fbp:browser.fbp?'browser_cookie':undefined},urlClickFields:Object.keys(clicks)})};
 const payload=sealMetaData(env,id,matching);
 await db.query(`INSERT INTO meta_conversion_touches(environment,id,business_kind,business_id,lead_id,first_source,last_source,consent_id,payload,created_at,updated_at)
  VALUES(:p1,:p2,'visitor_source',:p3,NULL,:p4,:p4,NULL,:p5,:p6,:p7)
  ON DUPLICATE KEY UPDATE id=id`,[env,id,key,source,payload,clock,new Date(at)]);
 const saved=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='visitor_source' AND business_id=:p2 FOR UPDATE",[env,key])).rows[0];
 if(!saved?.payload||openMetaData(env,saved.id,saved.payload).inputDigest!==inputDigest)fail('marketing_source_request_conflict',409);
 return {state:'saved' as const,receipt:String(saved.id)};
}
/** The cookie proves this browser, never access to existing customer or order records.
 * An observation binds once. Another contact sharing a browser cannot claim it later.
 */
export async function bindBrowserJourney(db:MetaDb,visitor:string,leadId:string,contact:Record<string,string>,clock=new Date()){
 if(!contact.em&&!contact.ph)return [];
 const env=metaEnvironment(),owner=browserJourneyOwner(visitor);
 const rows=(await db.query(`SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='visitor_source'
  AND business_id LIKE :p2 AND created_at>:p3 ORDER BY created_at,id LIMIT 64 FOR UPDATE`,[env,owner+':%',new Date(clock.getTime()-metaRetentionMs)])).rows as BrowserJourney[];
 const accepted:BrowserJourney[]=[];
 for(const row of rows){
  if(row.lead_id&&row.lead_id!==leadId){
   const {canonicalIdentity}=await import('./identityConsolidation.ts');
   const current=await canonicalIdentity(db,leadId),previous=await canonicalIdentity(db,row.lead_id);
   if(!current||current.id!==previous?.id)continue;
  }
  let matching:Record<string,string>;try{matching=openMetaData(env,row.id,row.payload);}catch{continue;}
  if(matching.visitorDigest!==owner||!freshConversionMatching(matching,clock.getTime()))continue;
  if(!row.lead_id){
   const payload=sealMetaData(env,row.id,{...matching,...contact});
   await db.query('UPDATE meta_conversion_touches SET lead_id=:p3,payload=:p4 WHERE environment=:p1 AND id=:p2 AND lead_id IS NULL',[env,row.id,leadId,payload]);
   accepted.push({...row,lead_id:leadId,payload});
  }else accepted.push(row);
 }
 return accepted;
}

/** Browser-only recovery before qualification. A visitor cookie does not entitle
 * another contact to matching data that has already been bound to a customer. */
export async function ownedBrowserJourney(db:MetaDb,visitor:string,leadId?:string,clock=new Date()){
 const env=metaEnvironment(),owner=browserJourneyOwner(visitor),matching:Record<string,string>={};
 const rows=(await db.query(`SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND business_kind='visitor_source'
  AND business_id LIKE :p2 AND updated_at>:p3 ORDER BY updated_at DESC,id LIMIT 64`,[env,owner+':%',new Date(clock.getTime()-metaRetentionMs)])).rows as BrowserJourney[];
 const eligible:BrowserJourney[]=[];
 for(const row of rows){
  let boundContact:Record<string,string>|undefined;
  if(row.lead_id){
   if(!leadId)continue;
   const {canonicalIdentity}=await import('./identityConsolidation.ts');
   const current=await canonicalIdentity(db,leadId),previous=await canonicalIdentity(db,row.lead_id);
   if(!current||current.id!==previous?.id||current.profile.identityLifecycle==='pending')continue;
   boundContact=metaContact({email:current.profile.email,phone:current.profile.whatsapp??current.profile.phone,age:current.profile.age});
  }
  let data:Record<string,string>;try{data=openMetaData(env,row.id,row.payload);}catch{continue;}
  if(data.visitorDigest!==owner||!freshConversionMatching(data,clock.getTime())||boundContact&&!sameConversionContact(boundContact,data))continue;
  eligible.push(row);
  for(const key of ['fbc','fbp'] as const)if(!matching[key]&&usableMetaIdentifier(data[key],key,clock.getTime()))matching[key]=data[key];
 }
 const withSource=eligible.filter(row=>hasMetaSource(row.last_source));
 return {matching,last:withSource[0]?.last_source,first:withSource.at(-1)?.first_source,owner,journeyIds:eligible.map(row=>row.id),projection:conversionSourceProjection(eligible)};
}

/** Every closing adapter reads the same canonical customer's source evidence.
 * This never authorizes a customer operation and never changes identity links.
 */
export async function customerConversionHistory(db:MetaDb,leadId:string,contact:Record<string,string>,clock=new Date()){
 const empty={rows:[] as BrowserJourney[],matching:{} as Record<string,string>,first:undefined as MetaSource|undefined,last:undefined as MetaSource|undefined,projection:conversionSourceProjection([])};
 if(!contact.em&&!contact.ph)return empty;
 const {canonicalIdentity}=await import('./identityConsolidation.ts');const customer=await canonicalIdentity(db,leadId);
 if(!customer||customer.profile.identityLifecycle==='pending'||typeof customer.profile.age==='number'&&customer.profile.age<18)return empty;
 const conflicts=(await db.query("SELECT lead_id,candidate_id FROM identity_candidates WHERE (lead_id=:p1 OR candidate_id=:p1) AND decision IN ('pending','different','shared')",[customer.id])).rows;
 if(conflicts.length)return empty;
 const rows=(await db.query(`SELECT t.* FROM meta_conversion_touches t JOIN portal_leads l ON l.id=t.lead_id
  WHERE t.environment=:p1 AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2)
   AND t.business_kind IN ('lead','visitor_source','demand','waitlist','source') AND t.updated_at>:p3
  ORDER BY t.updated_at DESC,t.id LIMIT 128`,[metaEnvironment(),customer.id,new Date(clock.getTime()-metaRetentionMs)])).rows as BrowserJourney[];
 const eligible=rows.flatMap(row=>{try{const matching=openMetaData(metaEnvironment(),row.id,row.payload);return sameConversionContact(contact,matching)&&freshConversionMatching(matching,clock.getTime())?[{row,matching}]:[];}catch{return [];}});
 const matching:Record<string,string>={...contact};
 for(const kind of ['fbc','fbp'] as const){
  const latest=eligible.map(e=>e.matching[kind]).filter(value=>usableMetaIdentifier(value,kind,clock.getTime())).sort((a,b)=>Number(b.split('.')[2])-Number(a.split('.')[2]))[0];
  if(latest)matching[kind]=latest;
 }
 for(const evidence of [...eligible].sort((a,b)=>Date.parse(b.matching.ctwa_observed_at??'')-Date.parse(a.matching.ctwa_observed_at??'')))preserveCtwaMatching(matching,evidence.matching,clock.getTime());
 const time=(source:MetaSource,row:BrowserJourney)=>Date.parse(source.observedAt??'')||(row.created_at instanceof Date?row.created_at.getTime():Date.parse(String(row.created_at).replace(' ','T').replace(/Z?$/,'Z')))||0;
 const first=eligible.filter(e=>hasMetaSource(e.row.first_source)).sort((a,b)=>time(a.row.first_source,a.row)-time(b.row.first_source,b.row))[0]?.row.first_source;
 const last=eligible.filter(e=>hasMetaSource(e.row.last_source)).sort((a,b)=>time(b.row.last_source,b.row)-time(a.row.last_source,a.row))[0]?.row.last_source;
 return {rows:eligible.map(e=>e.row),matching,first,last,projection:conversionSourceProjection(eligible.map(e=>e.row))};
}

/** An opaque WhatsApp link alone cannot release browser matching identifiers.
 * Its original browser observation must already belong to this same contact. */
export async function confirmedBrowserHandoff(db:MetaDb,packet:Record<string,string>,leadId:string,contact:Record<string,string>,clock=new Date()){
 const matching:Record<string,string>={};
 if(!/^[a-f0-9]{64}$/.test(packet.browserOwner??'')||(!contact.em&&!contact.ph))return matching;
 let ids:unknown;try{ids=JSON.parse(packet.journeyIds);}catch{return matching;}
 if(!Array.isArray(ids)||ids.length>64||!ids.every(id=>typeof id==='string'&&captureId.test(id)))return matching;
 const {canonicalIdentity}=await import('./identityConsolidation.ts');
 const customer=await canonicalIdentity(db,leadId);
 if(!customer||customer.profile.identityLifecycle==='pending'||typeof customer.profile.age==='number'&&customer.profile.age<18)return matching;
 for(const id of new Set(ids as string[])){
  const row=(await db.query("SELECT * FROM meta_conversion_touches WHERE environment=:p1 AND id=:p2 AND business_kind='visitor_source'",[metaEnvironment(),id])).rows[0];
  if(!row?.lead_id||!row.business_id?.startsWith(packet.browserOwner+':'))continue;
  const owner=await canonicalIdentity(db,row.lead_id);if(owner?.id!==customer.id)continue;
  let data:Record<string,string>;try{data=openMetaData(metaEnvironment(),row.id,row.payload);}catch{continue;}
  if(data.visitorDigest!==packet.browserOwner||!freshConversionMatching(data,clock.getTime())||!sameConversionContact(contact,data))continue;
  for(const key of ['fbc','fbp'] as const)if(!matching[key]&&usableMetaIdentifier(data[key],key,clock.getTime()))matching[key]=data[key];
 }
 return matching;
}
