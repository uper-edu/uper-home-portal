import {openMetaData} from './metaConversions.ts';
import type {MetaDb} from './metaConversionSettings.ts';
/** A queue is not permanent identity approval. Only a bounded, unsent event can
 * wait for a later review; sending/accepted/unknown events are never replayed. */
export async function conversionDeliveryIdentity(db:MetaDb,environment:string,event:any){
 // A confirmed different-person decision resolves identity; it never authorizes
 // sharing their identifiers. Capture-time ownership checks remain independent.
 let personal=true;
 if(event.payload)try{const data=JSON.parse(openMetaData(environment,event.id,event.payload).event)?.user_data??{};personal=!!(data.em||data.ph||data.external_id||data.ctwa_clid);}catch{return null;}
 const row=event.touch_id?(await db.query(`SELECT t.lead_id,l.profile,c.profile canonical_profile,
   EXISTS(SELECT 1 FROM identity_candidates i WHERE (i.lead_id=c.id OR i.candidate_id=c.id) AND i.decision IN ('pending','shared')) conflict
   FROM meta_conversion_touches t LEFT JOIN portal_leads l ON l.id=t.lead_id
    LEFT JOIN portal_leads c ON c.id=COALESCE(NULLIF(l.profile->>'$.identityMergedInto','null'),l.id)
   WHERE t.environment=:p1 AND t.id=:p2`,[environment,event.touch_id])).rows[0]:
  typeof event.business_key==='string'&&event.business_key.startsWith('lead:')?(await db.query(`SELECT l.id lead_id,l.profile,c.profile canonical_profile,
   EXISTS(SELECT 1 FROM identity_candidates i WHERE (i.lead_id=c.id OR i.candidate_id=c.id) AND i.decision IN ('pending','shared')) conflict
   FROM portal_leads l LEFT JOIN portal_leads c ON c.id=COALESCE(NULLIF(l.profile->>'$.identityMergedInto','null'),l.id) WHERE l.id=:p1`,[event.business_key.slice(5)])).rows[0]:undefined;
 if(typeof row?.profile?.age==='number'&&row.profile.age<18||typeof row?.canonical_profile?.age==='number'&&row.canonical_profile.age<18)return 'known_child';
 if(!personal)return null;
 if(!row?.lead_id||!row.profile||!row.canonical_profile||row.canonical_profile.identityLifecycle==='pending')return 'identity_unconfirmed';
 if(Number(row.conflict))return 'identity_conflict';
 return null;
}
