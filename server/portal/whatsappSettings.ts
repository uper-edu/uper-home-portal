import {credentialSlot,credentialState,credentialSource,credentialTarget,type CredentialClient} from './integrationCredentials.ts';
import {emptyWhatsAppSettings,whatsAppSettings,type WhatsAppSettings} from '../../src/utils/whatsapp.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
export const waEnvironment=metaEnvironment;
export const waSettingsKey=()=> 'whatsapp_v1:'+waEnvironment();
export const waCredentialTarget=(s:WhatsAppSettings)=>credentialTarget([s.businessId,s.appId,s.wabaId,s.phoneNumberId]);
export async function readWhatsAppSettings(db:CredentialClient,lock=false):Promise<WhatsAppSettings>{
  return {...emptyWhatsAppSettings(),...(await db.query('SELECT value FROM portal_settings WHERE id=:p1'+(lock?' FOR UPDATE':''),[waSettingsKey()])).rows[0]?.value};
}
export async function whatsAppCredential(db:CredentialClient,s:WhatsAppSettings){
  const slot=credentialSlot('whatsapp','default');
  return credentialSource(await credentialState(db,slot),slot,waCredentialTarget(s),()=>undefined).value;
}
export async function saveWhatsAppSettings(db:CredentialClient,input:unknown,actor:string){
  const next=whatsAppSettings(input),old=await readWhatsAppSettings(db,true);
  if(next.revision!==old.revision)throw Object.assign(Error('whatsapp_revision_conflict'),{status:409});
  if(waEnvironment()!=='prod'&&next.mode==='live')throw Object.assign(Error('whatsapp_live_requires_production'),{status:400});
  if(old.phoneNumberId&&['businessId','appId','wabaId','phoneNumberId'].some(k=>old[k as keyof WhatsAppSettings]!==next[k as keyof WhatsAppSettings])&&
    (await db.query('SELECT id FROM whatsapp_conversations WHERE environment=:p1 LIMIT 1',[waEnvironment()])).rows.length)
    throw Object.assign(Error('whatsapp_phone_has_conversations'),{status:409});
  if(next.mode!=='simulation'&&!await whatsAppCredential(db,next))throw Object.assign(Error('whatsapp_credential_required'),{status:409});
  const saved={...next,revision:old.revision+1};
  await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[waSettingsKey(),saved]);
  await db.query('INSERT INTO portal_audit(actor,action,data) VALUES(:p1,:p2,:p3)',[actor,'whatsapp.settings',{before:old,after:saved}]);
  if(old.mode!==saved.mode){
    // Lock conversations before their messages/jobs, matching claim and AI finalization.
    await db.query('SELECT id FROM whatsapp_conversations WHERE environment=:p1 ORDER BY id FOR UPDATE',[waEnvironment()]);
    await db.query("UPDATE whatsapp_messages SET state='cancelled' WHERE environment=:p1 AND state='pending' AND direction='out'",[waEnvironment()]);
    await db.query("UPDATE whatsapp_conversations SET control='waiting',revision=revision+1 WHERE environment=:p1 AND control='ai' AND id IN (SELECT conversation_id FROM whatsapp_jobs WHERE environment=:p1 AND state IN ('pending','processing'))",[waEnvironment()]);
    await db.query("UPDATE whatsapp_jobs SET state='done' WHERE environment=:p1 AND state='pending'",[waEnvironment()]);
  }
  return saved;
}
