import type {Request} from 'express';
import {guestOrderEmail} from './enrollmentGuestAccess.ts';
import {readWhatsAppEnrollmentSource} from './whatsappEnrollment.ts';
import {waEnvironment,readWhatsAppSettings} from './whatsappSettings.ts';
import {createWhatsAppEntry} from './whatsappEntry.ts';
import {createEnrollmentConsultation} from './enrollmentAttribution.ts';
import {consultationObservationKey,consultationObservedSource,recordMetaConsultationSource} from './metaConversions.ts';
import {enrollmentConsultationSurfaces,promotionEvidenceKeys} from '../../src/utils/promotionNavigation.ts';
import {hasMetaSource} from '../../src/utils/metaConversions.ts';
import {ownedBrowserJourney} from './conversionJourney.ts';
import {legacyWhatsAppNumber,whatsAppReturnContext} from '../../src/utils/publicWhatsAppEntry.ts';

/** Public contact projection: no credentials, account identifiers, visitor or attribution writes. */
export async function publicWhatsAppContact(db:any,input?:{returnContext?:unknown}){
 const settings=await readWhatsAppSettings(db);
 if(input?.returnContext!==undefined){
  if(!await readWhatsAppEnrollmentSource(db,input.returnContext))return {displayNumber:null};
 }else if(settings.websiteDestination!=='cloud_api')return {displayNumber:'+62 811-1661-2062'};
 const number=typeof settings.displayNumber==='string'?settings.displayNumber.replace(/[^0-9]/g,''):'';
 return {displayNumber:settings.phoneNumberId&&/^\d{6,20}$/.test(number)?'+'+number:null};
}

/** Public navigation only: neither opening a link nor its code proves identity or a message send. */
export async function publicWhatsAppDestination(db:any,visitor:string,input:any,request?:Request){
 let source=typeof input?.source==='string'&&input.source.length<=4096?input.source:'';
 const surface=enrollmentConsultationSurfaces.find(value=>value===input?.surface)??'/enrollment';
 const message=typeof input?.message==='string'?input.message.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,3500):'';
 const settings=await readWhatsAppSettings(db);
 const sourceReturn=whatsAppReturnContext(source),returnContext=Object.hasOwn(input??{},'returnContext')?input.returnContext:sourceReturn;
 if(sourceReturn!==undefined&&returnContext!==sourceReturn)throw Object.assign(Error('whatsapp_return_unavailable'),{status:410});
 let orderConversation:string|undefined;
 let orderLead:string|undefined;
 // The order number is a reference only. Resolve its source after the existing
 // email/guest-cookie authorization, never by trusting a query parameter.
 if(input?.orderId){
  if(!request||typeof input.orderId!=='string'||!/^[a-f0-9-]{36}$/.test(input.orderId))throw Object.assign(Error('enrollment_order_not_found'),{status:404});
  await guestOrderEmail(db,{headers:request.headers,get:request.get.bind(request),params:{id:input.orderId}},undefined,true);
  const stored=(await db.query("SELECT attribution FROM enrollment_record_attribution WHERE kind='order' AND record_id=:p1",[input.orderId])).rows[0]?.attribution;
  const params=new URLSearchParams(source);
  if(!hasMetaSource(consultationObservedSource(source,surface))&&!params.has('consult_ref')){
   for(const item of stored?.evidence??stored?.reportedSource?.evidence??[])if((promotionEvidenceKeys as readonly string[]).includes(item.key)&&typeof item.value==='string'&&item.value.length<=191)params.append(item.key,item.value);
   if(stored?.consultationReference)params.set('consult_ref',stored.consultationReference);
   source=params.toString();
  }
  orderLead=(await db.query("SELECT lead_id FROM enrollment_customer_records WHERE kind='order' AND record_id=:p1",[input.orderId])).rows[0]?.lead_id;
  orderConversation=(await db.query("SELECT conversation_id FROM whatsapp_enrollment_links WHERE environment=:p1 AND kind='order' AND record_id=:p2",[waEnvironment(),input.orderId])).rows[0]?.conversation_id;
 }
 // Existing order authorization above is independent of this source-only route reference.
 // A return never creates a customer, rewrites the ad source or opens a Meta free-entry window.
 if(returnContext!==undefined||orderConversation){
  const linked=returnContext!==undefined?await readWhatsAppEnrollmentSource(db,returnContext):{conversation_id:orderConversation};
  const number=typeof settings.displayNumber==='string'?settings.displayNumber.replace(/[^0-9]/g,''):'';
  if(!linked||!settings.phoneNumberId||!/^\d{6,20}$/.test(number))throw Object.assign(Error('whatsapp_return_unavailable'),{status:410});
  const url=new URL('https://wa.me/'+number);if(message)url.searchParams.set('text',message);
  return {consultation:null,href:url.href};
 }
 const history=await ownedBrowserJourney(db,visitor,orderLead);
 const declared=consultationObservedSource(source,surface);
 // A fallback GET has no marketing headers. Reuse the matching browser observation
 // time rather than turning an old click into a new one on every contact link.
 const sameHistory=history.last&&JSON.stringify(Object.entries(declared.parameters).sort())===JSON.stringify(Object.entries(history.last.parameters).sort())&&JSON.stringify(declared.conflicts)===JSON.stringify(history.last.conflicts);
 const observed=hasMetaSource(declared)?{...declared,...(!declared.observedAt&&sameHistory&&history.last?.observedAt?{observedAt:history.last.observedAt}:{})}:new URLSearchParams(source).has('consult_ref')?undefined:history.last;
 if(observed&&!hasMetaSource(declared)){
  const params=new URLSearchParams(source);
  for(const item of observed.evidence??Object.entries(observed.parameters).map(([key,value])=>({key,value:value!})))params.append(item.key,item.value);
  source=params.toString();
 }
 const consultation=await createEnrollmentConsultation(db,source,visitor,Date.now(),surface,consultationObservationKey());
 if(consultation)await recordMetaConsultationSource(db,consultation.reference,visitor,source,surface,observed);
 if(settings.websiteDestination==='cloud_api'){
  const captured=await ownedBrowserJourney(db,visitor,orderLead),params=new URLSearchParams(source);
  if(consultation)params.set('consult_ref',consultation.reference);
  const href=await createWhatsAppEntry(db,params,visitor,new Date(),message,{observedAt:observed?.observedAt,surface,owner:captured.owner,journeyIds:captured.journeyIds});
  return {consultation:consultation?{code:consultation.code}:null,href};
 }
 const label=input?.language==='zh'?'咨询编号':input?.language==='id'?'Kode konsultasi':'Consultation code';
 const url=new URL('https://wa.me/'+legacyWhatsAppNumber);
 if(message||consultation)url.searchParams.set('text',[message,consultation&&label+' '+consultation.code].filter(Boolean).join('\n'));
 return {consultation:consultation?{code:consultation.code}:null,href:url.href};
}
