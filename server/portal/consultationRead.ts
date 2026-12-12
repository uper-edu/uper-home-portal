import {readConsultationRecord,type ConsultationDb,type ConsultationChannel} from './consultationRecords.ts';
import {waEnvironment} from './whatsappSettings.ts';
/** Shared read model: no original-message copies or identity inference. Caller
 * checks the same conversation/customer ACL used for message history.
 */
export async function readConsultationContext(db:ConsultationDb,channel:ConsultationChannel,id:string){
 const record=await readConsultationRecord(db,channel,id);if(!record)return null;
 const env=waEnvironment();
 const requests=(await db.query('SELECT id,kind,state,delivery_channel,recipient,requested_at,data,updated_at FROM consultation_service_requests WHERE environment=:p1 AND record_id=:p2 ORDER BY created_at DESC,id LIMIT 20',[env,record.id])).rows;
 const subscription=(await db.query('SELECT state,data FROM consultation_subscriptions WHERE environment=:p1 AND record_id=:p2 ORDER BY updated_at DESC,id LIMIT 1',[env,record.id])).rows[0];
 const acquisition=(await db.query(`SELECT a.id,a.event_id,e.event_name,e.state,e.reason,e.mode FROM consultation_acquisitions a LEFT JOIN meta_conversion_events e ON e.environment=a.environment AND e.id=a.event_id
  WHERE a.environment=:p1 AND (a.record_id=:p2 OR (:p3 IS NOT NULL AND a.lead_id=:p3)) ORDER BY a.created_at LIMIT 1`,[env,record.id,record.lead_id])).rows[0]??null;
 return {id:record.id,qualification:record.qualification,summary:record.data.summary??'',subject:record.data.subject,identityReview:record.data.identityReview??null,
  facts:record.data.facts??{},contact:record.data.contact??null,invitation:record.data.invitation??{state:'none'},nextAction:record.data.nextAction,
  communication:record.data.communication??null,subscription:subscription?{state:subscription.state,language:subscription.data?.language}:null,
  requests:requests.map(r=>({...r,data:{proposal:r.data?.proposal,permission:r.data?.permission,confirmationState:r.data?.confirmationState,language:r.data?.language,languageSource:r.data?.languageChoice?.source,deliveryReason:r.data?.deliveryReason,replyMessageId:r.data?.replyMessageId}})),
  acquisition,recognitionIssues:record.data.lastDecisionIssues??[],serviceIssues:record.data.lastServiceIssues??[],issues:[...new Set([...(record.data.lastDecisionIssues??[]),...(record.data.lastServiceIssues??[])])],revision:record.revision};
}
export function consultationFilter(item:any,filter:string){
 const c=item.consultation;
 if(filter==='qualified')return c?.qualification==='qualified';
 if(filter==='qualified_anonymous')return c?.qualification==='qualified'&&!item.leadId;
 if(filter==='qualified_linked')return c?.qualification==='qualified'&&!!item.leadId;
 if(filter==='no_route')return c?.qualification==='qualified'&&!c.reachable;
 if(filter==='requested_followup')return !!c?.followup;
 if(filter==='identity_pending')return item.identityPending===true;
 return true;
}
