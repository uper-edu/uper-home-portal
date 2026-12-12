import {promotionEvidenceKeys,enrollmentConsultationParameter} from '../../src/utils/promotionNavigation.ts';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {parseWhatsAppBrowseToken,type WhatsAppEnrollmentBrowse,type WhatsAppLanguage} from '../../src/utils/whatsappInteractive.ts';
import {waEnvironment,readWhatsAppSettings} from './whatsappSettings.ts';
import {invalid} from './trustWorkflow.ts';
import {chatWorkspaceUrl,type ChatWorkspaceEntry} from '../../src/utils/chatWorkspaceAction.ts';
import {enrollmentGuideHref,type EnrollmentGuideAction} from '../../src/utils/enrollmentGuidance.ts';
export const waContextHash=(token:string)=>createHash('sha256').update(token).digest('hex');
function carryWebsiteSource(url:URL,source:any){
 const candidate=[source?.last,source?.first,source].find(value=>value?.kind==='first_party_entry'&&value.status!=='conflict');
 if(!candidate)return;
 for(const key of [...promotionEvidenceKeys,enrollmentConsultationParameter]){
  if(key==='lang'||candidate.conflicts?.includes(key))continue;
  const value=candidate.parameters?.[key];
  if(typeof value==='string'&&value.length<=191&&!/[\x00-\x1f\x7f]/.test(value))url.searchParams.set(key,value);
 }
}
/** The outbound message is the indexed evidence record for a catalogue link; no placeholder class is created. */
export function createWhatsAppBrowseContext(conversation:any,messageId:string,browse:WhatsAppEnrollmentBrowse,language:WhatsAppLanguage,origin:string,now=new Date()){
  const token=randomBytes(32).toString('base64url'),value='c.'+messageId+'.'+token;
  if(!parseWhatsAppBrowseToken(value))throw Error('whatsapp_browse_message_invalid');
  const url=new URL('/enrollment',origin);carryWebsiteSource(url,conversation.source);url.searchParams.set('lang',language);
  if(browse.level||browse.levels?.length)url.searchParams.set('level',browse.level??browse.levels!.join(','));if(browse.period)url.searchParams.set('period',browse.period);if(browse.format)url.searchParams.set('format',browse.format);
  url.searchParams.set('enrollment_via','whatsapp');url.searchParams.set('wa_context',value);
  return {url:url.href,context:{tokenHash:waContextHash(token),expiresAt:new Date(now.getTime()+7*86400000).toISOString(),source:conversation.source??{}}};
}
/** Same source-only capability as a catalogue link; no assessment or identity is granted. */
export function createWhatsAppWorkspaceContext(conversation:any,messageId:string,entry:ChatWorkspaceEntry,origin:string,now=new Date()) {
  const browse=createWhatsAppBrowseContext(conversation,messageId,{},entry.language,origin,now);
  const url=new URL(chatWorkspaceUrl(entry),origin);carryWebsiteSource(url,conversation.source);
  url.searchParams.set('enrollment_via','whatsapp');url.searchParams.set('wa_context',new URL(browse.url).searchParams.get('wa_context')!);
  return {url:url.href,context:{...browse.context,destinationHash:waContextHash(url.href)}};
}
export function createWhatsAppPreferenceContext(conversation:any,messageId:string,action:EnrollmentGuideAction,language:WhatsAppLanguage,origin:string,now=new Date()){
  const browse=createWhatsAppBrowseContext(conversation,messageId,{},language,origin,now);
  const url=new URL(enrollmentGuideHref({...action,kind:'demand'},language,'whatsapp'),origin);
  carryWebsiteSource(url,conversation.source);
  url.searchParams.set('wa_context',new URL(browse.url).searchParams.get('wa_context')!);
  return {url:url.href,context:{...browse.context,destinationHash:waContextHash(url.href)}};
}
export async function createWhatsAppEnrollmentContext(db:any,conversation:any,classId:string,now=new Date()){
  const {readPublicEnrollmentClassReference}=await import('./enrollmentCatalog.ts');
  if(!await readPublicEnrollmentClassReference(db,classId))invalid('whatsapp_class_unavailable',409);
  const token=randomBytes(32).toString('base64url');
  await db.query('INSERT INTO whatsapp_enrollment_contexts(environment,id,token_hash,conversation_id,class_id,source,expires_at,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8)',
    [waEnvironment(),randomUUID(),waContextHash(token),conversation.id,classId,conversation.source??{},new Date(now.getTime()+7*86400000),now]);
  const settings=await readWhatsAppSettings(db);
  const url=new URL('/enrollment/'+encodeURIComponent(classId),settings.enrollmentOrigin);carryWebsiteSource(url,conversation.source);
  url.searchParams.set('enrollment_via','whatsapp');url.searchParams.set('wa_context',token);return url.href;
}
/** Links a source only. It never grants customer identity or order access. */
export async function readWhatsAppEnrollmentSource(db:any,token:unknown,clock=new Date()){
  const browse=parseWhatsAppBrowseToken(token);
  if(typeof token!=='string'||!browse&&!/^[A-Za-z0-9_-]{43}$/.test(token))return;
  let row:any;
  if(browse){
    const message=(await db.query("SELECT conversation_id,state,data FROM whatsapp_messages WHERE environment=:p1 AND id=:p2 AND direction='out' AND kind='interactive'",[waEnvironment(),browse.messageId])).rows[0];
    const context=message?.data?.enrollmentBrowseContext;
    if(!context||!['accepted','sent','delivered','read','simulated'].includes(message.state)||context.tokenHash!==waContextHash(browse.token)||!(Date.parse(context.expiresAt)>clock.getTime()))return;
    row={conversation_id:message.conversation_id,source:context.source};
  }else row=(await db.query('SELECT * FROM whatsapp_enrollment_contexts WHERE environment=:p1 AND token_hash=:p2 AND expires_at>UTC_TIMESTAMP(6) FOR SHARE',[waEnvironment(),waContextHash(token)])).rows[0];
  return row;
}
/** Attribution only. Prefill confirmation uses a separate, browser-bound capability. */
export async function attachWhatsAppEnrollment(db:any,token:unknown,recordKind:string,recordId:string,leadId?:string){
  if(!['order','waitlist'].includes(recordKind))return;
  const row=await readWhatsAppEnrollmentSource(db,token);if(!row)return;
  const browse=parseWhatsAppBrowseToken(token);
  const table=recordKind==='order'?'enrollment_orders':'enrollment_waitlist';
  const record=(await db.query('SELECT class_id FROM '+table+' WHERE id=:p1',[recordId])).rows[0];
  if(!record)return;
  // A class recommendation is a source reference, never an enrollment permission.
  // Choosing a different class must not erase the conversation that led here.
  const customer=(await db.query('SELECT lead_id FROM enrollment_customer_records WHERE kind=:p1 AND record_id=:p2',[recordKind,recordId])).rows[0];
  await db.query('INSERT INTO whatsapp_enrollment_links(environment,kind,record_id,conversation_id,class_id,lead_id,source,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE record_id=record_id',
    [waEnvironment(),recordKind,recordId,row.conversation_id,record.class_id,leadId??customer?.lead_id??null,row.source]);
}
