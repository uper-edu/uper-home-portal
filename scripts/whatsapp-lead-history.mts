import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import {loadPortalEnvironment} from '../server/environment.mjs';
import {matchesAdPrefill} from '../src/utils/whatsapp.ts';
import {runtimeProviders} from '../server/portal/aiServiceConfig.ts';
import {recognizeConsultation} from '../server/portal/consultationRecognition.ts';
import {readWhatsAppSettings,waEnvironment} from '../server/portal/whatsappSettings.ts';
import {prepareWhatsAppLead,whatsappEventWindowMs} from '../server/portal/whatsappConversions.ts';
import {metaEventId} from '../server/portal/metaConversions.ts';
import type {ConsultationDb} from '../server/portal/consultationRecords.ts';

type Turn={id:string;direction:string;kind:string;body:string;prefill:number|string;fingerprint?:string;created_at:Date};
export async function assessHistory(turns:Turn[],templates:string[],providers:Awaited<ReturnType<typeof runtimeProviders>>,request=fetch){
 const incoming=turns.filter(t=>t.direction==='in');
 // Never infer absence of intent from an incomplete transcript.
 if(!incoming.length||incoming.some(t=>t.kind!=='text'||!t.body.trim())||turns.length>100||
    turns.reduce((size,t)=>size+t.body.length,0)>24000)return {action:'review'} as const;
 const messages=incoming.filter(t=>Number(t.prefill)!==1&&!templates.some(p=>matchesAdPrefill(t.body,p)))
   .map(t=>({id:t.id,text:t.body}));
 if(!messages.length)return {action:'release',evidence:incoming[0],model:'prefill'} as const;
 const result=await recognizeConsultation({channel:'whatsapp',historical:true,value:undefined,messages,
   currentMessageIds:messages.map(m=>m.id),history:[],providers,request,
   context:{channel:'whatsapp',transcript:turns.map(t=>({id:t.id,role:t.direction==='in'?'customer':'assistant',text:t.body}))}});
 const d=result.decision;
 const evidence=incoming.find(t=>t.id===d?.evidence[0]?.messageId);
 if(!d||!evidence||d.evidence.length!==1||!messages.some(m=>m.id===evidence.id)||
    !['qualified','not_qualified'].includes(d.qualification))return {action:'review'} as const;
 return {action:d.qualification==='qualified'?'qualified':'release',evidence,model:result.model} as const;
}

// Only unattempted configuration failures from before the supplied cutover.
export async function candidates(db:ConsultationDb,before:Date,eventId=''){
 const env=waEnvironment();
 return (await db.query(`SELECT e.id,e.reason,DATE_FORMAT(e.created_at,'%Y-%m-%d %H:%i:%s.%f') created,l.id leadId,l.profile,c.id conversation,
   SHA2(CAST(l.profile AS CHAR),256) profileHash,SHA2(CAST(s.value AS CHAR),256) settingsHash,
   DATABASE() dbName
 FROM meta_conversion_events e JOIN portal_leads l ON e.business_key=CONCAT('lead:',l.id)
 JOIN whatsapp_conversations c ON c.environment=e.environment AND c.lead_id=l.id
 JOIN portal_settings s ON s.id=CONCAT('whatsapp_v1:',e.environment)
 WHERE e.environment=:p1 AND e.created_at<:p2 AND (:p3='' OR e.id=:p3)
 AND e.event_name='LeadSubmitted' AND e.state='suppressed' AND e.mode=:p4
 AND e.reason IN ('whatsapp_dataset_missing','whatsapp_page_id_missing')
 AND e.attempts=0 AND e.attempt_id IS NULL AND e.claimed_at IS NULL AND e.payload IS NULL
 AND NOT EXISTS(SELECT 1 FROM meta_conversion_attempts t WHERE t.environment=e.environment AND t.event_id=e.id)
 ORDER BY e.id`,[env,before,eventId,env==='prod'?'live':'test_events'])).rows;
}

