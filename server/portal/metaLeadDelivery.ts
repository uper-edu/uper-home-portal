import type {MetaEnvironment} from '../../src/utils/metaConversions.ts';
type Db={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
/** Both lanes hold the canonical customer row before claiming. Unknown may already be accepted.
 * A locking current read avoids a pre-lock REPEATABLE READ snapshot.
 * Definitively unsent terminal records are not a claim on the other lane. Their own stable
 * event rows remain immutable: this does not retry, revive or backfill any historical event.
 */
export async function claimedMetaLead(db:Db,environment:MetaEnvironment,leadId:string,lane:'website'|'whatsapp'|'either'){
 return (await db.query(`SELECT e.id FROM meta_conversion_events e JOIN portal_leads l ON e.business_key=CONCAT('lead:',l.id)
  WHERE e.environment=:p1 AND e.event_name IN ('Lead','LeadSubmitted') AND (l.id=:p2 OR l.profile->>'$.identityMergedInto'=:p2)
  AND (:p3='either' OR (:p3='website' AND e.event_name='LeadSubmitted') OR (:p3='whatsapp' AND e.event_name='Lead'))
  AND e.state IN ('pending','sending','accepted','unknown') LIMIT 1 FOR SHARE`,[environment,leadId,lane])).rows.length>0;
}
