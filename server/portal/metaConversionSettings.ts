import {createHash,randomUUID} from 'node:crypto';
import {emptyMetaSettings,metaPolicyVersion,type MetaEnvironment,type MetaSettings} from '../../src/utils/metaConversions.ts';
import {credentialSlot,credentialState,credentialSource,credentialTarget,type CredentialClient} from './integrationCredentials.ts';
export type MetaDb=CredentialClient;
export const metaEnvironment=():MetaEnvironment=>credentialSlot('meta-capi','default').environment as MetaEnvironment;
export const metaSettingsKey=(env:MetaEnvironment)=>'meta_conversions_v1:'+env;
export const metaCredentialTarget=(datasetId:string)=>credentialTarget(['meta-capi-v1',datasetId]);
export const automaticMetaGeneration=(value:string)=>/^a2:[a-f0-9]{32}$/.test(value)?value:'a2:'+createHash('sha256').update('uper-meta-automatic-v2\0'+value).digest('hex').slice(0,32);
export async function readMetaSettings(db:MetaDb,environment=metaEnvironment()):Promise<MetaSettings>{
  const stored=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',[metaSettingsKey(environment)])).rows[0]?.value??emptyMetaSettings();
  // Legacy enabled/pixelEnabled/mode fields no longer control delivery.
  return {...stored,enabled:!!stored.datasetId,pixelEnabled:!!stored.datasetId,mode:environment==='prod'?'live':'test_events',generation:automaticMetaGeneration(stored.generation)};

}
export async function metaCredential(db:MetaDb,settings:MetaSettings,env=metaEnvironment()){
  const slot=credentialSlot('meta-capi','default',env);
  return credentialSource(await credentialState(db,slot),slot,metaCredentialTarget(settings.datasetId),()=>undefined).value;
}
const invalid=(code:string,status=400):never=>{throw Object.assign(Error('credential_'+code),{status});};
export async function saveMetaSettings(db:MetaDb,input:any,env=metaEnvironment(),clock=new Date()){
  if(!input||!Number.isSafeInteger(input.revision)||typeof input.datasetId!=='string'||input.datasetId!==''&&!/^\d{5,32}$/.test(input.datasetId)||typeof input.testEventCode!=='string'||!/^\w{0,100}$/.test(input.testEventCode))invalid('meta_settings_invalid');
  if(input.datasetId==='1473811624874204')invalid('meta_website_dataset_required');
  const current=await readMetaSettings(db,env);
  if(current.revision!==input.revision)invalid('conflict',409);
  const other=env==='prod'?['dev','test'] as const:['prod'] as const;
  for(const e of other){const settings=await readMetaSettings(db,e);if(input.datasetId&&settings.datasetId===input.datasetId)invalid('meta_environment_target_conflict',409);}
  const changed=current.datasetId!==input.datasetId||current.testEventCode!==input.testEventCode;
  const next:MetaSettings={revision:current.revision+1,enabled:!!input.datasetId,pixelEnabled:!!input.datasetId,mode:env==='prod'?'live':'test_events',datasetId:input.datasetId,testEventCode:input.testEventCode,
    generation:changed?randomUUID():current.generation,enabledAt:current.enabledAt??clock.toISOString(),policyVersion:metaPolicyVersion};
  const {enabled:_enabled,pixelEnabled:_pixelEnabled,mode:_mode,...stored}=next;
  await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[metaSettingsKey(env),stored]);
  if(changed)await db.query("UPDATE meta_conversion_events SET state='cancelled',reason='configuration_changed',payload=NULL WHERE environment=:p1 AND state IN ('pending','sending')",[env]);
  return {...next,generation:automaticMetaGeneration(next.generation)};
}
