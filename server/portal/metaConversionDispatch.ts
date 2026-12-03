import {randomUUID} from 'node:crypto';
import {metaPolicyVersion,type MetaEnvironment} from '../../src/utils/metaConversions.ts';
import {readMetaSettings,metaEnvironment,metaCredential,type MetaDb} from './metaConversionSettings.ts';
import {openMetaData,metaTimestamp} from './metaConversions.ts';
import {metaGraphVersion} from './metaAdsCredential.ts';

type Transaction=<T>(work:(db:MetaDb)=>Promise<T>)=>Promise<T>;
type Outcome={state:'accepted'|'rejected'|'unknown'|'pending'|'failed';reason:string|null;httpStatus?:number};
/** Never expose provider bodies: they may echo credentials or matching data. */
export function metaResponseOutcome(status:number,body:any,attempts:number):Outcome{
  if(status>=200&&status<300&&body?.events_received===1&&!body.error)return {state:'accepted',reason:null,httpStatus:status};
  if(body?.error&&(status===429||status>=500))return {state:attempts<5?'pending':'failed',reason:'provider_temporary_error',httpStatus:status};
  if(body?.error&&status>=400&&status<500)return {state:'rejected',reason:body.error.code===190?'token_rejected':status===403?'permission_denied':'provider_rejected',httpStatus:status};
  return {state:'unknown',reason:'provider_result_unknown',httpStatus:status};
}
export async function maintainMetaPrivacy(db:MetaDb,env:MetaEnvironment,clock=new Date()){
  // All privacy mutations lock a consent before its events/touches, matching withdrawal and send.
  // A broad UPDATE JOIN of events -> consents would invert this order and deadlock dispatchers.
  const expired=(await db.query(`SELECT id FROM meta_conversion_consents c WHERE environment=:p1
    AND (expires_at<=:p2 OR choice<>'accepted') AND (payload IS NOT NULL OR actor_key IS NOT NULL
      OR EXISTS(SELECT 1 FROM meta_conversion_touches t WHERE t.environment=c.environment AND t.consent_id=c.id AND t.payload IS NOT NULL))
    ORDER BY expires_at,id LIMIT 50 FOR UPDATE SKIP LOCKED`,[env,clock])).rows;
  for(const row of expired){
    await db.query('UPDATE meta_conversion_consents SET payload=NULL,actor_key=NULL WHERE environment=:p1 AND id=:p2',[env,row.id]);
    await db.query("UPDATE meta_conversion_events SET reason='consent_expired',state='cancelled',payload=NULL WHERE environment=:p1 AND consent_id=:p2 AND state IN ('pending','sending')",[env,row.id]);
    await db.query('UPDATE meta_conversion_touches SET payload=NULL,consent_id=NULL WHERE environment=:p1 AND consent_id=:p2',[env,row.id]);
  }
  await db.query("UPDATE meta_conversion_events SET state='expired',reason='event_too_old',payload=NULL WHERE environment=:p1 AND state='pending' AND occurred_at<:p2",[env,new Date(clock.getTime()-7*86400000)]);
}
export async function dispatchMetaConversions({transaction,request=fetch,clock=new Date(),environment=metaEnvironment()}:{transaction:Transaction;request?:typeof fetch;clock?:Date;environment?:MetaEnvironment}){
  const candidate=await transaction(async db=>{
    const settings=await readMetaSettings(db,environment);if(!settings.revision)return;
    await maintainMetaPrivacy(db,environment,clock);
    // A previous process may have sent before losing its response. Never automatically replay it.
    await db.query("UPDATE meta_conversion_events SET state='unknown',reason='interrupted_delivery',payload=NULL WHERE environment=:p1 AND state='sending' AND claimed_at<:p2",[environment,new Date(clock.getTime()-60_000)]);
    await db.query(`UPDATE meta_conversion_attempts a JOIN meta_conversion_events e ON e.environment=a.environment AND e.id=a.event_id
      SET a.outcome='unknown',a.reason='interrupted_delivery',a.finished_at=:p2 WHERE a.environment=:p1 AND a.outcome='sending' AND e.state='unknown'`,[environment,clock]);
    if(!settings.enabled)return;
    const row=(await db.query(`SELECT * FROM meta_conversion_events WHERE environment=:p1 AND state='pending' AND next_at<=:p2
      ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`,[environment,clock])).rows[0];
    if(!row)return;
    const attemptId=randomUUID();
    await db.query("UPDATE meta_conversion_events SET state='sending',claimed_at=:p3,attempt_id=:p4,attempts=attempts+1 WHERE environment=:p1 AND id=:p2",[environment,row.id,clock,attemptId]);
    await db.query("INSERT INTO meta_conversion_attempts(environment,id,event_id,started_at,outcome) VALUES(:p1,:p2,:p3,:p4,'sending')",[environment,attemptId,row.id,clock]);
    return {...row,attempt_id:attemptId,attempts:Number(row.attempts)+1};
  });
  if(!candidate)return;
  // Hold the consent/configuration rows during the bounded request. A committed withdrawal wins
  // before sending; an in-flight send finishes before a withdrawal can report success.
  return transaction(async db=>{
    await db.query('SELECT value FROM portal_settings WHERE id=:p1 FOR SHARE',['meta_conversions_v1:'+environment]);
    const settings=await readMetaSettings(db,environment);
    const consent=candidate.consent_id?(await db.query('SELECT * FROM meta_conversion_consents WHERE environment=:p1 AND id=:p2 FOR UPDATE',[environment,candidate.consent_id])).rows[0]:null;
    const event=(await db.query('SELECT state,attempt_id FROM meta_conversion_events WHERE environment=:p1 AND id=:p2 FOR UPDATE',[environment,candidate.id])).rows[0];
    if(event?.state!=='sending'||event.attempt_id!==candidate.attempt_id)return;
    const invalid=!settings.enabled||settings.generation!==candidate.generation||settings.datasetId!==candidate.dataset_id||settings.mode!==candidate.mode||
      environment!=='prod'&&settings.mode==='live'||!consent||consent.choice!=='accepted'||consent.policy_version!==metaPolicyVersion||metaTimestamp(consent.expires_at)<=clock.getTime();
    let outcome:Outcome|{state:'cancelled'|'simulated'|'expired';reason:string|null};
    const firstAttempt=candidate.attempts>1?(await db.query('SELECT MIN(started_at) AS started_at FROM meta_conversion_attempts WHERE environment=:p1 AND event_id=:p2',[environment,candidate.id])).rows[0]?.started_at:undefined;
    if(invalid)outcome={state:'cancelled',reason:'eligibility_changed'};
    else if(settings.mode==='simulation')outcome={state:'simulated',reason:null};
    else {
      const credentials=await metaCredential(db,settings,environment);
      if(!credentials?.key)outcome={state:'failed',reason:'credential_unavailable'};
      else if(!candidate.payload)outcome={state:'failed',reason:'payload_unavailable'};
      else if(clock.getTime()-metaTimestamp(candidate.occurred_at)>7*86400000)outcome={state:'expired',reason:'event_too_old'};
      else if(firstAttempt&&clock.getTime()-metaTimestamp(firstAttempt)>47*3600000)outcome={state:'failed',reason:'retry_window_closed'};
      else {
        try{
          const payload=JSON.parse(openMetaData(environment,candidate.id,candidate.payload).event);
          const url=`https://graph.facebook.com/${metaGraphVersion}/${settings.datasetId}/events`;
          const response=await request(url,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+credentials.key,'Content-Type':'application/json'},
            body:JSON.stringify({data:[payload],...(settings.mode==='test_events'?{test_event_code:settings.testEventCode}:{})}),signal:AbortSignal.timeout(10_000)});
          const body=await response.json().catch(()=>null);
          outcome=metaResponseOutcome(response.status,body,candidate.attempts);
        }catch{outcome={state:'unknown',reason:'network_result_unknown'};}
      }
    }
    const delay=[60_000,300_000,1800_000,7200_000][Math.min(candidate.attempts-1,3)];
    await db.query('UPDATE meta_conversion_events SET state=:p3,reason=:p4,next_at=:p5,payload=:p6 WHERE environment=:p1 AND id=:p2 AND attempt_id=:p7',
      [environment,candidate.id,outcome.state,outcome.reason,new Date(clock.getTime()+delay),outcome.state==='pending'?candidate.payload:null,candidate.attempt_id]);
    await db.query('UPDATE meta_conversion_attempts SET finished_at=:p3,outcome=:p4,http_status=:p5,reason=:p6 WHERE environment=:p1 AND id=:p2',
      [environment,candidate.attempt_id,new Date(),outcome.state,'httpStatus' in outcome?outcome.httpStatus??null:null,outcome.reason]);
    return outcome.state;
  });
}

/** Read-only target check; it does not submit a test or production conversion. */
export async function verifyMetaWebsiteCredential(datasetId:string,key:string,request:typeof fetch=fetch){
  if(!/^\d{5,32}$/.test(datasetId)||datasetId==='1473811624874204'||!key)return false;
  try{
    const url=new URL(`https://graph.facebook.com/${metaGraphVersion}/${datasetId}`);url.searchParams.set('fields','id,name,is_created_by_business,last_fired_time');
    const response=await request(url,{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(10_000)});
    const body=await response.json();
    return response.ok&&!body.error&&body.id===datasetId&&typeof body.name==='string'&&typeof body.is_created_by_business==='boolean';
  }catch{return false;}
}
