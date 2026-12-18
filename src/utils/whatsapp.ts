import {enrollmentWhatsAppDefaults,enrollmentWhatsAppSettings,type EnrollmentWhatsAppSettings} from './enrollmentWhatsAppNotifications.ts';
/** Transport identity is not a CRM identity or an order access grant. */
export type WhatsAppMode = 'simulation'|'test'|'live';
export type WhatsAppControl = 'ai'|'waiting'|'human'|'closed';
export type WhatsAppDelivery = 'received'|'pending'|'sending'|'accepted'|'sent'|'delivered'|'read'|'failed'|'unknown'|'cancelled'|'simulated';
export const workerLimits=[1,2,3,4,5] as const;
export const defaultWorkerConcurrency=5;
export function workerLimit(value:unknown){
  return typeof value==='number'&&workerLimits.some(limit=>limit===value)?value:defaultWorkerConcurrency;
}
export type WhatsAppSettings = {
  workerConcurrency:number;
  workerRevision:number;
  revision:number; mode:WhatsAppMode; businessId:string; appId:string; wabaId:string; pageId:string;
  phoneNumberId:string; displayNumber:string; apiVersion:string; testRecipients:string[];
  messagingDatasetId:string; messagingTestCode:string; adPrefilledMessage:string;
  enrollmentOrigin:string; websiteDestination:'legacy'|'cloud_api'; enrollmentNotices:EnrollmentWhatsAppSettings; aiTemplateSendingEnabled:boolean;
};
export const emptyWhatsAppSettings = ():WhatsAppSettings => ({
  workerConcurrency:defaultWorkerConcurrency,
  workerRevision:0,
  revision:0,mode:'simulation',businessId:'',appId:'',wabaId:'',pageId:'',phoneNumberId:'',displayNumber:'',
  apiVersion:'v27.0',testRecipients:[],messagingDatasetId:'',messagingTestCode:'',adPrefilledMessage:'Hi',
  enrollmentOrigin:'https://uperedu.com',websiteDestination:'legacy',enrollmentNotices:enrollmentWhatsAppDefaults(),aiTemplateSendingEnabled:false,
});
export const waIdPattern=/^[A-Za-z0-9._:-]{1,191}$/;
// Compare whole messages only. A greeting followed by a question still needs review.
export function matchesAdPrefill(body:string,template:string){
  const normalize=(s:string)=>s.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
  return !!template && normalize(body)===normalize(template);
}
export function whatsAppSettings(input:unknown):WhatsAppSettings {
  const x=input as WhatsAppSettings;
  if(x?.adPrefilledMessage!==undefined&&(typeof x.adPrefilledMessage!=='string'||!x.adPrefilledMessage.trim()||x.adPrefilledMessage.length>80||/[\r\n]/.test(x.adPrefilledMessage)))
    throw Object.assign(Error('whatsapp_ad_prefill_invalid'),{status:400});
  if(x?.workerConcurrency!==undefined&&workerLimit(x.workerConcurrency)!==x.workerConcurrency)throw Object.assign(Error('whatsapp_settings_invalid'),{status:400});
  if(x?.aiTemplateSendingEnabled!==undefined&&typeof x.aiTemplateSendingEnabled!=='boolean')throw Object.assign(Error('whatsapp_ai_template_settings_invalid'),{status:400});
  if(x?.testRecipients!==undefined&&(!Array.isArray(x.testRecipients)||x.testRecipients.length>30||x.testRecipients.some(v=>typeof v!=='string'||!waIdPattern.test(v))))throw Object.assign(Error('whatsapp_test_recipients_invalid'),{status:400});
  if(x?.websiteDestination!==undefined&&!['legacy','cloud_api'].includes(x.websiteDestination))throw Object.assign(Error('whatsapp_settings_invalid'),{status:400});
  if(!x||Object.keys(x).some(k=>!Object.hasOwn(emptyWhatsAppSettings(),k))||!Number.isSafeInteger(x.revision)||x.revision<0||!['simulation','test','live'].includes(x.mode)||
    !/^v\d{2}\.0$/.test(x.apiVersion)||!Array.isArray(x.testRecipients)||x.testRecipients.length>30||
    x.testRecipients.some(v=>typeof v!=='string'||!waIdPattern.test(v))||
    ['businessId','appId','wabaId','pageId','phoneNumberId','messagingDatasetId'].some(k=>typeof x[k as keyof WhatsAppSettings]!=='string'||!/^\d{0,32}$/.test(String(x[k as keyof WhatsAppSettings])))||
    typeof x.displayNumber!=='string'||x.displayNumber.length>64||typeof x.messagingTestCode!=='string'||x.messagingTestCode.length>64)
    throw Object.assign(Error('whatsapp_settings_invalid'),{status:400});
  let origin:URL;try{origin=new URL(x.enrollmentOrigin);}catch{throw Object.assign(Error('whatsapp_enrollment_origin_invalid'),{status:400});}
  if(origin.origin!==x.enrollmentOrigin||!(origin.protocol==='https:'&&(origin.hostname==='uperedu.com'||origin.hostname.endsWith('.uperedu.com'))||
    origin.protocol==='http:'&&origin.hostname==='localhost'))
    throw Object.assign(Error('whatsapp_enrollment_origin_invalid'),{status:400});
  if(x.websiteDestination==='cloud_api'&&(!x.phoneNumberId||!/^\+?[0-9 ()-]{6,64}$/.test(x.displayNumber)))throw Object.assign(Error('whatsapp_connection_incomplete'),{status:400});
  if(x.mode!=='simulation'&&(!x.businessId||!x.appId||!x.wabaId||!x.phoneNumberId||x.mode==='test'&&!x.testRecipients.length))
    throw Object.assign(Error('whatsapp_connection_incomplete'),{status:400});
  let enrollmentNotices:EnrollmentWhatsAppSettings;try{enrollmentNotices=enrollmentWhatsAppSettings(x.enrollmentNotices);}catch{throw Object.assign(Error('whatsapp_enrollment_settings_invalid'),{status:400});}
  return {...emptyWhatsAppSettings(),...x,enrollmentNotices,adPrefilledMessage:x.adPrefilledMessage?.trim()??emptyWhatsAppSettings().adPrefilledMessage,websiteDestination:x.websiteDestination??'legacy',testRecipients:[...new Set(x.testRecipients)]};
}
export function customerWindow(lastInbound:unknown,now=Date.now()){
  const at=lastInbound instanceof Date?lastInbound.getTime():typeof lastInbound==='string'?Date.parse(lastInbound.includes('T')?lastInbound:lastInbound.replace(' ','T')+'Z'):NaN;
  return Number.isFinite(at)&&at<=now&&now-at<24*3600000;
}
export function waRecipient(identity:{bsuid?:string;waId?:string}){
  if(identity.bsuid&&waIdPattern.test(identity.bsuid))return {recipient:identity.bsuid};
  if(identity.waId&&/^\d{6,20}$/.test(identity.waId))return {to:identity.waId};
  throw Object.assign(Error('whatsapp_recipient_missing'),{status:400});
}
export function advanceDelivery(previous:WhatsAppDelivery,next:WhatsAppDelivery):WhatsAppDelivery {
  const rank:Partial<Record<WhatsAppDelivery,number>>={pending:0,sending:1,accepted:2,sent:3,delivered:4,read:5};
  if(previous==='failed'&&next!=='delivered'&&next!=='read')return previous;
  if(previous==='read'||previous==='delivered'&&next!=='read')return previous;
  if(rank[next]!==undefined&&rank[previous]!==undefined&&rank[next]!<rank[previous]!)return previous;
  return next;
}
export function publicWaAttachment(m:{type?:string;mime?:string;size?:number}){
  return !!m.mime&&['image/jpeg','image/png','image/webp','application/pdf'].includes(m.mime)&&
    typeof m.size==='number'&&m.size>0&&m.size<=10*1024*1024;
}
/** Initial sender supports positional BODY text; media headers and dynamic buttons need a separate adapter. */
export function whatsAppTemplateText(data:any,parameters?:string[]):string|null{
  const components=data?.components;
  if(!Array.isArray(components)||components.some((c:any)=>!['BODY','HEADER','FOOTER','BUTTONS'].includes(c.type)||
    c.type==='HEADER'&&c.format!=='TEXT'||c.type!=='BODY'&&JSON.stringify(c).includes('{{')))return null;
  const text=components.find((c:any)=>c.type==='BODY')?.text;
  if(typeof text!=='string'||text.replace(/\{\{\d+\}\}/g,'').includes('{{'))return null;
  const indexes=[...text.matchAll(/\{\{(\d+)\}\}/g)].map(m=>Number(m[1])),count=Math.max(0,...indexes);
  if(count>20||indexes.some(i=>i<1)||Array.from({length:count},(_,i)=>i+1).some(i=>!indexes.includes(i)))return null;
  if(parameters===undefined)return text;
  if(parameters.length!==count||parameters.some(p=>typeof p!=='string'||!p.trim()||p.length>500))return null;
  const rendered=text.replace(/\{\{(\d+)\}\}/g,(_all:string,n:string)=>parameters[Number(n)-1]);
  return rendered.length<=4000?rendered:null;
}
export type WhatsAppMessage={id:string;direction:'in'|'out'|'note';actor:string;kind:string;body:string;state:WhatsAppDelivery;created_at:string;provider_id?:string;data?:Record<string,unknown>};
export type WhatsAppConversation={id:string;lead_id:string;control:WhatsAppControl;owner_id:string|null;revision:number;last_inbound_at:string;updated_at:string;contact_name:string;unread?:number;profile?:Record<string,any>;last_body?:string;source?:Record<string,unknown>};

/** This gate never schedules follow-ups. Manual templates and order notices are independent. */
export function aiTemplateSendingAllowed(settings:Pick<WhatsAppSettings,'aiTemplateSendingEnabled'>,message:{actor?:string;data?:{template?:unknown}}){
 return !(message.actor==='ai'&&message.data?.template)||settings.aiTemplateSendingEnabled===true;
}

export function whatsAppBusinessPhoneDigits(value:unknown):string|undefined{
  if(typeof value!=='string'||!/^\+?[0-9 ()-]{6,40}$/.test(value))return;
  const digits=value.replace(/\D/g,'');
  if(digits.length>=6&&digits.length<=20)return digits;
}
export function whatsAppBusinessPhoneLast4(value:unknown):string|undefined{
  return whatsAppBusinessPhoneDigits(value)?.slice(-4);
}
