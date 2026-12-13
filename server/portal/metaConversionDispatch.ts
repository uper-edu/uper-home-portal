import {reportFailure} from '../failures.ts';
import {conversionDeliveryIdentity} from './conversionDeliveryIdentity.ts';
import {randomUUID} from 'node:crypto';
import {metaPolicyVersion,metaRetentionMs,type MetaEnvironment} from '../../src/utils/metaConversions.ts';
import {withoutCtwaMatching} from '../../src/utils/metaWhatsApp.ts';
import {readMetaSettings,metaEnvironment,metaCredential,type MetaDb} from './metaConversionSettings.ts';
import {openMetaData,sealMetaData,metaTimestamp} from './metaConversions.ts';
import {metaGraphVersion} from './metaAdsCredential.ts';
import {metaReceiptDiagnostic} from './metaReceipt.ts';
import type {MetaReceiptDiagnostic} from '../../src/utils/metaReceipt.ts';

type Transaction=<T>(work:(db:MetaDb)=>Promise<T>)=>Promise<T>;
type Outcome={state:'accepted'|'rejected'|'unknown'|'pending'|'failed';reason:string|null;httpStatus?:number;providerReceipt?:MetaReceiptDiagnostic};
/** Never expose provider bodies: they may echo credentials or matching data. */
export function metaResponseOutcome(status:number,body:any,attempts:number):Outcome{
  const providerReceipt=metaReceiptDiagnostic(body);
  if(status>=200&&status<300&&body?.events_received===1&&!body.error)return {state:'accepted',reason:providerReceipt.warning,httpStatus:status,providerReceipt};
  if(body?.error&&(status===429||status>=500))return {state:attempts<5?'pending':'failed',reason:'provider_temporary_error',httpStatus:status,providerReceipt};
  if(body?.error&&status>=400&&status<500)return {state:'rejected',reason:body.error.code===190?'token_rejected':status===403?'permission_denied':'provider_rejected',httpStatus:status,providerReceipt};
  return {state:'unknown',reason:'provider_result_unknown',httpStatus:status,providerReceipt};
}
export async function maintainMetaPrivacy(db:MetaDb,env:MetaEnvironment,clock=new Date()){
  await db.query('UPDATE meta_conversion_consents SET payload=NULL,actor_key=NULL WHERE environment=:p1 AND expires_at<=:p2',[env,clock]);
  await db.query('UPDATE meta_conversion_touches SET payload=NULL,consent_id=NULL WHERE environment=:p1 AND updated_at<=:p2',[env,new Date(clock.getTime()-180*86400000)]);
  // Click expiry is independent of later contact edits or visits. Bounded maintenance never
  // refreshes updated_at or extends the retention of other matching material.
  const ctwaExpired=(await db.query("SELECT id,payload,last_source FROM meta_conversion_touches WHERE environment=:p1 AND last_source->>'$.whatsappMatchingExpiresAt'<=:p2 AND payload IS NOT NULL ORDER BY updated_at,id LIMIT 50 FOR UPDATE SKIP LOCKED",[env,clock.toISOString()])).rows;
  for(const row of ctwaExpired){
    let payload:string|null=null;try{payload=sealMetaData(env,row.id,withoutCtwaMatching(openMetaData(env,row.id,row.payload)));}catch(error){reportFailure('meta.conversion_payload_failed',error);/* Unreadable matching is discarded, not retained indefinitely. */}
    const source={...row.last_source};delete source.whatsappMatchingExpiresAt;
    await db.query('UPDATE meta_conversion_touches SET payload=:p3,last_source=:p4 WHERE environment=:p1 AND id=:p2',[env,row.id,payload,source]);
  }
  const expired=(await db.query("SELECT id FROM meta_conversion_events FORCE INDEX (PRIMARY) WHERE environment=:p1 AND state='pending' AND occurred_at<:p2 ORDER BY id LIMIT 50 FOR UPDATE SKIP LOCKED",[env,new Date(clock.getTime()-7*86400000)])).rows;
  for(const row of expired)await db.query("UPDATE meta_conversion_events SET state='expired',reason='event_too_old',payload=NULL WHERE environment=:p1 AND id=:p2",[env,row.id]);
}
export async function dispatchMetaConversions({transaction,request=fetch,clock=new Date(),environment=metaEnvironment()}:{transaction:Transaction;request?:typeof fetch;clock?:Date;environment?:MetaEnvironment}){
  const candidate=await transaction(async db=>{
    const settings=await readMetaSettings(db,environment);if(!settings.revision)return;
    await maintainMetaPrivacy(db,environment,clock);
    // A previous process may have sent before losing its response. Never automatically replay it.
    // Lock the primary record before changing secondary status indexes, matching finalization.
    // A broad status-index UPDATE takes the opposite order and can deadlock a live sender.
    const interrupted=(await db.query("SELECT id,attempt_id FROM meta_conversion_events FORCE INDEX (PRIMARY) WHERE environment=:p1 AND state='sending' AND claimed_at<:p2 ORDER BY id LIMIT 50 FOR UPDATE SKIP LOCKED",[environment,new Date(clock.getTime()-60_000)])).rows;
    for(const row of interrupted){
      await db.query("UPDATE meta_conversion_events SET state='unknown',reason='interrupted_delivery',payload=NULL WHERE environment=:p1 AND id=:p2",[environment,row.id]);
      if(row.attempt_id)await db.query("UPDATE meta_conversion_attempts SET outcome='unknown',reason='interrupted_delivery',finished_at=:p3 WHERE environment=:p1 AND id=:p2 AND outcome='sending'",[environment,row.attempt_id,clock]);
    }
    if(!settings.datasetId)return;
    const row=(await db.query(`SELECT * FROM meta_conversion_events WHERE environment=:p1 AND event_name<>'LeadSubmitted' AND state='pending' AND next_at<=:p2
      ORDER BY event_name IN ('PageView','ViewContent'),created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`,[environment,clock])).rows[0];
    if(!row)return;
    const identity=await conversionDeliveryIdentity(db,environment,row);
    if(identity){await db.query('UPDATE meta_conversion_events SET reason=:p3,next_at=:p4 WHERE environment=:p1 AND id=:p2',[environment,row.id,identity,new Date(clock.getTime()+60000)]);return;}
    const attemptId=randomUUID();
    await db.query("UPDATE meta_conversion_events SET state='sending',claimed_at=:p3,attempt_id=:p4,attempts=attempts+1 WHERE environment=:p1 AND id=:p2",[environment,row.id,clock,attemptId]);
    await db.query("INSERT INTO meta_conversion_attempts(environment,id,event_id,started_at,outcome) VALUES(:p1,:p2,:p3,:p4,'sending')",[environment,attemptId,row.id,clock]);
    return {...row,attempt_id:attemptId,attempts:Number(row.attempts)+1};
  });
  if(!candidate)return;
  // Hold configuration during the bounded request so target changes cannot race delivery.
  return transaction(async db=>{
    await db.query('SELECT value FROM portal_settings WHERE id=:p1 FOR SHARE',['meta_conversions_v1:'+environment]);
    const settings=await readMetaSettings(db,environment);
    const event=(await db.query('SELECT state,attempt_id FROM meta_conversion_events WHERE environment=:p1 AND id=:p2 FOR UPDATE',[environment,candidate.id])).rows[0];
    if(event?.state!=='sending'||event.attempt_id!==candidate.attempt_id)return;
    const invalid=!settings.datasetId||settings.generation!==candidate.generation||settings.datasetId!==candidate.dataset_id||settings.mode!==candidate.mode||
      environment!=='prod'&&settings.mode==='live';
    let outcome:Outcome|{state:'cancelled'|'simulated'|'expired';reason:string|null};
    const firstAttempt=candidate.attempts>1?(await db.query('SELECT MIN(started_at) AS started_at FROM meta_conversion_attempts WHERE environment=:p1 AND event_id=:p2',[environment,candidate.id])).rows[0]?.started_at:undefined;
    const identity=await conversionDeliveryIdentity(db,environment,candidate);
    if(identity)outcome={state:'pending',reason:identity};
    else if(invalid)outcome={state:'cancelled',reason:'eligibility_changed'};
    else if(environment!=='prod'&&!settings.testEventCode)outcome={state:'failed',reason:'test_code_missing'};
    else {
      const credentials=await metaCredential(db,settings,environment);
      if(!credentials?.key)outcome={state:'failed',reason:'credential_unavailable'};
      else if(!candidate.payload)outcome={state:'failed',reason:'payload_unavailable'};
      else if(clock.getTime()-metaTimestamp(candidate.occurred_at)>7*86400000)outcome={state:'expired',reason:'event_too_old'};
      else if(firstAttempt&&clock.getTime()-metaTimestamp(firstAttempt)>47*3600000)outcome={state:'failed',reason:'retry_window_closed'};
      else {
        try{
          const sealed=openMetaData(environment,candidate.id,candidate.payload),payload=JSON.parse(sealed.event);
          if(payload.user_data?.ctwa_clid){
            const {readWhatsAppSettings}=await import('./whatsappSettings.ts');const whatsapp=await readWhatsAppSettings(db);
            const at=Date.parse(sealed.ctwaObservedAt??'');
            if(!Number.isFinite(at)||at>clock.getTime()+60000||clock.getTime()-at>=metaRetentionMs||whatsapp.messagingDatasetId!==settings.datasetId||whatsapp.wabaId!==payload.user_data.whatsapp_business_account_id){
              delete payload.user_data.ctwa_clid;delete payload.user_data.whatsapp_business_account_id;
              await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',['system','meta.ctwa.matching',{environment,eventId:candidate.id,eventName:candidate.event_name,status:'omitted_before_delivery'}]);
            }
          }
          const url=`https://graph.facebook.com/${metaGraphVersion}/${settings.datasetId}/events`;
          const response=await request(url,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+credentials.key,'Content-Type':'application/json'},
            body:JSON.stringify({data:[payload],...(settings.mode==='test_events'?{test_event_code:settings.testEventCode}:{})}),signal:AbortSignal.timeout(10_000)});
          const body=await response.json().catch(error=>{reportFailure('meta.conversion_response_invalid',error);return null;});
          outcome=metaResponseOutcome(response.status,body,candidate.attempts);
        }catch(error){reportFailure('meta.conversion_unknown',error);outcome={state:'unknown',reason:'network_result_unknown'};}
      }
    }
    const delay=[60_000,300_000,1800_000,7200_000][Math.min(candidate.attempts-1,3)];
    await db.query('UPDATE meta_conversion_events SET state=:p3,reason=:p4,next_at=:p5,payload=:p6 WHERE environment=:p1 AND id=:p2 AND attempt_id=:p7',
      [environment,candidate.id,outcome.state,outcome.reason,new Date(clock.getTime()+delay),outcome.state==='pending'?candidate.payload:null,candidate.attempt_id]);
    await db.query('UPDATE meta_conversion_attempts SET finished_at=:p3,outcome=:p4,http_status=:p5,reason=:p6 WHERE environment=:p1 AND id=:p2',
      [environment,candidate.attempt_id,new Date(),outcome.state,'httpStatus' in outcome?outcome.httpStatus??null:null,outcome.reason]);
    if('providerReceipt' in outcome&&outcome.providerReceipt&&!['PageView','ViewContent'].includes(candidate.event_name))await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',[
      'system','meta.conversion.receipt',{environment,eventId:candidate.id,eventName:candidate.event_name,
        attemptId:candidate.attempt_id,attempt:candidate.attempts,datasetId:candidate.dataset_id,
        receivedAt:new Date().toISOString(),httpStatus:outcome.httpStatus,outcome:outcome.state,receipt:outcome.providerReceipt},
    ]);
    return outcome.state;
  });
}
