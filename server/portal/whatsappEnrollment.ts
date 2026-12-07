import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {waEnvironment,readWhatsAppSettings} from './whatsappSettings.ts';
import {invalid} from './trustWorkflow.ts';
export const waContextHash=(token:string)=>createHash('sha256').update(token).digest('hex');
export async function createWhatsAppEnrollmentContext(db:any,conversation:any,classId:string,now=new Date()){
  const {readPublicEnrollmentClassReference}=await import('./enrollmentCatalog.ts');
  if(!await readPublicEnrollmentClassReference(db,classId))invalid('whatsapp_class_unavailable',409);
  const token=randomBytes(32).toString('base64url');
  await db.query('INSERT INTO whatsapp_enrollment_contexts(environment,id,token_hash,conversation_id,class_id,source,expires_at,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8)',
    [waEnvironment(),randomUUID(),waContextHash(token),conversation.id,classId,conversation.source??{},new Date(now.getTime()+7*86400000),now]);
  const settings=await readWhatsAppSettings(db);
  return settings.enrollmentOrigin+'/enrollment/'+encodeURIComponent(classId)+'?enrollment_via=whatsapp&wa_context='+encodeURIComponent(token);
}
/** Links a source only. It never grants customer identity or order access. */
export async function attachWhatsAppEnrollment(db:any,token:unknown,recordKind:string,recordId:string,leadId?:string){
  if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))return;
  // The opaque link carries attribution, never authority over a customer or a different class.
  if(!['order','waitlist'].includes(recordKind))return;
  const row=(await db.query('SELECT * FROM whatsapp_enrollment_contexts WHERE environment=:p1 AND token_hash=:p2 AND expires_at>UTC_TIMESTAMP(6) FOR SHARE',[waEnvironment(),waContextHash(token)])).rows[0];
  if(!row)return;
  const table=recordKind==='order'?'enrollment_orders':'enrollment_waitlist';
  const record=(await db.query('SELECT class_id FROM '+table+' WHERE id=:p1',[recordId])).rows[0];
  if(!record||record.class_id!==row.class_id)return;
  const customer=(await db.query('SELECT lead_id FROM enrollment_customer_records WHERE kind=:p1 AND record_id=:p2',[recordKind,recordId])).rows[0];
  await db.query('INSERT INTO whatsapp_enrollment_links(environment,kind,record_id,conversation_id,class_id,lead_id,source,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE record_id=record_id',
    [waEnvironment(),recordKind,recordId,row.conversation_id,row.class_id,leadId??customer?.lead_id??null,row.source]);
}
