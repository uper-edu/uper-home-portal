import {readConsultationRecord,type ConsultationDb} from './consultationRecords.ts';
import {waEnvironment} from './whatsappSettings.ts';

export async function bindWebConsultationReply(db:ConsultationDb,conversationId:string,requestId:unknown,messageId:string,clock=new Date()){
 const unavailable=()=>Object.assign(Error('consultation_followup_unavailable'),{status:409});
 if(typeof requestId!=='string'||!/^[0-9a-f-]{36}$/i.test(requestId))throw unavailable();
 const record=await readConsultationRecord(db,'web',conversationId);
 if(!record)throw unavailable();
 const env=waEnvironment();
 const row=(await db.query("SELECT id FROM consultation_service_requests WHERE environment=:p1 AND record_id=:p2 AND id=:p3 AND kind IN ('answer','class_watch') AND state='requested' AND delivery_channel='current' FOR UPDATE",[env,record.id,requestId])).rows[0];
 if(!row)throw unavailable();
 await db.query("UPDATE consultation_service_requests SET state='reply_saved',data=JSON_SET(data,'$.replyMessageId',:p4),updated_at=:p5 WHERE environment=:p1 AND record_id=:p2 AND id=:p3",[env,record.id,requestId,messageId,clock]);
}

export async function acknowledgeWebConsultationReply(db:ConsultationDb,conversationId:string,requestId:string,messageId:string,clock:Date){
 const record=await readConsultationRecord(db,'web',conversationId);
 if(!record)return;
 await db.query("UPDATE consultation_service_requests SET state='delivered',updated_at=:p5 WHERE environment=:p1 AND record_id=:p2 AND id=:p3 AND kind IN ('answer','class_watch') AND state='reply_saved' AND delivery_channel='current' AND data->>'$.replyMessageId'=:p4",[waEnvironment(),record.id,requestId,messageId,clock]);
}
