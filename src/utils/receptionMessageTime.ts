import {crmInstant,formatCrmOperatingTime,viewerTimeZone} from './crmOperatingTime.ts';

/** Both message history and the thread list use the viewer's day boundary. */
export function formatConversationTime(value:unknown,now:number,zone=viewerTimeZone()){
 const at=value instanceof Date?value:typeof value==='string'?crmInstant(value):null;
 if(!at||!Number.isFinite(at.getTime()))return '—';
 const event=formatCrmOperatingTime(at.toISOString(),zone);
 const today=formatCrmOperatingTime(new Date(now).toISOString(),zone);
 return event.slice(event.slice(0,10)===today.slice(0,10)?11:5);
}
