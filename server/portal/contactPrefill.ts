import {createHash} from 'node:crypto';
import {mergeContactPrefill,submittedContactPrefill,type ContactPrefillFields} from '../../src/utils/contactPrefill.ts';
import {waEnvironment} from './whatsappSettings.ts';
type Db={query:(sql:string,args?:any[])=>Promise<{rows:any[]}>};
/** Read only this cookie's own statements/submissions, never an email/phone match or CRM profile. */
export async function readBrowserContactPrefill(db:Db,visitorId:string,clock=new Date()){
 const cutoff=new Date(clock.getTime()-24*60*60*1000),env=waEnvironment();
 const forms=(await db.query(`SELECT id,kind,payload,UNIX_TIMESTAMP(created_at)*1000000 AS ordinal FROM site_submissions
  WHERE visitor_id=:p1 AND kind IN ('registration','guest_preferences','guest_waitlist','guest_private') AND created_at>=:p2
  ORDER BY created_at DESC,id DESC LIMIT 40`,[visitorId,cutoff])).rows;
 const intents=(await db.query(`SELECT id,data,UNIX_TIMESTAMP(created_at)*1000000 AS ordinal FROM enrollment_application_intents
  WHERE environment=:p1 AND visitor_id=:p2 AND created_at>=:p3 ORDER BY created_at DESC,id DESC LIMIT 40`,[env,visitorId,cutoff])).rows;
 const decisions=(await db.query(`SELECT d.id,d.data,UNIX_TIMESTAMP(d.created_at)*1000000 AS ordinal FROM consultation_decisions d
  JOIN consultation_records r ON r.environment=d.environment AND r.id=d.record_id
  JOIN conversations c ON c.id=r.conversation_id AND c.visitor_id=:p2
  WHERE d.environment=:p1 AND r.channel='web' AND d.state='applied' AND d.created_at>=:p3
   AND (d.data->'$.decision.contact' IS NOT NULL OR d.data->>'$.decision.subject' IN ('contact','another_learner'))
  ORDER BY d.created_at DESC,d.id DESC LIMIT 80`,[env,visitorId,cutoff])).rows;
 const events:any[]=[];
 for(const row of forms){const p=row.payload??{},input=row.kind==='registration'?p.contactInput??p.lead:p.input;
  if(input)events.push({id:row.id,ordinal:Number(row.ordinal),change:{replace:true,...submittedContactPrefill(input)},role:row.kind==='registration'?false:input.forAnother===true});}
 for(const row of intents){if(row.data?.input)events.push({id:row.id,ordinal:Number(row.ordinal),change:{replace:true,...submittedContactPrefill(row.data.input)},role:row.data.input.forAnother===true});}
 for(const row of decisions){const d=row.data?.decision;if(!d)continue;
  events.push({id:row.id,ordinal:Number(row.ordinal),change:d.contact?.owner==='contact'?d.contact:undefined,
   role:d.subject==='another_learner'?true:d.subject==='contact'?false:undefined});}
 events.sort((a,b)=>a.ordinal-b.ordinal||a.id.localeCompare(b.id));
 let contact:ContactPrefillFields={},available=false,observedAt=0;
 for(const event of events){if(!Number.isFinite(event.ordinal))continue;
  if(event.change){contact=mergeContactPrefill(contact,event.change);available=true;}
  if(event.role!==undefined)contact.forAnother=event.role;
  observedAt=Math.max(observedAt,event.ordinal);
 }
 const version=createHash('sha256').update(JSON.stringify([observedAt,contact])).digest('hex');
 return {version:'contact-prefill-v1' as const,available,contact,observedAt,revision:version};
}
