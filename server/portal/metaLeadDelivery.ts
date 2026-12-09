import type {MetaEnvironment} from '../../src/utils/metaConversions.ts';
type Db={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
/** Both lanes hold the canonical customer row before claiming. Unknown may already be accepted.
 * A locking current read avoids a pre-lock REPEATABLE READ snapshot.
 * Definitively unsent terminal records are not a claim on the other lane. Their own stable
 * event rows remain immutable: this does not retry, revive or backfill any historical event.
 */
export async function claimedMetaLead(db:Db,environment:MetaEnvironment,leadId:string,lane:'website'|'whatsapp'|'either'){
 // Include anonymous consultation events linked through the normal identity flow.
 // Keep lane filtering: the claim being queued by this lane is not its own rival.
 const consultation=(await db.query(`SELECT e.id FROM consultation_acquisitions a JOIN meta_conversion_events e ON e.environment=a.environment AND e.id=a.event_id
  JOIN portal_leads l ON l.id=a.lead_id WHERE a.environment=:p1 AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2)
  AND (:p3='either' OR (:p3='website' AND e.event_name='LeadSubmitted') OR (:p3='whatsapp' AND e.event_name='Lead'))
  AND e.state IN ('pending','sending','accepted','unknown','simulated') LIMIT 1 FOR SHARE`,[environment,leadId,lane])).rows.length>0;
 if(consultation)return true;
 return (await db.query(`SELECT e.id FROM meta_conversion_events e JOIN portal_leads l ON e.business_key=CONCAT('lead:',l.id)
  WHERE e.environment=:p1 AND e.event_name IN ('Lead','LeadSubmitted') AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2)
  AND (:p3='either' OR (:p3='website' AND e.event_name='LeadSubmitted') OR (:p3='whatsapp' AND e.event_name='Lead'))
  AND e.state IN ('pending','sending','accepted','unknown') LIMIT 1 FOR SHARE`,[environment,leadId,lane])).rows.length>0;
}
