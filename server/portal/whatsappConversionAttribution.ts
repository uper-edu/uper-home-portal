import {openMetaData,metaContact} from './metaConversions.ts';
import {confirmedBrowserHandoff} from './conversionJourney.ts';
import {createHash} from 'node:crypto';
import {hasMetaSource,metaSource,type MetaSource} from '../../src/utils/metaConversions.ts';
import {validCtwaClick,usableCtwaMatching,whatsAppMetaSource} from '../../src/utils/metaWhatsApp.ts';
import {readWhatsAppEnrollmentSource} from './whatsappEnrollment.ts';
import {waEnvironment,readWhatsAppSettings} from './whatsappSettings.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
export function whatsAppSourceToken(query:unknown){
 if(typeof query!=='string'||query.length>16000)return;
 try{const params=query.startsWith('/')?new URL(query,'https://uper.invalid').searchParams:new URLSearchParams(query),tokens=params.getAll('wa_context');return tokens.length===1?tokens[0]:undefined;}catch{return;}
}
type Scope={query?:unknown;record?:{kind:'order'|'waitlist';id:string};leadId?:string|null;phoneHash?:string};
/** Staff and customer-confirmed transactions can resolve an observed channel identity
 * without a website Lead snapshot or a forwarded URL token. Caller checks CRM access.
 */
export async function readWhatsAppCustomerAttribution(db:Db,leadId:string,phoneHash:string|undefined,clock=new Date()){
 if(!phoneHash)return null;
 const customer=await canonicalIdentity(db,leadId);
 if(!customer||customer.profile.identityLifecycle==='pending')return null;
 const conversation=(await db.query(`SELECT c.id,c.lead_id,c.source,i.data FROM whatsapp_conversations c
  JOIN whatsapp_identities i ON i.environment=c.environment AND i.id=c.identity_id
  JOIN portal_leads l ON l.id=c.lead_id
  WHERE c.environment=:p1 AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2)
   AND SHA2(i.data->>'$.waId',256)=:p3 ORDER BY c.updated_at DESC,c.id LIMIT 1`,[waEnvironment(),customer.id,phoneHash])).rows[0];
 if(!conversation)return null;
 return await confirmedWhatsAppAttribution(db,{conversation_id:conversation.id,source:conversation.source},customer.id,phoneHash,clock);
}
/** The link may prove acquisition, but only a canonical, non-conflicting customer binding
 * plus the submitting contact's observed WhatsApp phone allows personal click matching.
 */
export async function readWhatsAppConversionAttribution(db:Db,input:Scope,clock=new Date()){
 const env=waEnvironment(),token=whatsAppSourceToken(input.query);
 const source=token?await readWhatsAppEnrollmentSource(db,token,clock):input.record?(await db.query('SELECT conversation_id,source FROM whatsapp_enrollment_links WHERE environment=:p1 AND kind=:p2 AND record_id=:p3',[env,input.record.kind,input.record.id])).rows[0]:undefined;
 if(!source)return null;
 return await confirmedWhatsAppAttribution(db,source,input.leadId,input.phoneHash,clock);
}
async function confirmedWhatsAppAttribution(db:Db,source:any,leadId:string|null|undefined,phoneHash:string|undefined,clock:Date){
 const env=waEnvironment();
 const first=whatsAppMetaSource(source.source?.first??source.source),last=whatsAppMetaSource(source.source?.last??source.source);
 const result:{first:MetaSource;last:MetaSource;matching:Record<string,string>;status:string}={first,last,matching:{},status:'source_only'};
 if(!leadId||!phoneHash)return result;
 const conversation=(await db.query('SELECT c.lead_id,i.data FROM whatsapp_conversations c JOIN whatsapp_identities i ON i.environment=c.environment AND i.id=c.identity_id WHERE c.environment=:p1 AND c.id=:p2',[env,source.conversation_id])).rows[0];
 if(!conversation?.lead_id||!/^\d{6,20}$/.test(conversation.data?.waId??'')||hash(conversation.data.waId)!==phoneHash)return {...result,status:'contact_mismatch'};
 const customer=await canonicalIdentity(db,leadId),owner=await canonicalIdentity(db,conversation.lead_id);
 if(!customer||customer.id!==owner?.id||customer.profile.identityLifecycle==='pending'||owner.profile.identityLifecycle==='pending')return {...result,status:'identity_unconfirmed'};
  if(typeof customer.profile.age==='number'&&customer.profile.age<18)return {...result,status:'known_child'};
 if((await db.query("SELECT lead_id,candidate_id FROM identity_candidates WHERE (lead_id=:p1 OR candidate_id=:p1) AND decision IN ('pending','different','shared')",[customer.id])).rows.length)return {...result,status:'identity_conflict'};
 const settings=await readWhatsAppSettings(db);
 for(const candidate of [source.source?.last,source.source?.first,source.source]){
  if(candidate?.source_type!=='ad'||!/^\d{1,32}$/.test(candidate.source_id??'')||!validCtwaClick(candidate.ctwa_clid))continue;
  const observed=crmInstant(candidate.observedAt);if(!observed)continue;
  const matching={ctwa_clid:candidate.ctwa_clid,whatsapp_business_account_id:settings.wabaId,ctwa_observed_at:observed.toISOString(),ctwa_phone_hash:phoneHash,ctwa_ad_id:candidate.source_id};
  if(usableCtwaMatching(matching,clock.getTime()))return {...result,matching,status:'confirmed'};
 }
 for(const candidate of [source.source?.last,source.source?.first,source.source]){
  if(candidate?.kind!=='first_party_entry'||candidate.status==='conflict'||!candidate.entryId||typeof candidate.clicks!=='string')continue;
  let packet:Record<string,string>;try{packet=openMetaData(env,candidate.entryId,candidate.clicks);}catch{continue;}
  const contact=metaContact({email:customer.profile.email,phone:customer.profile.whatsapp??customer.profile.phone,age:customer.profile.age});
  const matching=await confirmedBrowserHandoff(db,packet,customer.id,contact,clock);
  if(Object.keys(matching).length)return {...result,matching,status:'confirmed'};
 }
 return {...result,status:'click_unavailable'};
}
/** An explicit current website source wins; the original WhatsApp source remains first-touch. */
export function mergeWhatsAppAcquisition(source:MetaSource,linked:{first:MetaSource;last:MetaSource;status:string}|null){
 const bound=linked&&['confirmed','click_unavailable'].includes(linked.status);
 const referral=linked&&!bound?{...metaSource('utm_source=whatsapp&utm_medium=referral','/enrollment'),sourceRelationship:linked.status,referralSource:{first:linked.first,last:linked.last}}:undefined;
 // A forwarded link is evidence about the link, not proof that this customer
 // clicked the original ad. Preserve that distinction in internal first touch too.
 return {last:hasMetaSource(source)?source:bound?linked.last:referral??source,first:bound&&hasMetaSource(linked.first)?linked.first:undefined};
}
