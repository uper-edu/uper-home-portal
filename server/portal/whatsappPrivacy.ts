import {waEnvironment} from './whatsappSettings.ts';
/** Retain business/source dimensions, clear advertising match material after the existing 180-day limit. */
export async function maintainWhatsAppEvidence(db:any,clock=new Date()){
  const env=waEnvironment(),cutoff=new Date(clock.getTime()-180*86400000);
  await db.query("UPDATE whatsapp_entries SET source=JSON_REMOVE(source,'$.clicks') WHERE environment=:p1 AND created_at<:p2 AND source->'$.clicks' IS NOT NULL",[env,cutoff]);
  await db.query("UPDATE whatsapp_messages SET data=JSON_REMOVE(data,'$.referral.ctwa_clid') WHERE environment=:p1 AND created_at<:p2 AND data->'$.referral.ctwa_clid' IS NOT NULL",[env,cutoff]);
  for(const key of ['first','last']){
    await db.query(`UPDATE whatsapp_conversations SET source=JSON_REMOVE(source,'$.${key}.ctwa_clid','$.${key}.clicks') WHERE environment=:p1 AND source->>'$.${key}.observedAt'<:p2`,[env,cutoff.toISOString()]);
  }
  await db.query("UPDATE whatsapp_enrollment_contexts SET source=JSON_REMOVE(source,'$.first.ctwa_clid','$.first.clicks','$.last.ctwa_clid','$.last.clicks') WHERE environment=:p1 AND created_at<:p2",[env,cutoff]);
  await db.query("UPDATE whatsapp_enrollment_links SET source=JSON_REMOVE(source,'$.first.ctwa_clid','$.first.clicks','$.last.ctwa_clid','$.last.clicks') WHERE environment=:p1 AND created_at<:p2",[env,cutoff]);
}