export async function review(db:ConsultationDb,row:any,templates:string[],providers:Awaited<ReturnType<typeof runtimeProviders>>,now=new Date()){
 const env=waEnvironment(),settings=await readWhatsAppSettings(db);
 const {leadId:lead,conversation,profile,id}=row;
 if(id!==metaEventId(env,'LeadSubmitted','lead:'+lead)||profile.identityMergedInto||profile.identityLifecycle==='pending'||
   profile.whatsappQualification==='pending_identity'||(typeof profile.age==='number'&&profile.age<18))return {action:'review'};
 const other=await db.query(`SELECT 1 FROM portal_leads l WHERE l.id=:p1 AND (
   EXISTS(SELECT 1 FROM portal_leads a WHERE a.profile->>'$.identityMergedInto'=l.id)
   OR EXISTS(SELECT 1 FROM identity_candidates i WHERE i.decision='pending' AND l.id IN (i.lead_id,i.candidate_id))
   OR EXISTS(SELECT 1 FROM whatsapp_conversations c WHERE c.environment=:p2 AND c.lead_id=l.id AND c.id<>:p3)
   OR EXISTS(SELECT 1 FROM meta_conversion_events e WHERE e.environment=:p2 AND e.business_key=CONCAT('lead:',l.id) AND e.event_name='Lead')
   OR EXISTS(SELECT 1 FROM consultation_acquisitions a LEFT JOIN consultation_records r ON r.environment=a.environment AND r.id=a.record_id
      WHERE a.environment=:p2 AND a.lead_id=l.id AND (NOT (a.event_id<=>:p4) OR r.id IS NULL OR r.channel<>'whatsapp' OR r.conversation_id<>:p3))
   OR EXISTS(SELECT 1 FROM crm_facts f WHERE f.lead_id=l.id AND f.kind='questionnaire.submitted')
   OR EXISTS(SELECT 1 FROM enrollment_customer_records r JOIN enrollment_orders o ON o.id=r.record_id
     WHERE r.lead_id=l.id AND r.kind='order' AND o.state IN ('paid','recovered','refunding','refunded')))`,[lead,env,conversation,id]);
 if(other.rows.length)return {action:'protected'};
 const turns=(await db.query(`SELECT id,direction,kind,body,created_at,
   SHA2(CAST(JSON_ARRAY(direction,kind,body,created_at,data->'$.adPrefill',data->'$.referral') AS CHAR),256) fingerprint,IF(data->>'$.adPrefill'='true',1,0) prefill
   FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND kind<>'reaction'
   ORDER BY created_at,id LIMIT 101`,[env,conversation])).rows as Turn[];
 const verdict=await assessHistory(turns,[settings.adPrefilledMessage,...templates],providers);
 if(verdict.action==='review')return verdict;
 const {evidence,model}=verdict;
 const at=evidence.created_at;
 if(!(at instanceof Date)||!Number.isFinite(+at)||at>now)return {action:'review'};
 const base={env,created:row.created,dbName:row.dbName,id,reason:row.reason,lead,conversation,profileHash:row.profileHash,
   settingsHash:row.settingsHash,count:turns.length,turns:Object.fromEntries(turns.map(t=>[t.id,t.fingerprint])),evidence:evidence.id,at:at.toISOString(),model};
 if(verdict.action==='release')return {...base,action:'release'};
 if(+now- +at>whatsappEventWindowMs)return {...base,action:'expired'};
 if(settings.mode!==(env==='prod'?'live':'test')||!settings.wabaId)return {action:'configuration'};
 // Use message referrals up to the actual question. Later ad clicks must not claim it.
 const event=await prepareWhatsAppLead(db,lead,profile,{id:conversation},settings,at);
 if(!event.sealed||event.reason)return {action:'configuration'};
 return {...base,action:'queue',payload:event.sealed,dataset:settings.messagingDatasetId,generation:'wa:'+settings.revision};
}

export function manualSql(plan:Awaited<ReturnType<typeof review>>){
 if(!('env' in plan)||!plan.env)throw Error('No approved action');
 const sql=readFileSync(new URL('../releases/v20261217223159/'+plan.env+'/sql/full.sql',import.meta.url),'utf8');
 return 'SET @wa_review=CONVERT(0x'+Buffer.from(JSON.stringify(plan)).toString('hex')+' USING utf8mb4);\n'+sql;
}

async function main(){
 const {values:v}=parseArgs({options:{env:{type:'string'},database:{type:'string'},before:{type:'string'},
   prefill:{type:'string',multiple:true},event:{type:'string'},sql:{type:'string'}}});
 const before=new Date(v.before??'');
 if(!v.env||!v.database||!v.before?.endsWith('Z')||!Number.isFinite(+before)||+before>Date.now()||
   (v.sql&&!v.event))throw Error('Expected --env --database --before <UTC> [--prefill ...] [--event ID --sql NEW_FILE]');
 loadPortalEnvironment({target:v.env});
 if(waEnvironment()!==v.env||decodeURIComponent(new URL(process.env.MYSQL_TRIAL_URL!).pathname.slice(1))!==v.database)throw Error('Wrong environment');
 const {pool,connection}=await import('../cloud/mysql/runtime.mjs');
 try{
  const lease=await connection(),db=lease.client;
  try{
   await db.query('SET TRANSACTION READ ONLY');
   await db.query('BEGIN');
   const rows=await candidates(db,before,v.event),providers=await runtimeProviders(db);
   for(const row of rows){
    const result=await review(db,row,v.prefill??[],providers);
    const {payload,turns,...report}=result as any;
    console.log(JSON.stringify({id:row.id,...report}));
    if(v.sql&&rows.length===1&&'env' in result)writeFileSync(v.sql,manualSql(result),{flag:'wx',mode:0o600});
   }
   console.log(JSON.stringify({candidates:rows.length}));
  }finally{await db.query('ROLLBACK');await lease.release()}
 }finally{await pool.end()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Review stopped. No changes applied. Check arguments, configuration and file path.');process.exitCode=1});
