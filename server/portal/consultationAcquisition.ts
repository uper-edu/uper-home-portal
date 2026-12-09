import {randomUUID} from 'node:crypto';
import {consultationHash,type ConsultationDb,type ConsultationRecord} from './consultationRecords.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {metaEventId,recordMetaConsultationLead} from './metaConversions.ts';
import {queueWhatsAppLead} from './whatsappConversions.ts';
import {claimedMetaLead} from './metaLeadDelivery.ts';
/** Business acquisition is separate from event transport. Caller holds the identity
 * registry/customer before the conversation lock, and commits evidence and claim together.
 * Anonymous browsers remain anonymous; a matching name/email is never a merge key.
 */
export async function recordConsultationAcquisition(db:ConsultationDb,record:ConsultationRecord,source:any,clock=new Date()){
 if(record.qualification!=='qualified'||record.data.subject==='uncertain')return;
 if(source?.id!==record.conversation_id)throw Object.assign(Error('consultation_source_changed'),{status:409});
 const env=waEnvironment(),customer=record.lead_id?await canonicalIdentity(db,record.lead_id):undefined;
 if(record.channel==='whatsapp'){
  const owner=source.lead_id?await canonicalIdentity(db,source.lead_id):undefined;
  if(!customer||owner?.id!==customer.id)throw Object.assign(Error('consultation_source_changed'),{status:409});
 }
 if(customer){
  await db.query('SELECT id FROM portal_leads WHERE id=:p1 FOR UPDATE',[customer.id]);
  if(customer.profile.identityLifecycle==='pending'||typeof customer.profile.age==='number'&&customer.profile.age<18)return;
 }
 const subject=consultationHash(['consultation-acquisition-v3',env,customer?['customer',customer.id]:record.visitor_scope?['browser',record.visitor_scope]:['conversation',record.channel,record.conversation_id]]);
 // No absent-key FOR UPDATE before the unique upsert: concurrent anonymous turns
 // on different conversations must not deadlock on InnoDB gap locks.
 // A safely linked anonymous acquisition also counts for this confirmed customer.
 if(customer&&(await db.query('SELECT id FROM consultation_acquisitions WHERE environment=:p1 AND lead_id=:p2 LIMIT 1 FOR UPDATE',[env,customer.id])).rows.length)return;
 const legacy=customer&&await claimedMetaLead(db,env,customer.id,'either');
 const id=randomUUID(),event=record.channel==='web'?'Lead':'LeadSubmitted',key=customer?'lead:'+customer.id:'consultation:'+id;
 const eventId=legacy?null:metaEventId(env,event,key);
 await db.query(`INSERT INTO consultation_acquisitions(environment,id,subject_key,record_id,lead_id,event_id,occurred_at,created_at)
 VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8) ON DUPLICATE KEY UPDATE id=id`,[env,id,subject,record.id,customer?.id??null,eventId,clock,clock]);
 const claim=(await db.query('SELECT id FROM consultation_acquisitions WHERE environment=:p1 AND subject_key=:p2 FOR UPDATE',[env,subject])).rows[0];
 if(claim?.id!==id||legacy)return;
 if(record.channel==='whatsapp'&&customer)await queueWhatsAppLead(db,customer.id,source,clock);
 else if(record.channel==='web')await recordMetaConsultationLead(db,record,source,key,clock);
 return {id,eventId};
}
