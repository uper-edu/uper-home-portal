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
 if(record.qualification!=='qualified'||(record.channel==='web'&&record.data.subject==='uncertain'))return;
 if(source?.id!==record.conversation_id)throw Object.assign(Error('consultation_source_changed'),{status:409});
 const env=waEnvironment(),customer=record.lead_id?await canonicalIdentity(db,record.lead_id):undefined;
 // WhatsApp identifies the enquirer. The person who will attend may still be unknown.
 if(record.channel==='whatsapp'){
  const owner=source.lead_id?await canonicalIdentity(db,source.lead_id):undefined;
  if(!customer||owner?.id!==customer.id)throw Object.assign(Error('consultation_source_changed'),{status:409});
 }
 if(customer){
  await db.query('SELECT id FROM portal_leads WHERE id=:p1 FOR UPDATE',[customer.id]);
  if(customer.profile.identityLifecycle==='pending'||typeof customer.profile.age==='number'&&customer.profile.age<18)return;
  if(await claimedMetaLead(db,env,customer.id))return;
  // A historical registration or paid enrolment can predate Meta tracking. A CRM row alone is insufficient.
  const prior=await db.query(`SELECT l.id FROM portal_leads l WHERE (l.id=:p1 OR l.profile->>'$.identityMergedInto'=:p1)
   AND (EXISTS(SELECT 1 FROM crm_facts f WHERE f.lead_id=l.id AND f.kind='questionnaire.submitted')
    OR EXISTS(SELECT 1 FROM enrollment_customer_records r JOIN enrollment_orders o ON o.id=r.record_id
      WHERE r.lead_id=l.id AND r.kind='order' AND o.state IN ('paid','recovered','refunding','refunded'))) LIMIT 1`,[customer.id]);
  if(prior.rows.length)return;
 }
 const subject=consultationHash(['consultation-acquisition-v3',env,customer?['customer',customer.id]:record.visitor_scope?['browser',record.visitor_scope]:['conversation',record.channel,record.conversation_id]]);
 // No absent-key FOR UPDATE before the unique upsert: concurrent anonymous turns
 // on different conversations must not deadlock on InnoDB gap locks.
 const id=randomUUID(),event=record.channel==='web'?'Lead':'LeadSubmitted',key=customer?'lead:'+customer.id:'consultation:'+id;
 const eventId=metaEventId(env,event,key);
 await db.query(`INSERT INTO consultation_acquisitions(environment,id,subject_key,record_id,lead_id,event_id,occurred_at,created_at)
 VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8) ON DUPLICATE KEY UPDATE id=id`,[env,id,subject,record.id,customer?.id??null,eventId,clock,clock]);
 const claim=(await db.query('SELECT id FROM consultation_acquisitions WHERE environment=:p1 AND subject_key=:p2 FOR UPDATE',[env,subject])).rows[0];
 if(claim?.id!==id)return;
 if(record.channel==='whatsapp'&&customer)await queueWhatsAppLead(db,customer.id,source,clock,id);
 else if(record.channel==='web')await recordMetaConsultationLead(db,record,source,key,clock,id);
 return {id,eventId};
}
