import {createEnrollmentConsultation} from './enrollmentAttribution.ts';
import {createWhatsAppEnrollmentContext} from './whatsappEnrollment.ts';
import {consultationSource,type ConsultationDb} from './consultationRecords.ts';
import {waEnvironment} from './whatsappSettings.ts';
/** Source continuity only. A forwarded email never proves contact identity,
 * reads personal data or authorizes any historical order. No conversion here. */
export async function consultationEmailLink(db:ConsultationDb,record:any,serviceId:string,language:string,origin:string,classIds:string[]=[]){
 const source=await consultationSource(db,record.channel,record.conversation_id);
 const target=new URL('/enrollment',origin);target.searchParams.set('lang',language);
 if(record.channel==='whatsapp'&&classIds.length){
  const link=new URL(await createWhatsAppEnrollmentContext(db,source,classIds[0]));
  target.searchParams.set('wa_context',link.searchParams.get('wa_context')!);
  target.searchParams.set('enrollment_via','whatsapp');
 }
 const page=record.channel==='web'&&typeof (source.attribution as any)?.page==='string'?(source.attribution as any).page:'/chat';
 const original=new URL(page,'https://example.invalid');
 original.searchParams.set('lang',language);
 if(record.channel==='web')original.searchParams.set('enrollment_via','ai_chat');
 const reference=await createEnrollmentConsultation(db,original.searchParams.toString(),'mail:'+serviceId,Date.now(),'/chat','mail:'+serviceId);
 if(reference){
  target.searchParams.set('consult_ref',reference.reference);
  await db.query("UPDATE enrollment_record_attribution SET attribution=JSON_SET(attribution,'$.emailTouch',:p2) WHERE kind='consultation' AND record_id=:p1",[reference.reference,{environment:waEnvironment(),serviceId,channel:'email'}]);
 }
 return target.href;
}
