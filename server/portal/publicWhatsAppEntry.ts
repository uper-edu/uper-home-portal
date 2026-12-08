import {readWhatsAppSettings} from './whatsappSettings.ts';
import {createWhatsAppEntry} from './whatsappEntry.ts';
import {createEnrollmentConsultation} from './enrollmentAttribution.ts';
import {consultationObservationKey,recordMetaConsultationSource} from './metaConversions.ts';
import {enrollmentConsultationSurfaces} from '../../src/utils/promotionNavigation.ts';
import {legacyWhatsAppNumber} from '../../src/utils/publicWhatsAppEntry.ts';

/** Public navigation only: neither opening a link nor its code proves identity or a message send. */
export async function publicWhatsAppDestination(db:any,visitor:string,input:any){
 const source=typeof input?.source==='string'&&input.source.length<=4096?input.source:'';
 const surface=enrollmentConsultationSurfaces.find(value=>value===input?.surface)??'/enrollment';
 const message=typeof input?.message==='string'?input.message.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,3500):'';
 const settings=await readWhatsAppSettings(db);
 if(settings.websiteDestination==='cloud_api'){
  const href=await createWhatsAppEntry(db,new URLSearchParams(source),visitor,new Date(),message);
  return {consultation:null,href};
 }
 const consultation=await createEnrollmentConsultation(db,source,visitor,Date.now(),surface,consultationObservationKey());
 if(consultation)await recordMetaConsultationSource(db,consultation.reference,visitor,source,surface);
 const label=input?.language==='zh'?'咨询编号':input?.language==='id'?'Kode konsultasi':'Consultation code';
 const url=new URL('https://wa.me/'+legacyWhatsAppNumber);
 if(message||consultation)url.searchParams.set('text',[message,consultation&&label+' '+consultation.code].filter(Boolean).join('\n'));
 return {consultation:consultation?{code:consultation.code}:null,href:url.href};
}
