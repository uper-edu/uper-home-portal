import {LARK_DELIVERY_SETTING,isolatedLarkRuntime} from './larkChannelModes.ts';
import {credentialError as fail} from './integrationCredentials.ts';

type Db={query:Function};
export type LarkBusinessSettings={enabled:boolean;revision:number;liveAfter?:string;updatedAt?:string;updatedBy?:string};
const instant=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
export function larkBusinessEnvironment(env=process.env){
  return ['dev','test','prod'].includes(env.PORTAL_ENV||'')?env.PORTAL_ENV!:'';
}
export async function readLarkBusinessSettings(db:Db,env=process.env):Promise<LarkBusinessSettings>{
  const environment=larkBusinessEnvironment(env);
  if(!environment)return {enabled:false,revision:0};
  const value=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',[LARK_DELIVERY_SETTING+':'+environment])).rows[0]?.value;
  return {enabled:value?.enabled===true,revision:Number.isSafeInteger(value?.revision)&&value.revision>=0?value.revision:0,
    ...(typeof value?.liveAfter==='string'?{liveAfter:value.liveAfter}:{}),
    ...(typeof value?.updatedAt==='string'?{updatedAt:value.updatedAt}:{}),
    ...(typeof value?.updatedBy==='string'?{updatedBy:value.updatedBy}:{})};
}
/** Caller holds access policy lock and commits settings, receipt and audit in one transaction. */
export async function saveLarkBusinessSettings(db:Db,input:unknown,actor:string,confirmed:unknown,env=process.env){
  const environment=larkBusinessEnvironment(env);
  if(!environment)return fail(409,'credential_lark_environment_unavailable');
  const fields=input as Partial<LarkBusinessSettings>|null;
  if(!fields||Object.keys(fields).some(k=>!['enabled','revision'].includes(k))||typeof fields.enabled!=='boolean'||
    !Number.isSafeInteger(fields.revision)||Number(fields.revision)<0)return fail(400,'credential_lark_delivery_invalid');
  const old=await readLarkBusinessSettings(db,env);
  if(old.revision!==fields.revision)return fail(409,'credential_conflict');
  if(old.enabled===fields.enabled)return {settings:old,changed:false};
  if(fields.enabled&&(isolatedLarkRuntime(env)||confirmed!==true))return fail(409,'credential_lark_enable_confirmation_required');
  const now=(await db.query("SELECT DATE_FORMAT(UTC_TIMESTAMP(6),'%Y-%m-%dT%H:%i:%s.%fZ') AS now")).rows[0]?.now;
  if(typeof now!=='string'||!instant.test(now))return fail(503,'credential_unavailable');
  const settings:LarkBusinessSettings={enabled:fields.enabled,revision:old.revision+1,
    ...(fields.enabled?{liveAfter:now}:old.liveAfter?{liveAfter:old.liveAfter}:{}),updatedAt:now,updatedBy:actor};
  await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',
    [LARK_DELIVERY_SETTING+':'+environment,settings]);
  return {settings,changed:true};
}
export const LARK_BUSINESS_STOPPED='lark_business_delivery_stopped';
/** No queue rewrites. Old events stay simulated even when planned or retried after activation. */
export async function larkBusinessSendAllowed(db:Db,source:{eventId:string}|{recordedAt?:string},env=process.env){
  if(isolatedLarkRuntime(env))return false;
  const settings=await readLarkBusinessSettings(db,env);
  if(!settings.enabled)return false;
  // Preserve already-enabled legacy settings until an administrator changes the switch.
  if(settings.revision===0&&!settings.liveAfter)return true;
  if(!settings.liveAfter||!instant.test(settings.liveAfter))return false;
  const cutoff=settings.liveAfter.replace('T',' ').slice(0,-1);
  if('eventId' in source){
    return !!(await db.query('SELECT id FROM outbox WHERE id=:p1 AND created_at>CAST(:p2 AS DATETIME(6))',
      [source.eventId,cutoff])).rows.length;
  }
  // Binding notices store the original DB timestamp, never the later attempt time.
  return typeof source.recordedAt==='string'&&instant.test(source.recordedAt)&&source.recordedAt>settings.liveAfter;
}
export async function requireLarkBusinessSend(db:Db,source:{eventId:string}|{recordedAt?:string},env=process.env){
  if(!await larkBusinessSendAllowed(db,source,env))throw Error(LARK_BUSINESS_STOPPED);
}
