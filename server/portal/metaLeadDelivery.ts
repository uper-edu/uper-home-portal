import type {MetaEnvironment} from '../../src/utils/metaConversions.ts';
type Db={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
/** Called under the canonical customer lock. An acquisition survives delivery failure.
 * Only the transaction enqueueing its own new acquisition can exclude that row.
 * Read current rows even if an earlier consistent read predated the lock. */
export async function claimedMetaLead(db:Db,environment:MetaEnvironment,leadId:string,currentAcquisitionId=''){
 const claimed=await db.query(`SELECT e.id FROM consultation_acquisitions e JOIN portal_leads l ON l.id=e.lead_id
  WHERE e.environment=:p1 AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2)
  AND e.id<>:p3 LIMIT 1 FOR SHARE`,[environment,leadId,currentAcquisitionId]);
 if(claimed.rows.length)return true;
 // Website registrations and legacy events may not have a consultation record.
 return (await db.query(`SELECT e.id FROM meta_conversion_events e JOIN portal_leads l ON e.business_key=CONCAT('lead:',l.id)
  WHERE e.environment=:p1 AND e.event_name IN ('Lead','LeadSubmitted') AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2)
  AND (e.state IN ('pending','sending','accepted','unknown') OR e.mode='live') LIMIT 1 FOR SHARE`,[environment,leadId])).rows.length>0;
}
