import {isDeepStrictEqual} from 'node:util';
import {deferReceptionMessages,releaseReceptionReplyCoverage} from './receptionPending.ts';
import {enrollmentWhatsAppSettings} from '../../src/utils/enrollmentWhatsAppNotifications.ts';
import {credentialSlot,credentialState,credentialSource,credentialTarget,type CredentialClient} from './integrationCredentials.ts';
import {emptyWhatsAppSettings,whatsAppSettings,workerLimit,type WhatsAppSettings} from '../../src/utils/whatsapp.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
export const waEnvironment=metaEnvironment;
export const waSettingsKey=()=> 'whatsapp_v1:'+waEnvironment();
export const waCredentialTarget=(s:WhatsAppSettings)=>credentialTarget([s.businessId,s.appId,s.wabaId,s.phoneNumberId]);
export async function readWhatsAppSettings(db:CredentialClient,lock=false):Promise<WhatsAppSettings>{
  const value=(await db.query('SELECT value FROM portal_settings WHERE id=:p1'+(lock?' FOR UPDATE':''),[waSettingsKey()])).rows[0]?.value;
  return {...emptyWhatsAppSettings(),...value,workerConcurrency:workerLimit(value?.workerConcurrency),aiTemplateSendingEnabled:value?.aiTemplateSendingEnabled===true,enrollmentNotices:enrollmentWhatsAppSettings(value?.enrollmentNotices)};
}
export async function whatsAppCredential(db:CredentialClient,s:WhatsAppSettings){
  const slot=credentialSlot('whatsapp','default');
  return credentialSource(await credentialState(db,slot),slot,waCredentialTarget(s),()=>undefined).value;
}
// The environment and resource already isolate this callback. Older standalone
// versions used the account hash as authenticated encryption metadata.
export const waVerifyTarget=credentialTarget(['whatsapp','webhook']);
export async function whatsAppVerifySource(db:CredentialClient,saved?:Awaited<ReturnType<typeof credentialState>>){
  const slot=credentialSlot('whatsapp','webhook');
  const state=saved??await credentialState(db,slot);
  return credentialSource(state,slot,state.active?.target??waVerifyTarget,()=>undefined);
}

export async function saveWhatsAppSettings(db:CredentialClient,input:unknown,actor:string){
  const next=whatsAppSettings(input),old=await readWhatsAppSettings(db,true);
  if(!Object.hasOwn(input as object,'adPrefilledMessage'))next.adPrefilledMessage=old.adPrefilledMessage;
  if(!Object.hasOwn(input as object,'workerConcurrency')){
    next.workerConcurrency=old.workerConcurrency;
    next.workerRevision=old.workerRevision;
  }
  if(next.workerRevision!==old.workerRevision)throw Object.assign(Error('whatsapp_revision_conflict'),{status:409});
  if(next.revision!==old.revision)throw Object.assign(Error('whatsapp_revision_conflict'),{status:409});
  if(waEnvironment()!=='prod'&&next.mode==='live')throw Object.assign(Error('whatsapp_live_requires_production'),{status:400});
  if(old.phoneNumberId&&['businessId','appId','wabaId','phoneNumberId'].some(k=>old[k as keyof WhatsAppSettings]!==next[k as keyof WhatsAppSettings])&&
    (await db.query('SELECT id FROM whatsapp_conversations WHERE environment=:p1 LIMIT 1',[waEnvironment()])).rows.length)
    throw Object.assign(Error('whatsapp_phone_has_conversations'),{status:409});
  if(next.mode!=='simulation'&&!await whatsAppCredential(db,next))throw Object.assign(Error('whatsapp_credential_required'),{status:409});
  if(next.enrollmentNotices.enabled){const {readEnrollmentWhatsAppTemplateStatus}=await import('./whatsappTemplates.ts');if(!(await readEnrollmentWhatsAppTemplateStatus(db,next)).some(t=>t.compatible&&Object.values(next.enrollmentNotices.templates).some(v=>v.name===t.name&&v.language===t.language)))throw Object.assign(Error('whatsapp_enrollment_template_required'),{status:409});}
  // Local processing changes must not invalidate queued messages or conversions.
  const processingChanged=next.workerConcurrency!==old.workerConcurrency||next.adPrefilledMessage!==old.adPrefilledMessage;
  const processingOnly=processingChanged&&isDeepStrictEqual({...next,workerConcurrency:old.workerConcurrency,adPrefilledMessage:old.adPrefilledMessage},old);
  const saved={...next,revision:processingOnly?old.revision:old.revision+1,workerRevision:old.workerRevision+Number(processingChanged)};
  await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[waSettingsKey(),saved]);
  await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',[actor,'whatsapp.settings',{before:old,after:saved}]);
  if(old.mode!==saved.mode){
    // Lock conversations before their messages/jobs, matching claim and AI finalization.
    await db.query('SELECT id FROM whatsapp_conversations WHERE environment=:p1 ORDER BY id FOR UPDATE',[waEnvironment()]);
    const cancelling=(await db.query("SELECT id,conversation_id,data FROM whatsapp_messages WHERE environment=:p1 AND state='pending' AND direction='out' AND actor='ai' FOR UPDATE",[waEnvironment()])).rows;
    await db.query("UPDATE whatsapp_messages SET state='cancelled' WHERE environment=:p1 AND state='pending' AND direction='out'",[waEnvironment()]);
    for(const m of cancelling)await releaseReceptionReplyCoverage(db,m.conversation_id,m.id,m.data?.receptionReplyTo??[],false);
    await db.query("UPDATE whatsapp_conversations SET control='waiting',revision=revision+1 WHERE environment=:p1 AND control='ai' AND id IN (SELECT conversation_id FROM whatsapp_jobs WHERE environment=:p1 AND state IN ('pending','processing'))",[waEnvironment()]);
    const pending=(await db.query("SELECT conversation_id,message_id FROM whatsapp_jobs WHERE environment=:p1 AND state='pending'",[waEnvironment()])).rows;
    for(const id of new Set(pending.map((j:any)=>j.conversation_id)))await deferReceptionMessages(db,id as string,pending.filter((j:any)=>j.conversation_id===id).map((j:any)=>j.message_id),'settings_changed');
  }
  return saved;
}
