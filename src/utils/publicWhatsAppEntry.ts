import {promotionEvidenceKeys,promotionParameters,enrollmentConsultationParameter,type EnrollmentConsultationSurface} from './promotionNavigation';
export const legacyWhatsAppNumber='6281116612062';
/** Use only source declarations in this URL; matching cookies and customer records are never copied. */
export function publicWhatsAppEntryUrl(message='',source='',surface:EnrollmentConsultationSurface='/enrollment',language='en',orderId?:string){
 const incoming=new URLSearchParams(source),safe=new URLSearchParams();
 for(const key of [...promotionEvidenceKeys,enrollmentConsultationParameter])for(const value of incoming.getAll(key).slice(0,4))safe.append(key,value.slice(0,191));
 const params=new URLSearchParams({surface,language});
 if(orderId)params.set('orderId',orderId);
 if(safe.size)params.set('source',safe.toString());
 if(message)params.set('message',message.slice(0,3500));
 return '/go/whatsapp/website?'+params;
}

export function currentPublicWhatsAppEntryUrl(message='',surface:EnrollmentConsultationSurface='/enrollment',language='en'){
 return publicWhatsAppEntryUrl(message,typeof window==='undefined'?'':window.location.search,surface,language);
}

/** Official consultation links in public content use the current page context, never content-supplied attribution. */
export function publicWhatsAppContentEntryUrl(href:string,source:string,language='en',surface:EnrollmentConsultationSurface='/chat'){
 let target:URL;try{target=new URL(href,'https://uperedu.com');}catch{return href;}
 if(target.username||target.password)return href;
 if(target.origin==='https://uperedu.com'&&target.pathname==='/go/whatsapp/website')
  return publicWhatsAppEntryUrl(target.searchParams.get('message')??'',source,surface,language);
 if(target.origin==='https://wa.me'&&target.pathname==='/'+legacyWhatsAppNumber||
   ['https://api.whatsapp.com','https://web.whatsapp.com'].includes(target.origin)&&target.pathname==='/send'&&target.searchParams.get('phone')?.replace(/[^0-9]/g,'')===legacyWhatsAppNumber)
  return publicWhatsAppEntryUrl(target.searchParams.get('text')??'',source,surface,language);
 return href;
}

/** Current declared acquisition wins as a whole; never mix IDs from different visits.
 * A conversation's own origin is the fallback, not an assistant-authored URL. */
export function publicWhatsAppSource(current:string,origin=''){
 const incoming=new URLSearchParams(current),previous=new URLSearchParams(origin);
 const declared=promotionParameters.some(key=>incoming.has(key));
 const selected=declared?incoming:previous;
 const safe=new URLSearchParams();
 for(const key of [...promotionEvidenceKeys,enrollmentConsultationParameter])for(const value of selected.getAll(key).slice(0,4))safe.append(key,value.slice(0,191));
 if(!declared)for(const key of ['lang','entry_point'])if(incoming.has(key)){safe.delete(key);for(const value of incoming.getAll(key).slice(0,4))safe.append(key,value.slice(0,191));}
 return safe.toString();
}
