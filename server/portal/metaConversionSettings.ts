import {randomUUID} from 'node:crypto';
import {emptyMetaSettings,metaPolicyVersion,type MetaEnvironment,type MetaSettings} from '../../src/utils/metaConversions.ts';
import {credentialSlot,credentialState,credentialSource,credentialTarget,type CredentialClient} from './integrationCredentials.ts';
export type MetaDb=CredentialClient;
export const metaEnvironment=():MetaEnvironment=>credentialSlot('meta-capi','default').environment as MetaEnvironment;
export const metaSettingsKey=(env:MetaEnvironment)=>'meta_conversions_v1:'+env;
export const metaCredentialTarget=(datasetId:string)=>credentialTarget(['meta-capi-v1',datasetId]);
export async function readMetaSettings(db:MetaDb,environment=metaEnvironment()):Promise<MetaSettings>{
  return (await db.query('SELECT value FROM portal_settings WHERE id=:p1',[metaSettingsKey(environment)])).rows[0]?.value??emptyMetaSettings();
}
export async function metaCredential(db:MetaDb,settings:MetaSettings,env=metaEnvironment()){
  const slot=credentialSlot('meta-capi','default',env);
  return credentialSource(await credentialState(db,slot),slot,metaCredentialTarget(settings.datasetId),()=>undefined).value;
}
const invalid=(code:string,status=400):never=>{throw Object.assign(Error('credential_'+code),{status});};
export async function saveMetaSettings(db:MetaDb,input:any,env=metaEnvironment(),clock=new Date()){
  if(!input||!Number.isSafeInteger(input.revision)||typeof input.enabled!=='boolean'||!['simulation','test_events','live'].includes(input.mode)||
    input.pixelEnabled!==undefined&&typeof input.pixelEnabled!=='boolean'||
    typeof input.datasetId!=='string'||input.datasetId!==''&&!/^\d{5,32}$/.test(input.datasetId)||typeof input.testEventCode!=='string'||!/^\w{0,100}$/.test(input.testEventCode))invalid('meta_settings_invalid');
  if(env!=='prod'&&input.mode==='live')invalid('meta_live_production_only');
  if(input.datasetId==='1473811624874204')invalid('meta_website_dataset_required');
  const current=await readMetaSettings(db,env);
  if(current.revision!==input.revision)invalid('conflict',409);
  const pixelEnabled=input.pixelEnabled??(current.pixelEnabled===true);
  if(pixelEnabled||input.enabled&&input.mode!=='simulation'){
    if(!input.datasetId||input.enabled&&input.mode==='test_events'&&!input.testEventCode)invalid('meta_target_required');
    // Never let development/test address an already-bound production data source.
    const other=env==='prod'?['dev','test'] as const:['prod'] as const;
    for(const e of other){const settings=await readMetaSettings(db,e);if(settings.datasetId&&settings.datasetId===input.datasetId)invalid('meta_environment_target_conflict',409);}
    if(input.enabled&&input.mode!=='simulation'&&!(await metaCredential(db,input,env))?.key)invalid('meta_key_required',409);
  }
  const changed=current.enabled!==input.enabled||current.mode!==input.mode||current.datasetId!==input.datasetId||current.testEventCode!==input.testEventCode;
  const next:MetaSettings={revision:current.revision+1,enabled:input.enabled,pixelEnabled,mode:input.mode,datasetId:input.datasetId,testEventCode:input.testEventCode,
    generation:changed?randomUUID():current.generation,enabledAt:input.enabled?(changed?clock.toISOString():current.enabledAt):null,policyVersion:metaPolicyVersion};
  await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[metaSettingsKey(env),next]);
  if(changed)await db.query("UPDATE meta_conversion_events SET state='cancelled',reason='configuration_changed',payload=NULL WHERE environment=:p1 AND state IN ('pending','sending')",[env]);
  return next;
}
