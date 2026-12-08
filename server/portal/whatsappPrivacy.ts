import {waEnvironment} from './whatsappSettings.ts';
/** Retain business/source dimensions, clear advertising match material after the existing 180-day limit. */
export async function maintainWhatsAppEvidence(db:any,clock=new Date()){
  const env=waEnvironment(),cutoff=new Date(clock.getTime()-180*86400000);
  await db.query("UPDATE whatsapp_entries SET source=JSON_REMOVE(source,'$.encryptedContact') WHERE environment=:p1 AND expires_at<:p2 AND source->>'$.kind'='enrollment_contact_prefill' AND source->'$.encryptedContact' IS NOT NULL",[env,clock]);
  await db.query("UPDATE whatsapp_entries SET source=JSON_REMOVE(source,'$.clicks') WHERE environment=:p1 AND created_at<:p2 AND source->'$.clicks' IS NOT NULL",[env,cutoff]);
  await db.query("UPDATE whatsapp_messages SET data=JSON_REMOVE(data,'$.referral.ctwa_clid') WHERE environment=:p1 AND created_at<:p2 AND data->'$.referral.ctwa_clid' IS NOT NULL",[env,cutoff]);
  // Retain the legacy creation-age cleanup for old snapshots that have no observedAt.
  for(const table of ['whatsapp_enrollment_contexts','whatsapp_enrollment_links'])await db.query(`UPDATE ${table} SET source=JSON_REMOVE(source,'$.first.ctwa_clid','$.first.clicks','$.last.ctwa_clid','$.last.clicks') WHERE environment=:p1 AND created_at<:p2`,[env,cutoff]);
  for(const key of ['first','last']){
    for(const table of ['whatsapp_conversations','whatsapp_enrollment_contexts','whatsapp_enrollment_links']){
      await db.query(`UPDATE ${table} SET source=JSON_REMOVE(source,'$.${key}.ctwa_clid','$.${key}.clicks') WHERE environment=:p1 AND source->>'$.${key}.observedAt'<:p2`,[env,cutoff.toISOString()]);
    }
    // Catalogue-link snapshots live on outbound messages. Their creation time must not
    // give an older originating click a fresh 180-day retention window.
    await db.query(`UPDATE whatsapp_messages SET data=JSON_REMOVE(data,'$.enrollmentBrowseContext.source.${key}.ctwa_clid','$.enrollmentBrowseContext.source.${key}.clicks') WHERE environment=:p1 AND data->>'$.enrollmentBrowseContext.source.${key}.observedAt'<:p2`,[env,cutoff.toISOString()]);
  }
}
