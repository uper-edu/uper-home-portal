import {promotionEvidenceKeys,enrollmentConsultationParameter,type EnrollmentConsultationSurface} from './promotionNavigation';
export const legacyWhatsAppNumber='6281116612062';
/** Use only source declarations in this URL; matching cookies and customer records are never copied. */
export function publicWhatsAppEntryUrl(message='',source='',surface:EnrollmentConsultationSurface='/enrollment',language='en'){
 const incoming=new URLSearchParams(source),safe=new URLSearchParams();
 for(const key of [...promotionEvidenceKeys,enrollmentConsultationParameter])for(const value of incoming.getAll(key).slice(0,4))safe.append(key,value.slice(0,191));
 const params=new URLSearchParams({surface,language});
 if(safe.size)params.set('source',safe.toString());
 if(message)params.set('message',message.slice(0,3500));
 return '/go/whatsapp/website?'+params;
}

export function currentPublicWhatsAppEntryUrl(message='',surface:EnrollmentConsultationSurface='/enrollment',language='en'){
 return publicWhatsAppEntryUrl(message,typeof window==='undefined'?'':window.location.search,surface,language);
}
