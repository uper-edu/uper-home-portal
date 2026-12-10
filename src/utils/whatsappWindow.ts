import {crmInstant} from './crmOperatingTime.ts';
export type WhatsAppFreeEntryWindow={id:string;expiresAt:string;observedAt:string;messageId:string;startedAt?:string};
const seconds=(v:unknown)=>typeof v==='string'&&/^\d{1,12}$/.test(v)||typeof v==='number'&&Number.isSafeInteger(v)?Number(v):NaN;
/** Pricing evidence is not message-send permission. Keep the provider receipt unchanged. */
export const whatsAppAdFollowupHours=72;
export function readWhatsAppFreeEntryWindow(status:unknown,receivedAt=new Date()):WhatsAppFreeEntryWindow|undefined{
 const s=status as any;if(!s||s.status!=='sent'||s.pricing?.type!=='free_entry_point'||typeof s.id!=='string'||!s.id||s.id.length>191)return;
 const conversation=s.conversation;if(!conversation||typeof conversation.id!=='string'||!conversation.id||conversation.id.length>191)return;
 if(conversation.origin?.type!==undefined&&conversation.origin.type!=='referral_conversion')return;
 const at=seconds(s.timestamp)*1000,end=seconds(conversation.expiration_timestamp)*1000;
 if(!Number.isFinite(at)||!Number.isFinite(end)||at<=0||end<=at||at>receivedAt.getTime()+60000||end>8.64e15)return;
 return {id:conversation.id,expiresAt:new Date(end).toISOString(),observedAt:new Date(at).toISOString(),startedAt:new Date(at).toISOString(),messageId:s.id};
}
export function mergeWhatsAppFreeEntryWindow(previous:WhatsAppFreeEntryWindow|undefined,next:WhatsAppFreeEntryWindow|undefined){
 if(!next)return previous;
 if(previous&&(crmInstant(previous.observedAt)?.getTime()??Infinity)>(crmInstant(next.observedAt)?.getTime()??-Infinity))return previous;
 if(previous?.id===next.id){
  const start=crmInstant(previous.startedAt??previous.observedAt)?.getTime(),nextStart=crmInstant(next.startedAt??next.observedAt)?.getTime();
  if(start!==undefined&&nextStart!==undefined&&start<nextStart)return {...next,startedAt:new Date(start).toISOString()};
 }
 return next;
}
export function whatsAppWindowState(lastInboundAt:unknown,freeEntry:WhatsAppFreeEntryWindow|undefined,now=Date.now()){
 const inbound=lastInboundAt instanceof Date?lastInboundAt.getTime():typeof lastInboundAt==='string'?crmInstant(lastInboundAt)?.getTime():undefined,serviceEnd=inbound!==undefined&&Number.isFinite(inbound)&&inbound<=now?inbound+86400000:undefined;
 const providerEnd=freeEntry?crmInstant(freeEntry.expiresAt)?.getTime():undefined,start=freeEntry?crmInstant(freeEntry.startedAt??freeEntry.observedAt)?.getTime():undefined;
 const freeEnd=providerEnd!==undefined&&start!==undefined&&start<=now&&providerEnd>start?Math.min(providerEnd,start+whatsAppAdFollowupHours*3600000):undefined;
 return {
  service:serviceEnd===undefined?{state:'unknown' as const,remainingMs:0}:serviceEnd>now?{state:'open' as const,remainingMs:serviceEnd-now,expiresAt:new Date(serviceEnd).toISOString()}:{state:'closed' as const,remainingMs:0,expiresAt:new Date(serviceEnd).toISOString()},
  freeEntry:freeEnd===undefined?{state:'unconfirmed' as const,remainingMs:0}:freeEnd>now?{state:'open' as const,remainingMs:freeEnd-now,expiresAt:new Date(freeEnd).toISOString()}:{state:'expired' as const,remainingMs:0,expiresAt:new Date(freeEnd).toISOString()},
 };
}
