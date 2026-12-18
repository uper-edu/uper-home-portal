import {mountSalesIntake} from './salesIntake.ts';
import {enrollmentSourceAttribution} from '../../src/utils/enrollmentSource.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
import {customerEnrollmentProgress,type EnrollmentBusinessProgress} from '../../src/utils/crmEnrollmentProgress.ts';
import {enrollmentFinanceEvidence,enrollmentPaymentPaused,readEnrollmentLearnerPaymentRows,withEnrollmentReceiptProofLinks} from './enrollmentLearnerPayments.ts';
import {promoteProvisionalCustomer} from './enrollmentProvisionalCustomers.ts';
import {emailVerificationPending,customerAwaitingEmailQualification} from '../../src/utils/crmEmailVerification.ts';
import {createHash} from 'node:crypto';
import {portalVisitorToken,readEnrollmentEmailSession} from './enrollmentVisitorSession.ts';
import {recordMetaCustomer,snapshotMetaEnrollmentInterest} from './metaConversions.ts';
import type {MetaCourseContext} from '../../src/utils/metaCourseContext.ts';
import {classPaymentClock} from './enrollmentClassTimeSql.ts';
import type { Express, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { allowed, type Employee } from './identity.ts';
import { permittedRecord } from '../../src/utils/accessControl.ts';
import { canReviewIdentityRole } from '../../src/utils/crmOutreach.ts';
import { validContactEmail } from '../../src/utils/contactEmail.ts';
import { isSalesProgressStage } from '../../src/utils/crmSalesProgress.ts';
import { contactPaused } from '../../src/utils/crmContact.ts';
import { priorityAgreements } from '../../src/utils/crmAgreementPresentation.ts';
import { pendingFollowUps } from '../../src/utils/crmFollowUp.ts';
import { enrollmentLearnerNameKey, enrollmentOrderStatus } from '../../src/utils/enrollmentOrderStatus.ts';
import { validMutationOrigin } from './accessTransport.ts';
import { assignNewLead } from './autoAssignment.ts';
import { event } from './store.ts';
import {assignedFaculty} from './faculty.ts';
import { canonicalIdentity, lockIdentityRegistry } from './identityConsolidation.ts';
import { discoverIdentity, identityControls, pendingIdentity } from './identityReview.ts';
import { contactPhoneLookupDigits, fact, invalid, normalizeContactPhone, operation } from './trustWorkflow.ts';
import { lockEnrollmentEmail } from './enrollmentEmailAccess.ts';
import { opportunitySourceKind, type OpportunitySourceRef } from '../../src/utils/crmOpportunitySources.ts';
import { salesProgressContext } from './salesProgress.ts';
import { enrollmentOpportunityLevels } from '../../src/utils/enrollmentCatalog.ts';
import { latestAssistanceMail } from './enrollmentNotices.ts';
import { enrollmentAssistanceLink } from './enrollmentEmail.ts';
import { lockPurchaseIntentSuggestion, purchaseIntentReviewable, readOpportunityChatEvidence, recordPurchaseIntentReview } from './purchaseIntentSuggestions.ts';

type Client = { query: (sql: string, params?: unknown[]) => Promise<{rows: any[];rowCount?:number}> };
type RecordKind = 'order' | 'waitlist' | 'demand';
type Submission = { kind: RecordKind; id: string; email: string; phone: string; name?: string; level?: string; emailVerified?: boolean; selfEnrollment?:boolean; metaCourse?:MetaCourseContext;metaIntentId?:string };
type IdentitySubmission=Omit<Submission,'kind'>&{kind:RecordKind|'intent'};

async function activeOpportunityCandidates(c:Client,lead:{id:string;profile:any},level:string,learnerName?:string) {
  const rows=(await c.query(`SELECT o.* FROM enrollment_opportunities o JOIN portal_leads l ON l.id=o.lead_id
    WHERE (l.id=:p1 OR l.profile->>'$.identityMergedInto'=:p1) AND o.level=:p2
    AND (o.sales_stage IS NULL OR o.sales_stage<>'progress:closed')
    AND NOT EXISTS (SELECT 1 FROM enrollment_customer_records r JOIN enrollment_orders e ON r.kind='order' AND e.id=r.record_id
      WHERE r.opportunity_id=o.id AND e.state IN ('paid','recovered','refunding','refunded'))
    ORDER BY o.created_at,o.id`,[lead.id,level])).rows;
  const records=await opportunityRecordsById(c,rows);
  return rows.filter(row=>{const related=records.get(row.id)??[];const names=row.learner_name?[row.learner_name]:related.map(r=>r.learnerName).filter(Boolean);return isOpenOpportunity(projectOpportunity(row,related,lead.profile))&&(!learnerName||(names.length?names.every(n=>enrollmentLearnerNameKey(n)===enrollmentLearnerNameKey(learnerName)):enrollmentLearnerNameKey(lead.profile.fullName??'')===enrollmentLearnerNameKey(learnerName)));});
}


async function createEnrollmentOpportunity(c:Client,leadId:string,level:string,learnerName?:string){
 const id=randomUUID();
 await c.query("INSERT INTO enrollment_opportunities(id,lead_id,level,learner_name,sales_stage,created_at) VALUES(:p1,:p2,:p3,:p4,'progress:unreached',UTC_TIMESTAMP(6))",[id,leadId,level,learnerName??null]);
 return id;
}

/** Registry lock held by caller. Fixed-class purchases are independent, even at the same level.
 * Repeated intents are already locked/deduplicated by their request. An existing seat is the
 * only automatic reuse here; this never grants access to that order or rewrites historical links.
 * General, unselected course interests keep their existing matching policy.
 */
export async function ensureEnrollmentIntentOpportunity(c:Client,lead:{id:string;profile:any},level:string,learnerName:string,fixedClass?:{classId:string;orderId?:string|null}){
 if(lead.profile.identityLifecycle==='pending'||!enrollmentOpportunityLevels.includes(level))return null;
 if(fixedClass){
   const seats=(await c.query(`SELECT e.id,e.data,r.opportunity_id FROM enrollment_orders e
     JOIN enrollment_customer_records r ON r.kind='order' AND r.record_id=e.id
     JOIN portal_leads l ON l.id=r.lead_id JOIN enrollment_classes b ON b.id=e.class_id
     WHERE (l.id=:p1 OR l.profile->>'$.identityMergedInto'=:p1) AND e.class_id=:p2
       AND (e.id=:p3 OR (e.state NOT IN ('expired','ended','refunding','refunded')
         AND (e.state<>'awaiting_payment' OR e.received>0 OR e.payment_due_at>=${classPaymentClock('b.')} OR e.upload_expires_at>=UTC_TIMESTAMP(6)))) ORDER BY e.created_at,e.id`,
     [lead.id,fixedClass.classId,fixedClass.orderId??null])).rows;
   const matchingSeats=seats.filter(row=>enrollmentLearnerNameKey(row.data?.name??'')===enrollmentLearnerNameKey(learnerName));
   const seat=matchingSeats.find(row=>row.id===fixedClass.orderId)??matchingSeats[0];
   if(seat?.opportunity_id)return seat.opportunity_id as string;
   const id=await createEnrollmentOpportunity(c,lead.id,level,learnerName);
   if(seat)await c.query("UPDATE enrollment_customer_records SET opportunity_id=:p2 WHERE kind='order' AND record_id=:p1 AND opportunity_id IS NULL",[seat.id,id]);
   return id;
 }
 const candidates=await activeOpportunityCandidates(c,lead,level,learnerName);
 if(candidates.length===1)return candidates[0].id as string;
 if(candidates.length)return null;
 return createEnrollmentOpportunity(c,lead.id,level,learnerName);
}

/** Request context is supplied by the self-enrollment route, never by a client customer ID. */
export type EnrollmentVisitorContext = {cookies?:string;scope?:string};
async function consultationIdentity(c:Client,record:IdentitySubmission,visitor?:EnrollmentVisitorContext){
  if(!['order','intent'].includes(record.kind)||record.emailVerified!==true||!visitor||!record.name?.trim())return null;
  const token=portalVisitorToken(visitor.cookies);
  if(!token||visitor.scope!==createHash('sha256').update(token).digest('hex'))return null;
  if(await readEnrollmentEmailSession(c,visitor.cookies,record.email)!==record.email)return null;
  // The identity-registry lock is already held. Lock the visitor next, as registration does,
  // so a concurrent contact edit cannot change the person while the order is associated.
  const session=(await c.query('SELECT lead_id FROM visitor_sessions WHERE id=:p1 AND expires_at>UTC_TIMESTAMP(6) FOR UPDATE',[token])).rows[0];
  if(!session?.lead_id)return null;
  const lead=(await c.query('SELECT id,profile FROM portal_leads WHERE id=:p1 FOR UPDATE',[session.lead_id])).rows[0];
  if(!lead||lead.profile.identityMergedInto||lead.profile.identityLifecycle==='pending')return null;
  const profile=lead.profile,phone=normalizeContactPhone(record.phone);
  if(!phone||normalizeContactPhone(profile.whatsapp)!==phone||
    typeof profile.email!=='string'||profile.email.trim().toLowerCase()!==record.email||
    typeof profile.fullName!=='string'||enrollmentLearnerNameKey(profile.fullName)!==enrollmentLearnerNameKey(record.name))return null;
  const decisions=(await c.query(`SELECT lead_id,candidate_id FROM identity_candidates
    WHERE (lead_id=:p1 OR candidate_id=:p1) AND decision IN ('pending','different','shared') FOR UPDATE`,[lead.id])).rows;
  if(decisions.length)return null;
  const others=(await c.query(`SELECT id FROM portal_leads WHERE id<>:p1 AND
    (LOWER(TRIM(profile->>'$.email'))=:p2 OR REGEXP_REPLACE(profile->>'$.whatsapp','[^0-9]','')
      IN (SELECT phone FROM JSON_TABLE(:p3,'$[*]' COLUMNS(phone VARCHAR(40) PATH '$')) AS contact_phones)) FOR UPDATE`,
    [lead.id,record.email,JSON.stringify(contactPhoneLookupDigits(record.phone))])).rows;
  if(others.length)return null;
  // Only persist the newly proven email fact. Keep ownership, first source, tasks and sales state.
  if(profile.enrollmentEmailVerified!==true){
    lead.profile={...profile,enrollmentEmailVerified:true};
    await c.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[lead.id,lead.profile]);
    await fact(c,lead.id,'enrollment.email_verified','visitor',{kind:record.kind,recordId:record.id,via:'current_visitor'});
  }
  return lead;
}

async function identityForSubmission(c: Client, { email, phone, name, emailVerified = true, selfEnrollment=false,metaCourse,metaIntentId }: IdentitySubmission) {
  const normalized = normalizeContactPhone(phone);
  const anchors = emailVerified ? (await c.query(`SELECT id,profile FROM portal_leads
    WHERE LOWER(profile->>'$.email')=:p1 AND profile->>'$.enrollmentEmailVerified'='true'`, [email])).rows : [];
  const compatible = anchors.filter(row => normalized && normalizeContactPhone(row.profile.whatsapp) === normalized &&
    (!name || enrollmentLearnerNameKey(name) === enrollmentLearnerNameKey(row.profile.fullName)));
  // An identical registration already held for review may add facts to that same submission.
  const roots = new Map();
  for (const anchor of compatible) {
    const root = await canonicalIdentity(c, anchor.id);
    if (root) roots.set(root.id, root);
  }
  if (roots.size === 1 && (name || anchors.length === 1)) {
    const root = [...roots.values()][0];
    const aliases = (await c.query(`SELECT id,profile FROM portal_leads
      WHERE LOWER(profile->>'$.email')=:p1 OR REGEXP_REPLACE(profile->>'$.whatsapp','[^0-9]','')
        IN (SELECT phone FROM JSON_TABLE(:p2,'$[*]' COLUMNS(phone VARCHAR(40) PATH '$')) AS contact_phones)`,
    [email,JSON.stringify(contactPhoneLookupDigits(phone))])).rows;
    const otherMatches = aliases.filter(row => row.id !== root.id && row.profile.identityMergedInto !== root.id);
    if (!otherMatches.length || root.profile.identityLifecycle === 'pending') return root;
    // Respect human decisions on a previously confirmed group with shared contacts.
    const reviewed = (await c.query(`SELECT candidate_id FROM identity_candidates
      WHERE lead_id=:p1 AND decision IN ('different','shared')`, [root.id])).rows;
    if (otherMatches.every(row => reviewed.some(decision => decision.candidate_id===row.id))) return root;
  }

  const id = randomUUID();
  const submittedAt = new Date().toISOString();
  const profile = {
    id, fullName:name || email, name:name || email, email, whatsapp:phone, team:'sales', owner:null,
    entryPoint:'enrollment', enrollmentEmailVerified:emailVerified, submittedAt, identityLifecycle:'independent',
  };
  const inserted = (await c.query('INSERT INTO portal_leads(id,profile) VALUES(:p1,:p2)', [id,profile])).rows[0];
  const visitorId = randomUUID();
  await c.query('INSERT INTO visitor_sessions(id,lead_id,expires_at) VALUES(:p1,:p2,UTC_TIMESTAMP(6))', [visitorId,id]);
  const matched = await discoverIdentity(c,visitorId,id,profile);
  const saved = {...profile,businessNumber:inserted.business_number,
    ...(matched ? {identityLifecycle:'pending'} : {currentStage:'progress:unreached',tier:'Unqualified',stageUpdatedAt:submittedAt})};
  await c.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1', [id,saved]);
  if (!matched && emailVerified) {
    await assignNewLead(c,id,'registration');
    // A learner's own enrollment is a new registration for CRM, like the site questionnaire.
    // Pending identities are announced when released; staff-entered customers need no alert.
    await event(c,'lead.created',id,{source:'enrollment',...(metaIntentId?{enrollmentIntentId:metaIntentId,enrollmentEmailVerified:true}:{})});
  }
  if(emailVerified)await recordMetaCustomer(c,id,{email,phone,verifiedEmailOnly:!selfEnrollment,isNew:true,pending:!!matched,course:metaCourse,intentId:metaIntentId});
  return {id,profile:saved,newCustomer:true};
}

/** Promotion from a saved intent creates/reuses a customer but never creates an opportunity. */
export async function resolveEnrollmentIntentCustomer(c:Client,record:Omit<IdentitySubmission,'kind'>&{provisionalId?:string},visitor?:EnrollmentVisitorContext){
 if(record.provisionalId){const promoted=await promoteProvisionalCustomer(c,record.provisionalId,record);if(promoted)return promoted;}
 const input:IdentitySubmission={...record,kind:'intent'};
 return await consultationIdentity(c,input,visitor)??await identityForSubmission(c,input);
}

/** Keep the learner-facing ownership unchanged. This association follows CRM identity consolidation only on staff reads. */
/** A staff-confirmed booking may reuse one exact, accessible CRM contact. This
 * does not verify email, match a delegated learner by name, or resolve conflicts. */
async function staffEnrollmentIdentity(c:Client,record:Submission,actor:Employee){
 if(record.kind!=='order'||!record.name?.trim())return null;
 const phone=normalizeContactPhone(record.phone);if(!phone)return null;
 const rows=(await c.query(`SELECT id,profile FROM portal_leads WHERE LOWER(TRIM(profile->>'$.email'))=:p1
  AND REGEXP_REPLACE(profile->>'$.whatsapp','[^0-9]','') IN (SELECT phone FROM JSON_TABLE(:p2,'$[*]' COLUMNS(phone VARCHAR(40) PATH '$')) AS contact_phones)`,[record.email,JSON.stringify(contactPhoneLookupDigits(record.phone))])).rows;
 const roots=new Map<string,any>();
 for(const row of rows){const root=await canonicalIdentity(c,row.id);if(root)roots.set(root.id,root);}
 if(roots.size!==1)return null;
 const root=[...roots.values()][0],p=root.profile;
 if(p.identityLifecycle==='pending'||enrollmentLearnerNameKey(p.fullName)!==enrollmentLearnerNameKey(record.name)||normalizeContactPhone(p.whatsapp)!==phone||String(p.email??'').trim().toLowerCase()!==record.email)return null;
 if(!permittedRecord(actor,p,'crm.operations.manage')||!allowed(actor,p))invalid('enrollment_support_forbidden',403);
 const collisions=(await c.query(`SELECT id,profile FROM portal_leads WHERE LOWER(TRIM(profile->>'$.email'))=:p1 OR REGEXP_REPLACE(profile->>'$.whatsapp','[^0-9]','') IN (SELECT phone FROM JSON_TABLE(:p2,'$[*]' COLUMNS(phone VARCHAR(40) PATH '$')) AS contact_phones)`,[record.email,JSON.stringify(contactPhoneLookupDigits(record.phone))])).rows;
 for(const row of collisions){const owner=await canonicalIdentity(c,row.id);if(owner?.id!==root.id)return null;}
 if((await c.query("SELECT lead_id FROM identity_candidates WHERE (lead_id=:p1 OR candidate_id=:p1) AND decision IN ('pending','different','shared')",[root.id])).rows.length)return null;
 return root;
}
export async function recordEnrollmentCustomer(c: Client, record: Submission, visitor?:EnrollmentVisitorContext,staffActor?:Employee) {
  await lockIdentityRegistry(c);
  const existing = (await c.query(`SELECT r.lead_id,r.opportunity_id,o.level FROM enrollment_customer_records r
    LEFT JOIN enrollment_opportunities o ON o.id=r.opportunity_id WHERE r.kind=:p1 AND r.record_id=:p2`,
  [record.kind,record.id])).rows[0];
  if (existing && record.level === (existing.level ?? undefined)) {
    if(record.kind==='demand'||record.kind==='waitlist')await snapshotMetaEnrollmentInterest(c,record.kind,record.id,record.metaCourse);
    return;
  }
  const lead = existing ? await canonicalIdentity(c,existing.lead_id) :
    (staffActor?await staffEnrollmentIdentity(c,record,staffActor):null) ?? await consultationIdentity(c,record,visitor) ?? await identityForSubmission(c,record);
  if (!lead) invalid('enrollment_customer_unavailable',409);
  const leadId = existing?.lead_id ?? lead.id;
  let opportunityId: string | null = null;
  if (record.level && lead.profile.identityLifecycle!=='pending') {
    if(record.kind==='order')opportunityId=await createEnrollmentOpportunity(c,leadId,record.level,record.name);
    else {
      const active=await activeOpportunityCandidates(c,lead,record.level,record.name);
      if(active.length===1)opportunityId=active[0].id;
      if(!active.length)opportunityId=await createEnrollmentOpportunity(c,leadId,record.level,record.name);
    }
  }
  await c.query(`INSERT INTO enrollment_customer_records(kind,record_id,lead_id,opportunity_id,created_at)
    VALUES(:p1,:p2,:p3,:p4,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE opportunity_id=:p4`,
  [record.kind,record.id,leadId,opportunityId]);
  if(record.kind==='demand'||record.kind==='waitlist')await snapshotMetaEnrollmentInterest(c,record.kind,record.id,record.metaCourse);
}

const courseRecords = () => `SELECT r.kind,r.record_id,r.opportunity_id,r.lead_id AS record_lead_id,
    COALESCE(NULLIF(record_source.profile->>'$.identityMergedInto','null'),r.lead_id) AS customer_id,o.data AS order_data,DATE_FORMAT(r.created_at,'%Y-%m-%dT%H:%i:%sZ') AS record_created_at_iso,
    CASE WHEN o.state='awaiting_payment' AND o.received=0 AND o.payment_due_at<${classPaymentClock('b.')}
      AND (o.upload_expires_at IS NULL OR o.upload_expires_at<UTC_TIMESTAMP(6)) THEN 'expired'
      ELSE COALESCE(o.state,w.state,d.state) END AS state,
    o.price,o.received,COALESCE(o.data->>'$.name',w.learner_name,d.criteria->>'$.appointment.learnerName') AS learner_name,COALESCE(o.email,w.email,d.email) AS enrollment_email,
    CASE WHEN o.state IN ('proof_review','partial','expired') AND NOT EXISTS (
      SELECT 1 FROM enrollment_receipts v WHERE v.order_id=o.id
        AND v.created_at>=STR_TO_DATE(o.data->>'$.firstProofAvailableAt','%Y-%m-%dT%H:%i:%s.%fZ')
    ) THEN o.data->>'$.firstReviewDueAt' END AS first_review_due_at,
    DATE_FORMAT(o.payment_due_at,'%Y-%m-%dT%H:%i:%sZ') AS payment_due_at,
    d.criteria,b.id AS class_id,b.state AS class_state,b.data AS class_data,g.opened_at,a.attribution,m.first_source,m.last_source,e.latest_notice
  FROM enrollment_customer_records r
  LEFT JOIN portal_leads record_source ON record_source.id=r.lead_id
  LEFT JOIN enrollment_orders o ON r.kind='order' AND o.id=r.record_id
  LEFT JOIN enrollment_waitlist w ON r.kind='waitlist' AND w.id=r.record_id
  LEFT JOIN enrollment_demands d ON r.kind='demand' AND d.id=r.record_id
  LEFT JOIN enrollment_classes b ON b.id=COALESCE(o.class_id,w.class_id)
  LEFT JOIN enrollment_class_openings g ON g.class_id=b.id
  LEFT JOIN enrollment_record_attribution a ON a.kind=r.kind AND a.record_id=r.record_id
  LEFT JOIN meta_conversion_touches m ON m.environment='${['dev','test','prod'].includes(process.env.PORTAL_ENV??'')?metaEnvironment():''}' AND m.business_kind=r.kind AND m.business_id=r.record_id
  LEFT JOIN LATERAL (SELECT payload->>'$.subject' AS latest_notice FROM enrollment_notification_receipts
    WHERE channel='email' AND subject_id=r.record_id AND kind NOT IN ('otp_apply','otp_mine')
    ORDER BY recorded_at DESC,event_key DESC LIMIT 1) e ON TRUE`;

function displayRecord(row: any) {
  return {
    id:row.record_id,kind:row.kind,opportunityId:row.opportunity_id,state:enrollmentOrderStatus(row.state,row.class_state),createdAt:row.record_created_at_iso??null,
    ...(row.state==='expired'&&row.order_data?.seatRecoveryConflict?{seatRecoveryConflict:row.order_data.seatRecoveryConflict}:{}),
    ...(row.kind==='order'?{pendingProof:row.pending_proof===true,paymentPaused:row.payment_paused===true,classCancelled:row.class_state==='cancelled'}:{}),
    learnerName:row.learner_name,paymentDueAt:row.payment_due_at,firstReviewDueAt:row.first_review_due_at,
    class:row.class_data ? {id:row.class_id,level:row.class_data.level,format:row.class_data.format,teacherType:row.class_data.teacherType,timeZone:row.class_data.timeZone,firstLesson:row.class_data.firstLesson,schedule:row.class_data.schedule,opened:!!row.opened_at} : null,
    price:row.price===null?null:Number(row.price),received:row.received===null?null:Number(row.received),
    criteria:row.criteria?{level:row.criteria.level,period:row.criteria.period,format:row.criteria.format,notes:row.criteria.notes}:null,
    ...(row.criteria?.appointment&&{appointment:{teacherType:row.criteria.appointment.teacherType,confirmation:row.criteria.appointment.confirmation??null}}),
    attribution:enrollmentSourceAttribution(row.attribution,row.first_source,row.last_source),
    latestNotice:row.latest_notice,
  };
}

function recordOpportunityLevel(row:any):string|undefined {
  const level=row.class_data?.level??row.criteria?.level;
  if(enrollmentOpportunityLevels.includes(level))return level;
}

async function attachUnassignedEnrollmentRecord(c:Client,customerId:string,actor:string,row:{kind:RecordKind;record_id:string},opportunityId:string,via?:'identity_review'|'purchase_intent'){
  const changed=await c.query(`UPDATE enrollment_customer_records SET opportunity_id=:p1 WHERE kind=:p2 AND record_id=:p3
    AND opportunity_id IS NULL`,[opportunityId,row.kind,row.record_id]);
  if(changed.rowCount!==1)invalid('enrollment_opportunity_already_linked',409);
  await c.query('UPDATE enrollment_opportunities SET revision=revision+1 WHERE id=:p1',[opportunityId]);
  await fact(c,customerId,'enrollment.opportunity.linked',actor,{opportunityId,recordId:row.record_id,kind:row.kind,...(via?{via}:{})});
}

/** Call from a transaction holding the identity registry lock. */
async function reconcileEnrollmentRecords(c:Client,customerId:string,actor:string,intentLevel?:string){
  const customer=await canonicalIdentity(c,customerId);
  if(!customer||customer.profile.identityLifecycle==='pending')return;
  const rows=(await c.query(courseRecords()+` JOIN portal_leads l ON l.id=r.lead_id
    WHERE (l.id=:p1 OR l.profile->>'$.identityMergedInto'=:p1) AND r.opportunity_id IS NULL
    ORDER BY r.created_at,r.record_id`,[customer.id])).rows;
  const byLevel=new Map<string,typeof rows>();
  for(const row of rows){
    const level=recordOpportunityLevel(row);
    if(!level||!row.state||intentLevel&&(level!==intentLevel||row.kind!=='order'))continue;
    if(row.kind==='order'&&!intentLevel){
      const id=await createEnrollmentOpportunity(c,customer.id,level,row.learner_name??undefined);
      await attachUnassignedEnrollmentRecord(c,customer.id,actor,row,id,'identity_review');
      continue;
    }
    const group=byLevel.get(level)??[];
    group.push(row);
    byLevel.set(level,group);
  }
  for(const [level,unlinked] of byLevel){
    const candidates=await activeOpportunityCandidates(c,customer,level);
    if(candidates.length!==1)continue;
    const [{id}]=candidates;
    const prior=await recordsForOpportunity(c,id);
    // Several standalone orders can represent separate purchases at one level.
    if([...prior,...unlinked].filter(row=>row.kind==='order').length>1)continue;
    for(const row of unlinked)await attachUnassignedEnrollmentRecord(c,customer.id,actor,row,id,intentLevel?'purchase_intent':'identity_review');
  }
}

export async function reconcileEnrollmentAfterIdentityReview(c:Client,customerId:string,actor:string){
  const customer=await canonicalIdentity(c,customerId);
  if(customer&&customer.profile.identityLifecycle!=='pending'){
    const intents=(await c.query(`SELECT i.* FROM enrollment_application_intents i JOIN portal_leads p ON p.id=i.lead_id
      WHERE (p.id=:p1 OR p.profile->>'$.identityMergedInto'=:p1) AND i.data->>'$.guestSubmission'='true' AND i.opportunity_id IS NULL AND i.state<>'superseded' FOR UPDATE`,[customer.id])).rows;
    for(const row of intents){
      const opportunityId=await ensureEnrollmentIntentOpportunity(c,customer,row.data.course?.level??'',row.data.input.name,{classId:row.class_id,orderId:row.order_id});
      if(!opportunityId)continue;
      await c.query('UPDATE enrollment_application_intents SET opportunity_id=:p3,identity_ready_at=COALESCE(identity_ready_at,UTC_TIMESTAMP(6)) WHERE environment=:p1 AND id=:p2',[row.environment,row.id,opportunityId]);
      if(row.order_id)await c.query("UPDATE enrollment_customer_records SET opportunity_id=:p2 WHERE kind='order' AND record_id=:p1 AND opportunity_id IS NULL",[row.order_id,opportunityId]);
    }
  }
  if(customer&&customer.profile.identityLifecycle!=='pending'){
    const interests=(await c.query(`SELECT s.id,s.payload FROM site_submissions s JOIN portal_leads p ON p.id=s.lead_id
      WHERE s.kind IN ('guest_waitlist','guest_preferences','guest_private') AND (p.id=:p1 OR p.profile->>'$.identityMergedInto'=:p1)
      AND s.payload->>'$.guestInterest'='true' AND s.payload->>'$.result.state'<>'existing' FOR UPDATE`,[customer.id])).rows;
    for(const row of interests){
      const p=row.payload;if(p.opportunityId)continue;
      const opportunityId=await ensureEnrollmentIntentOpportunity(c,customer,p.course?.level??'',p.input.name);
      if(!opportunityId)continue;
      if(p.recordId&&['waitlist','demand'].includes(p.recordKind))await c.query('UPDATE enrollment_customer_records SET opportunity_id=:p3 WHERE kind=:p1 AND record_id=:p2 AND opportunity_id IS NULL',[p.recordKind,p.recordId,opportunityId]);
      if(p.opportunityId!==opportunityId)await c.query('UPDATE site_submissions SET payload=:p2 WHERE id=:p1',[row.id,{...p,opportunityId}]);
    }
  }
  await reconcileEnrollmentRecords(c,customerId,actor);
}

function projectOpportunity(row: any, records: ReturnType<typeof displayRecord>[], profile: any) {
  const states = records.map(record => record.state);
  const state = states.some(state=>['paid','recovered'].includes(state)) ? 'enrolled'
    : states.includes('paid_cancelled') ? 'aftercare'
    : states.some(state=>['awaiting_payment','partial','proof_review'].includes(state)) ? 'applying'
    : states.includes('waiting') ? 'waiting'
    : states.some(state=>['active','expired'].includes(state))||(!records.length&&row.sales_stage&&row.sales_stage!=='progress:closed') ? 'interest' : 'closed';
  const salesStage=state==='enrolled'?'progress:enrolled':state==='aftercare'?'progress:paused':row.sales_stage ??
    (state==='applying'?'progress:registration':state==='closed'?'progress:closed':'progress:unreached');
  return {id:row.id,level:row.level,learnerName:row.learner_name??undefined,customerId:profile.id,customerName:profile.fullName,
    businessNumber:profile.businessNumber,owner:profile.owner ?? null,identityPending:profile.identityLifecycle==='pending',
    createdAt:row.created_at,state,salesStage,revision:Number(row.revision),records};
}

const recordsForOpportunity=async(c:Client,id:string,includePayments=false)=>{
 const rows=(await c.query(courseRecords()+' WHERE r.opportunity_id=:p1 ORDER BY r.created_at,r.record_id',[id])).rows;
 return (includePayments?await withRecordPaymentProgress(c,rows):rows).map(displayRecord);
};
const isOpenOpportunity=(row:ReturnType<typeof projectOpportunity>)=>
  !['enrolled','closed'].includes(row.state)&&row.salesStage!=='progress:closed';
const canProgress=(actor:Employee,profile:any)=>!customerAwaitingEmailQualification(profile)&&profile.identityLifecycle!=='pending'&&permittedRecord(actor,profile,'crm.followup');

function canAssistOpportunity(row:ReturnType<typeof projectOpportunity>){
  return isOpenOpportunity(row)&&!row.records.some(record=>record.kind==='order'&&!['ended','expired'].includes(record.state));
}

export async function salesOpportunityContext(c:Client,id:string,actor:Employee) {
  const row=(await c.query('SELECT * FROM enrollment_opportunities WHERE id=:p1 FOR UPDATE',[id])).rows[0];
  const customer=row&&await canonicalIdentity(c,row.lead_id);
  if(!customer||!allowed(actor,customer.profile)||!canProgress(actor,customer.profile))
    invalid('enrollment_opportunity_not_found',404);
  if(customer.profile.identityLifecycle==='pending'||(await pendingIdentity(c,customer.id)).length)
    invalid('enrollment_assistance_identity',409);
  const records=await recordsForOpportunity(c,id);
  return {customer,level:String(row.level),records,eligible:canAssistOpportunity(projectOpportunity(row,records,customer.profile))};
}

export async function assistedEnrollmentOpportunity(c:Client,id:string,actor:Employee) {
  const context=await salesOpportunityContext(c,id,actor);
  if(!context.eligible)invalid('enrollment_assistance_existing_order',409);
  return context;
}

export async function validateAssistedContacts(c:Client,customer:{id:string;profile:any},name:string,email:string,phone:string) {
  const profile=customer.profile, digits=normalizeContactPhone(phone);
  if(enrollmentLearnerNameKey(name)!==enrollmentLearnerNameKey(profile.fullName??'')
    ||profile.email&&String(profile.email).trim().toLowerCase()!==email
    ||profile.whatsapp&&(!digits||normalizeContactPhone(profile.whatsapp)!==digits)) invalid('enrollment_assistance_identity',409);
  const matches=(await c.query(`SELECT id,profile FROM portal_leads WHERE LOWER(profile->>'$.email')=:p1
    OR REGEXP_REPLACE(profile->>'$.whatsapp','[^0-9]','')
      IN (SELECT phone FROM JSON_TABLE(:p2,'$[*]' COLUMNS(phone VARCHAR(40) PATH '$')) AS contact_phones)`,
    [email,JSON.stringify(contactPhoneLookupDigits(phone))])).rows;
  if(matches.some(match=>match.id!==customer.id&&match.profile.identityMergedInto!==customer.id))
    invalid('enrollment_assistance_identity',409);
}

const changeEmailStatements = {
  order: {
    lock: 'SELECT email FROM enrollment_orders WHERE id=:p1 FOR UPDATE',
    save: 'UPDATE enrollment_orders SET email=:p2,activity_at=UTC_TIMESTAMP(6) WHERE id=:p1',
  },
  waitlist: {
    lock: 'SELECT email FROM enrollment_waitlist WHERE id=:p1 FOR UPDATE',
    save: 'UPDATE enrollment_waitlist SET email=:p2,activity_at=UTC_TIMESTAMP(6) WHERE id=:p1',
  },
  demand: {
    lock: 'SELECT email FROM enrollment_demands WHERE id=:p1 FOR UPDATE',
    save: 'UPDATE enrollment_demands SET email=:p2,revision=revision+1,updated_at=UTC_TIMESTAMP(6) WHERE id=:p1',
  },
};
const emailChangeKind = 'enrollment.record.email.change';
const canChangeEnrollmentEmail = async (c:Client, actor:Employee, customer:{id:string;profile:any}) =>
  !emailVerificationPending(customer.profile) && actor.permissions.includes('crm.write') && canReviewIdentityRole(actor,await identityControls(c)) &&
  permittedRecord(actor,customer.profile,'crm.write') && canProgress(actor,customer.profile) &&
  !(await pendingIdentity(c,customer.id)).length;
type OpportunityProfile={id:string;enrollmentOpportunitySummary?:{count:number;hasEnrollment?:true;only?:{id:string;level:string;stage:string};progress?:EnrollmentBusinessProgress};currentStage?:string};

function opportunityAgreement(profile:any,id:string) {
  const sources=new Set((profile.followUpLogs??[]).filter((log:any)=>log.result?.opportunity?.id===id)
    .flatMap((log:any)=>[log.id,log.requestId]).filter(Boolean));
  const commitments=(profile.commitments??[]).filter((agreement:any)=>sources.has(agreement.sourceId));
  const selected=priorityAgreements({commitments},'Asia/Jakarta')[0];
  if(!selected)return null;
  const {id:agreementId,action,at,date}=selected.agreement;
  return {kind:'agreement' as const,id:agreementId,action,...(selected.status==='invalid'?{}:{at,date})};
}

async function opportunityTasks(c:Client,profiles:any[]) {
  if(!profiles.length)return [];
  const ids=[...new Set(profiles.map(profile=>profile.id))];
  return (await c.query(`SELECT t.id,t.kind,t.status,t.owner_id,t.details,
    DATE_FORMAT(t.due_at,'%Y-%m-%dT%H:%i:%sZ') AS dueAt,customer.id AS customerId
    FROM followup_tasks t JOIN portal_leads original ON original.id=t.lead_id
    JOIN portal_leads customer ON customer.id=COALESCE(NULLIF(original.profile->>'$.identityMergedInto','null'),original.id)
    WHERE t.status IN ('open','overdue') AND JSON_CONTAINS(:p1,JSON_QUOTE(customer.id))
      AND (t.details->>'$.opportunityId' IS NOT NULL OR t.details->>'$.enrollmentOrderId' IS NOT NULL)`,[JSON.stringify(ids)])).rows;
}

function attachOpportunityActions(actor:Employee,profile:any,row:ReturnType<typeof projectOpportunity>,tasks:any[]) {
  const eligible=isOpenOpportunity(row)&&canProgress(actor,profile);
  const orderIds=new Set(row.records.filter(record=>record.kind==='order').map(record=>record.id));
  const attached=eligible?pendingFollowUps(tasks.filter(task=>task.customerId===row.customerId&&
    (!task.owner_id||task.owner_id===actor.id||actor.grants?.['crm.followup']?.includes('all'))&&
    (task.details.opportunityId?task.details.opportunityId===row.id:orderIds.has(task.details.enrollmentOrderId)))):[];
  const task=attached[0];
  const followup=task?{kind:'task' as const,id:task.id,type:task.kind,action:(task as any).details.action,at:task.dueAt}:
    eligible?opportunityAgreement(profile,row.id):null;
  return {...row,followup,canProgress:eligible,canInitiateFollowup:eligible&&!contactPaused(profile)};
}

async function withRecordPaymentProgress(c:Client,rows:any[]) {
 const ids=[...new Set<string>(rows.filter(row=>row.kind==='order'&&!['paid','recovered','paid_cancelled','refunding','refunded'].includes(row.state)).map(row=>row.record_id))];
 const payments=new Map();
 for(let start=0;start<ids.length;start+=100)for(const [id,value]of await readEnrollmentLearnerPaymentRows(c,ids.slice(start,start+100)))payments.set(id,value);
 return rows.map(row=>{
  if(row.kind!=='order')return row;
  const evidence=enrollmentFinanceEvidence(withEnrollmentReceiptProofLinks(payments.get(row.record_id),row.order_data?.learnerReceiptProofLinks));
  return {...row,pending_proof:row.state==='proof_review'||evidence.transfers.some(transfer=>transfer.verifiedAmount===undefined),
   payment_paused:enrollmentPaymentPaused({state:row.state,price:row.price,received:row.received,recruitment_paused_at:row.class_data?.recruitmentPausedAt},row.class_state)};
 });
}

async function opportunityRecordsById(c:Client,rows:{id:string}[],includePayments=false) {
  const records=new Map<string,ReturnType<typeof displayRecord>[]>();
  for(let start=0;start<rows.length;start+=100){
    const ids=rows.slice(start,start+100).map(row=>row.id);
    const predicates=ids.map((_,index)=>':p'+(index+1)).join(',');
    const data=(await c.query(courseRecords()+` WHERE r.opportunity_id IN (${predicates}) ORDER BY r.created_at,r.record_id`,ids)).rows;
    for(const row of includePayments?await withRecordPaymentProgress(c,data):data){
      const group=records.get(row.opportunity_id)??[];
      group.push(displayRecord(row));
      records.set(row.opportunity_id,group);
    }
  }
  return records;
}

/** Read-only reception projection. Caller must first authorise the canonical customer. */
export async function readReceptionCustomerProgress(c:Client,profile:{id:string;currentStage?:string;[key:string]:any}) {
  const rows=(await c.query(`SELECT o.*,customer.id AS customer_id
    FROM enrollment_opportunities o JOIN portal_leads original ON original.id=o.lead_id
    JOIN portal_leads customer ON customer.id=COALESCE(NULLIF(original.profile->>'$.identityMergedInto','null'),original.id)
    WHERE JSON_CONTAINS(:p1,JSON_QUOTE(customer.id))`,[JSON.stringify([profile.id])])).rows;
  const raw=(await c.query(courseRecords()+` WHERE COALESCE(NULLIF(record_source.profile->>'$.identityMergedInto','null'),r.lead_id) IN (:p1) ORDER BY r.created_at,r.record_id`,[profile.id])).rows;
  const records=(await withRecordPaymentProgress(c,raw)).map(displayRecord);
  const opportunities=rows.map(row=>{
    const projected=projectOpportunity(row,records.filter(record=>record.opportunityId===row.id),profile);
    return {id:projected.id,level:projected.level,learnerName:projected.learnerName,state:projected.state,salesStage:projected.salesStage,open:isOpenOpportunity(projected)};
  });
  return {records,opportunities,summary:customerEnrollmentProgress(records,opportunities.map(row=>({id:row.id,level:row.level,stage:row.salesStage,open:row.open})),profile.currentStage)};
}

/** Only called with profiles from the employee's authorized customer list. */
export async function attachEnrollmentOpportunitySummaries(c:Client,profiles:OpportunityProfile[]) {
  if(!profiles.length)return;
  const rows=(await c.query(`SELECT o.*,customer.id AS customer_id
    FROM enrollment_opportunities o JOIN portal_leads original ON original.id=o.lead_id
    JOIN portal_leads customer ON customer.id=COALESCE(NULLIF(original.profile->>'$.identityMergedInto','null'),original.id)
    WHERE JSON_CONTAINS(:p1,JSON_QUOTE(customer.id))`,[JSON.stringify(profiles.map(profile=>profile.id))])).rows;
  const records=await opportunityRecordsById(c,rows);
  const summaries=new Map(profiles.map(profile=>{
    const summary:NonNullable<OpportunityProfile['enrollmentOpportunitySummary']>={count:0};
    profile.enrollmentOpportunitySummary=summary;
    return [profile.id,summary];
  }));
  for(const row of rows){
    const summary=summaries.get(row.customer_id);
    if(!summary)continue;
    const opportunity=projectOpportunity(row,records.get(row.id)??[],{id:row.customer_id});
    if(opportunity.state==='enrolled')summary.hasEnrollment=true;
    if(!isOpenOpportunity(opportunity))continue;
    summary.count++;
    if(summary.count===1) summary.only={id:opportunity.id,level:opportunity.level,stage:opportunity.salesStage};
    else delete summary.only;
  }
  // Include orders awaiting identity/opportunity linkage, scoped to this authorized customer batch.
  const customerRecords=new Map<string,ReturnType<typeof displayRecord>[]>();
  const ids=profiles.map(profile=>profile.id);
  for(let start=0;start<ids.length;start+=100){
    const batch=ids.slice(start,start+100),placeholders=batch.map((_,i)=>':p'+(i+1)).join(',');
    const raw=(await c.query(courseRecords()+` WHERE COALESCE(NULLIF(record_source.profile->>'$.identityMergedInto','null'),r.lead_id) IN (${placeholders}) ORDER BY r.created_at,r.record_id`,batch)).rows;
    for(const row of await withRecordPaymentProgress(c,raw)){
      const group=customerRecords.get(row.customer_id)??[];group.push(displayRecord(row));customerRecords.set(row.customer_id,group);
    }
  }
  for(const profile of profiles){
    const own=rows.filter(row=>row.customer_id===profile.id);
    profile.enrollmentOpportunitySummary!.progress=customerEnrollmentProgress(customerRecords.get(profile.id)??[],own.map(row=>({id:row.id,level:row.level,stage:row.sales_stage,
      open:isOpenOpportunity(projectOpportunity(row,records.get(row.id)??[],{id:profile.id}))})),profile.currentStage);
  }
}

export async function linkEnrollmentOpportunity(c:Client,leadId:string,link:any) {
  if(!link || typeof link.id!=='string' || !link.id || link.id.length>36 ||
    !Number.isSafeInteger(link.revision) || link.revision<0 ||
    (link.stage!==undefined && (!isSalesProgressStage(link.stage)||link.stage==='progress:enrolled'))) {
    invalid('enrollment_invalid_opportunity_progress');
  }
  const row=(await c.query('SELECT * FROM enrollment_opportunities WHERE id=:p1 FOR UPDATE',[link.id])).rows[0];
  const customer=row && await canonicalIdentity(c,row.lead_id);
  if(!customer || customer.id!==leadId) invalid('enrollment_opportunity_not_found',404);
  const current=projectOpportunity(row,await recordsForOpportunity(c,row.id),customer.profile);
  if(link.revision!==current.revision || !isOpenOpportunity(current) || (current.state==='aftercare'&&link.stage!==undefined)) {
    invalid('enrollment_opportunity_progress_conflict',409);
  }
  const sourceRefs:OpportunitySourceRef[]=[];
  if(link.sourceRefs!==undefined){
    if(!Array.isArray(link.sourceRefs)||link.sourceRefs.length>5) invalid('enrollment_invalid_opportunity_progress');
    for(const ref of link.sourceRefs){
      if(!ref||!['fact','customer_message','sales_record'].includes(ref.type)||typeof ref.id!=='string'||!ref.id||ref.id.length>191||
        Object.keys(ref).length!==2||
        sourceRefs.some(saved=>saved.type===ref.type&&saved.id===ref.id)) invalid('enrollment_invalid_opportunity_progress');
      sourceRefs.push({type:ref.type,id:ref.id});
    }
    if(sourceRefs.length){
      const {sources}=await salesProgressContext(c,customer.id,customer.profile);
      if(sourceRefs.some(ref=>!sources.some(source=>source.type===ref.type&&source.id===ref.id&&opportunitySourceKind(source))))
        invalid('enrollment_opportunity_source_not_found',404);
    }
  }
  await c.query('UPDATE enrollment_opportunities SET sales_stage=COALESCE(:p1,sales_stage),revision=revision+1 WHERE id=:p2',[link.stage??null,row.id]);
  return {id:row.id,revision:current.revision+1,stage:link.stage??current.salesStage,...(sourceRefs.length?{sourceRefs}:{})};
}

export function mountEnrollmentCrm(app:Express,{ wrap, staff, transact, saveProgress, servicing }:{
  wrap:(fn:(q:Request,r:Response)=>Promise<unknown>)=>(q:Request,r:Response)=>void;
  staff:(q:Request,permission:string)=>Promise<Employee>;
  transact:(fn:(c:Client)=>Promise<any>)=>Promise<any>;
  servicing:boolean;
  saveProgress:typeof import('./simpleSalesWorkflow.ts').saveSimpleSalesWorkflow;
}) {
  const read = (fn:(c:Client,q:Request,actor:Employee)=>Promise<unknown>) => wrap(async(q,r)=>{
    const actor=await staff(q,'crm.read');
    const data=await transact(c=>fn(c,q,actor));
    r.set('Cache-Control','no-store').json(data);
  });
  const readProfile=(actor:Employee,profile:any)=>profile && allowed(actor,profile);

  mountSalesIntake(app,{wrap,staff,transact,saveProgress,createOpportunity:createEnrollmentOpportunity,
    candidates:activeOpportunityCandidates,servicing});

  app.get('/api/crm/opportunities',read(async(c,q,actor)=>{
    const customerId=q.query.customerId;
    if(customerId!==undefined&&(typeof customerId!=='string'||!customerId||customerId.length>191)) invalid('enrollment_customer_not_found',404);
    const customer=typeof customerId==='string'?await canonicalIdentity(c,customerId):undefined;
    if(customerId!==undefined&&(!customer||!readProfile(actor,customer.profile))) invalid('enrollment_customer_not_found',404);
    const rows=(await c.query(`SELECT o.*, customer.profile,
      (SELECT DATE_FORMAT(a.expires_at,'%Y-%m-%dT%H:%i:%sZ') FROM enrollment_assisted_applications a
        WHERE a.opportunity_id=o.id AND a.order_id IS NULL AND a.expires_at>UTC_TIMESTAMP(6)
        ORDER BY a.created_at DESC,a.id LIMIT 1) AS assistanceDueAt
      FROM enrollment_opportunities o JOIN portal_leads original ON original.id=o.lead_id
      JOIN portal_leads customer ON customer.id=COALESCE(NULLIF(original.profile->>'$.identityMergedInto','null'),original.id)
      WHERE (:p1 IS NULL OR customer.id=:p1)
      ORDER BY o.created_at DESC,o.id`,[customer?.id??null])).rows.filter(row=>readProfile(actor,row.profile));
    const recordsById=await opportunityRecordsById(c,rows,true);
    const tasks=await opportunityTasks(c,rows.filter(row=>canProgress(actor,row.profile)).map(row=>row.profile));
    const opportunities=rows.map(row=>{
      const current=projectOpportunity(row,recordsById.get(row.id)??[],row.profile);
      const actions=attachOpportunityActions(actor,row.profile,current,tasks);
      return {...actions,assistanceDueAt:row.assistanceDueAt,
        canAssist:servicing&&actions.canProgress&&canAssistOpportunity(current)&&!row.assistanceDueAt};
    });
    return {opportunities,customer:customer?{id:customer.id,name:customer.profile.fullName}:undefined};
  }));
  app.get('/api/crm/opportunities/:id',read(async(c,q,actor)=>{
    const row=(await c.query('SELECT * FROM enrollment_opportunities WHERE id=:p1',[q.params.id])).rows[0];
    const customer=row && await canonicalIdentity(c,row.lead_id);
    if (!customer || !readProfile(actor,customer.profile)) invalid('enrollment_opportunity_not_found',404);
    const legacyProgress=(await c.query(`SELECT id,actor,sales_stage AS stage,note,DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%sZ') AS createdAt
      FROM enrollment_opportunity_progress WHERE opportunity_id=:p1 ORDER BY created_at DESC,id DESC`,[row.id])).rows;
    const linkedProgress=(await c.query(`SELECT f.id AS factId,f.actor,f.data->>'$.result.logId' AS id,
      f.data->>'$.result.opportunity.stage' AS stage,f.data->>'$.summary' AS note,
      f.data->'$.result.opportunity.sourceRefs' AS sourceRefs,
      DATE_FORMAT(f.created_at,'%Y-%m-%dT%H:%i:%sZ') AS createdAt
      FROM crm_facts f JOIN portal_leads l ON l.id=f.lead_id
      WHERE (l.id=:p1 OR l.profile->>'$.identityMergedInto'=:p1) AND f.kind='followup.recorded'
        AND f.data->>'$.result.opportunity.id'=:p2`,[customer.id,row.id])).rows;
    const emails=(await c.query(`SELECT n.event_key AS id,n.subject_id AS orderId,n.kind,n.state,
      n.payload->>'$.subject' AS subject,n.payload->>'$.language' AS language,
      DATE_FORMAT(n.recorded_at,'%Y-%m-%dT%H:%i:%sZ') AS recordedAt
      FROM enrollment_customer_records r JOIN enrollment_notification_receipts n ON n.subject_id=r.record_id
      WHERE r.kind='order' AND r.opportunity_id=:p1 AND n.channel='email'
        AND n.kind NOT IN ('otp_apply','otp_mine')
      ORDER BY n.recorded_at DESC,n.event_key DESC`,[row.id])).rows;
    const current=projectOpportunity(row,await recordsForOpportunity(c,row.id,true),customer.profile);
    const sources=linkedProgress.some(entry=>Array.isArray(entry.sourceRefs)&&entry.sourceRefs.length)
      ?(await salesProgressContext(c,customer.id,customer.profile)).sources:[];
    const progress=[...linkedProgress,...legacyProgress].map(({sourceRefs,...entry})=>({
      ...entry,sources:Array.isArray(sourceRefs)?sourceRefs.flatMap(ref=>{
        const source=sources.find(item=>item.type===ref.type&&item.id===ref.id);
        return source&&opportunitySourceKind(source)?[source]:[];
      }):[],
    })).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));
    const chatEvidence=current.records.length?await readOpportunityChatEvidence(c,customer.profile,row.id,row.level,
      new Set(progress.flatMap(entry=>entry.sources.filter(source=>source.type==='customer_message').map(source=>source.id)))):[];
    const tasks=await opportunityTasks(c,canProgress(actor,customer.profile)?[customer.profile]:[]);
    const actions=attachOpportunityActions(actor,customer.profile,current,tasks);
    const assistance=actions.canProgress?{
      email:customer.profile.email||'',phone:customer.profile.whatsapp||'',
      allowed:servicing&&canAssistOpportunity(current),
    }:undefined;
    const assistanceHistory=(await c.query(`SELECT id,class_id AS classId,order_id AS orderId,actor,
      data->'$.attribution' AS attribution,data->>'$.lang' AS lang,CAST(data->>'$.quote.price' AS UNSIGNED) AS amountDue,
      CAST(data->>'$.classPriceAtIssue' AS UNSIGNED) AS classPriceAtIssue,expires_at>UTC_TIMESTAMP(6) AS active,
      DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%sZ') AS createdAt,DATE_FORMAT(expires_at,'%Y-%m-%dT%H:%i:%sZ') AS expiresAt,
      DATE_FORMAT(confirmed_at,'%Y-%m-%dT%H:%i:%sZ') AS confirmedAt FROM enrollment_assisted_applications
      WHERE opportunity_id=:p1 ORDER BY created_at DESC,id LIMIT 1`,[row.id])).rows[0];
    const mail=assistanceHistory?await latestAssistanceMail(c,assistanceHistory.id):undefined;
    return {...actions,progress,emails,chatEvidence,assistance,
      assistanceDueAt:Number(assistanceHistory?.active)===1&&!assistanceHistory?.orderId?assistanceHistory.expiresAt:undefined,
      assistanceHistory:assistanceHistory&&{...assistanceHistory,amountDue:Number(assistanceHistory.amountDue),mail,
        classPriceAtIssue:assistanceHistory.classPriceAtIssue==null?undefined:Number(assistanceHistory.classPriceAtIssue),
        confirmationUrl:assistance?.allowed&&Number(assistanceHistory.active)&&!assistanceHistory.orderId?enrollmentAssistanceLink(assistanceHistory.id,mail?.language??assistanceHistory.lang):undefined}};
  }));
  app.get('/api/crm/leads/:id/enrollment-opportunities',read(async(c,q,actor)=>{
    const customer=await canonicalIdentity(c,String(q.params.id));
    if(!customer || !readProfile(actor,customer.profile)) invalid('enrollment_customer_not_found',404);
    if(q.query.level!==undefined){
      const level=q.query.level;
      if(typeof level!=='string'||!enrollmentOpportunityLevels.includes(level)) invalid('enrollment_invalid_opportunity_progress');
      if(!canProgress(actor,customer.profile)) invalid('enrollment_opportunity_progress_forbidden',403);
      if(!servicing) invalid('enrollment_opportunity_progress_unavailable',503);
      const candidates=await activeOpportunityCandidates(c,customer,level);
      return {opportunities:candidates.map(row=>({id:row.id}))};
    }
    if(!canProgress(actor,customer.profile)) return {opportunities:[]};
    const rows=(await c.query(`SELECT o.* FROM enrollment_opportunities o JOIN portal_leads l ON l.id=o.lead_id
      WHERE l.id=:p1 OR l.profile->>'$.identityMergedInto'=:p1 ORDER BY o.created_at DESC,o.id`,[customer.id])).rows;
    const options=[];
    for(const row of rows){
      const current=projectOpportunity(row,await recordsForOpportunity(c,row.id),customer.profile);
      if(isOpenOpportunity(current)) options.push({
        id:current.id,level:current.level,state:current.state,salesStage:current.salesStage,revision:current.revision,
      });
    }
    return {opportunities:options};
  }));

  app.post('/api/crm/leads/:id/purchase-intent-dismissal',wrap(async(q,r)=>{
    if(!validMutationOrigin(q)) invalid('enrollment_origin_rejected',403);
    const actor=await staff(q,'crm.followup');
    const result=await transact(async c=>{
      await lockIdentityRegistry(c);
      const customer=await canonicalIdentity(c,String(q.params.id));
      if(!customer||!readProfile(actor,customer.profile)) invalid('enrollment_customer_not_found',404);
      if(!purchaseIntentReviewable(actor,customer.profile)||(await pendingIdentity(c,customer.id)).length)
        invalid('enrollment_opportunity_progress_forbidden',403);
      return operation(c,actor.id,q.body??{},{leadId:customer.id,kind:'purchase_intent.dismiss'},async()=>{
        const suggestion=await lockPurchaseIntentSuggestion(c,customer.profile,q.body.suggestionId);
        await recordPurchaseIntentReview(c,actor.id,suggestion,'dismissed');
        return {suggestionId:suggestion.id};
      });
    });
    r.set('Cache-Control','no-store').json(result);
  }));

  // CRM can read existing opportunities independently of Enrollment servicing.
  if (!servicing) return;

  app.post('/api/crm/opportunities/:id/private-lessons/:recordId',wrap(async(q,r)=>{
    if(!validMutationOrigin(q))invalid('enrollment_origin_rejected',403);
    const actor=await staff(q,'crm.followup');
    const opportunityId=String(q.params.id);
    const recordId=String(q.params.recordId);
    const {firstLessonAt,teacherId,schedule}=q.body??{};
    if(typeof firstLessonAt!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(firstLessonAt)||
      !Number.isFinite(Date.parse(firstLessonAt))||new Date(firstLessonAt).toISOString()!==firstLessonAt||
      typeof teacherId!=='string'||!teacherId||typeof schedule!=='string'||schedule.length>600)invalid('enrollment_invalid_appointment');
    const result=await transact(async c=>{
      const [row]=(await c.query('SELECT state,criteria FROM enrollment_demands WHERE id=:p1 FOR UPDATE',[recordId])).rows;
      const appointment=row?.criteria?.appointment;
      if(!appointment)invalid('enrollment_interest_not_found',404);
      await lockIdentityRegistry(c);
      const opportunity=(await c.query('SELECT * FROM enrollment_opportunities WHERE id=:p1',[opportunityId])).rows[0];
      const customer=opportunity&&await canonicalIdentity(c,opportunity.lead_id);
      if(!customer||!readProfile(actor,customer.profile))invalid('enrollment_opportunity_not_found',404);
      const records=await recordsForOpportunity(c,opportunityId);
      if(!canProgress(actor,customer.profile)||!isOpenOpportunity(projectOpportunity(opportunity,records,customer.profile)))
        invalid('enrollment_opportunity_progress_forbidden',403);
      if(!records.some(record=>record.kind==='demand'&&record.id===recordId))invalid('enrollment_interest_not_found',404);
      if(row.state!=='active')invalid('enrollment_demand_conflict',409);
      if(appointment.confirmation){
        if(appointment.confirmation.firstLessonAt===firstLessonAt&&appointment.confirmation.teacherId===teacherId&&
          appointment.confirmation.schedule===schedule.trim())return {confirmation:appointment.confirmation};
        invalid('enrollment_demand_conflict',409);
      }
      const confirmation={firstLessonAt,...await assignedFaculty(c,teacherId,appointment.teacherType),schedule:schedule.trim()};
      await c.query('UPDATE enrollment_demands SET criteria=:p1,revision=revision+1,updated_at=UTC_TIMESTAMP(6) WHERE id=:p2',
        [{...row.criteria,appointment:{...appointment,confirmation}},recordId]);
      await fact(c,customer.id,'enrollment.private_lesson.confirmed',actor.id,{recordId,opportunityId,...confirmation});
      return {confirmation};
    });
    r.set('Cache-Control','no-store').json(result);
  }));

  app.post('/api/crm/opportunities/:id/progress',wrap(async(q,r)=>{
    if (!validMutationOrigin(q)) invalid('enrollment_origin_rejected',403);
    const actor=await staff(q,'crm.followup');
    const id=String(q.params.id);
    const {stage,note,revision}=q.body ?? {};
    if (typeof note!=='string'||!note.trim()||
      note.length>2000||!Number.isSafeInteger(revision)||revision<0) invalid('enrollment_invalid_opportunity_progress');
    const result=await transact(async c=>{
      await lockIdentityRegistry(c);
      const row=(await c.query('SELECT * FROM enrollment_opportunities WHERE id=:p1',[id])).rows[0];
      const customer=row && await canonicalIdentity(c,row.lead_id);
      if (!customer||!readProfile(actor,customer.profile)) invalid('enrollment_opportunity_not_found',404);
      if(!canProgress(actor,customer.profile)) invalid('enrollment_opportunity_progress_forbidden',403);
      return operation(c,actor.id,q.body,{leadId:customer.id,kind:'enrollment.opportunity.progress:'+id},async()=>{
        const saved=await saveProgress(c,customer.id,actor.id,{
          workflowVersion:3,requestId:q.body.requestId,summary:note,recordKind:'internal',expectedRevision:customer.profile.simpleRevision||0,
          opportunityLink:{id,revision,stage,sourceRefs:q.body.sourceRefs},
        },profile=>readProfile(actor,profile)&&canProgress(actor,profile));
        return {revision:saved.opportunity.revision,logId:saved.logId};
      });
    });
    r.set('Cache-Control','no-store').json(result);
  }));
  app.post('/api/crm/leads/:id/enrollment-opportunities',wrap(async(q,r)=>{
    if(!validMutationOrigin(q)) invalid('enrollment_origin_rejected',403);
    const actor=await staff(q,'crm.followup');
    const {level,note,requestId,sourceRefs,expectedOpportunityId,purchaseIntentSuggestionId}=q.body??{};
    if(!enrollmentOpportunityLevels.includes(level)||typeof note!=='string'||!note.trim()||note.length>2000)
      invalid('enrollment_invalid_opportunity_progress');
    if(expectedOpportunityId!==undefined&&expectedOpportunityId!==null&&
      (typeof expectedOpportunityId!=='string'||!/^[a-f0-9-]{36}$/i.test(expectedOpportunityId))) invalid('enrollment_invalid_opportunity_progress');
    const result=await transact(async c=>{
      await lockIdentityRegistry(c);
      const customer=await canonicalIdentity(c,String(q.params.id));
      if(!customer||!readProfile(actor,customer.profile)) invalid('enrollment_customer_not_found',404);
      if(!canProgress(actor,customer.profile)) invalid('enrollment_opportunity_progress_forbidden',403);
      return operation(c,actor.id,q.body,{leadId:customer.id,kind:'enrollment.opportunity.open'},async()=>{
        const suggestion=purchaseIntentSuggestionId===undefined?undefined:await lockPurchaseIntentSuggestion(c,customer.profile,purchaseIntentSuggestionId);
        const active=await activeOpportunityCandidates(c,customer,level);
        if(active.length>1) invalid('enrollment_opportunity_selection_required',409);
        if(expectedOpportunityId!==undefined&&expectedOpportunityId!==(active[0]?.id??null))
          invalid('enrollment_opportunity_preview_changed',409);
        const created=!active.length;
        const id=active[0]?.id??randomUUID();
        if(created) await c.query(`INSERT INTO enrollment_opportunities(id,lead_id,level,sales_stage,created_at)
          VALUES(:p1,:p2,:p3,'progress:unreached',UTC_TIMESTAMP(6))`,[id,customer.id,level]);
        const saved=await saveProgress(c,customer.id,actor.id,{
          workflowVersion:3,requestId,summary:note,recordKind:'internal',expectedRevision:customer.profile.simpleRevision||0,
          opportunityLink:{id,revision:Number(active[0]?.revision??0),sourceRefs},
        },profile=>readProfile(actor,profile)&&canProgress(actor,profile));
        await reconcileEnrollmentRecords(c,customer.id,actor.id,level);
        if(suggestion)await recordPurchaseIntentReview(c,actor.id,suggestion,'registered');
        return {opportunityId:id,created,logId:saved.logId};
      });
    });
    r.set('Cache-Control','no-store').json(result);
  }));
  app.get('/api/crm/leads/:id/enrollment-records',read(async(c,q,actor)=>{
    const customer=await canonicalIdentity(c,String(q.params.id));
    if (!customer || !readProfile(actor,customer.profile)) invalid('enrollment_customer_not_found',404);
    const canChangeEmail=await canChangeEnrollmentEmail(c,actor,customer);
    const rows=(await c.query(courseRecords()+` JOIN portal_leads l ON l.id=r.lead_id
      WHERE l.id=:p1 OR l.profile->>'$.identityMergedInto'=:p1 ORDER BY r.created_at DESC,r.record_id`,[customer.id])).rows;
    const canLink=canProgress(actor,customer.profile);
    return {records:rows.map(row=>({...displayRecord(row),enrollmentEmail:canChangeEmail?row.enrollment_email:undefined,
      canLinkOpportunity:canLink&&!row.opportunity_id&&Boolean(recordOpportunityLevel(row))})),canChangeEmail};
  }));
  const linkPath='/api/crm/leads/:id/enrollment-records/:kind/:recordId/opportunity';
  const readLinkContext=async(c:Client,q:Request,actor:Employee)=>{
    const customer=await canonicalIdentity(c,String(q.params.id));
    if(!customer||!readProfile(actor,customer.profile))invalid('enrollment_customer_not_found',404);
    if(!canProgress(actor,customer.profile))invalid('enrollment_opportunity_progress_forbidden',403);
    const kind=String(q.params.kind),recordId=String(q.params.recordId);
    if(!Object.hasOwn(changeEmailStatements,kind)||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(recordId))
      invalid('enrollment_record_not_found',404);
    const row=(await c.query(courseRecords()+` JOIN portal_leads l ON l.id=r.lead_id
      WHERE (l.id=:p1 OR l.profile->>'$.identityMergedInto'=:p1) AND r.kind=:p2 AND r.record_id=:p3`,[customer.id,kind,recordId])).rows[0];
    if(!row)invalid('enrollment_record_not_found',404);
    return {customer,row,kind,recordId};
  };
  app.get(linkPath,read(async(c,q,actor)=>{
    const {customer,row}=await readLinkContext(c,q,actor);
    const level=recordOpportunityLevel(row);
    const candidates=!row.opportunity_id&&level?await activeOpportunityCandidates(c,customer,level):[];
    const records=await opportunityRecordsById(c,candidates);
    return {opportunityId:row.opportunity_id,opportunities:candidates.map(item=>{
      const projected=projectOpportunity(item,records.get(item.id)??[],customer.profile);
      const latest=projected.records.at(-1);
      return {id:item.id,level:item.level,stage:projected.salesStage,createdAt:item.created_at,
        class:latest?.class??null,criteria:latest?.criteria??null};
    })};
  }));
  app.post(linkPath,wrap(async(q,r)=>{
    if(!validMutationOrigin(q))invalid('enrollment_origin_rejected',403);
    const actor=await staff(q,'crm.followup');
    const {opportunityId}=q.body??{};
    if(typeof opportunityId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(opportunityId))
      invalid('enrollment_opportunity_not_found',404);
    const result=await transact(async c=>{
      await lockIdentityRegistry(c);
      const {customer,row,kind,recordId}=await readLinkContext(c,q,actor);
      return operation(c,actor.id,q.body,{leadId:customer.id,kind:`enrollment.opportunity.link.${kind}:${recordId}`},async()=>{
        if(row.opportunity_id){
          if(row.opportunity_id!==opportunityId)invalid('enrollment_opportunity_already_linked',409);
          return {opportunityId,recordId,kind};
        }
        const level=recordOpportunityLevel(row);
        const candidates=level?await activeOpportunityCandidates(c,customer,level):[];
        if(!candidates.some(candidate=>candidate.id===opportunityId))invalid('enrollment_opportunity_not_found',404);
        await attachUnassignedEnrollmentRecord(c,customer.id,actor.id,{kind:kind as RecordKind,record_id:recordId},opportunityId);
        return {opportunityId,recordId,kind};
      });
    });
    r.set('Cache-Control','no-store').json(result);
  }));
  const emailPath='/api/crm/leads/:id/enrollment-records/email';
  app.get(emailPath+'/results/:requestId',read(async(c,q,actor)=>{
    const customer=await canonicalIdentity(c,String(q.params.id));
    if(!customer||!readProfile(actor,customer.profile)||!await canChangeEnrollmentEmail(c,actor,customer))
      invalid('enrollment_customer_not_found',404);
    const result=(await c.query('SELECT result FROM crm_operations WHERE actor=:p1 AND request_id=:p2',[actor.id,q.params.requestId])).rows[0]?.result;
    if(result?.operationKind!==emailChangeKind||result?.leadId!==customer.id) invalid('enrollment_result_missing',404);
    return result;
  }));
  app.post(emailPath,wrap(async(q,r)=>{
    if(!validMutationOrigin(q)) invalid('enrollment_origin_rejected',403);
    const actor=await staff(q,'crm.write');
    const {kind,recordId,previousEmail,email,reason,confirmed}=q.body??{};
    if(typeof kind!=='string'||!Object.hasOwn(changeEmailStatements,kind)||
        typeof recordId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(recordId)||
        typeof email!=='string'||typeof previousEmail!=='string'||!validContactEmail(email)||!validContactEmail(previousEmail)||typeof reason!=='string'||
        !reason.trim()||reason.length>500||confirmed!==true) invalid('enrollment_invalid_email_change');
    const next=email.trim().toLowerCase();
    const previous=previousEmail.trim().toLowerCase();
    if(next===previous) invalid('enrollment_invalid_email_change');
    const result=await transact(async c=>{
      const customer=await canonicalIdentity(c,String(q.params.id));
      if(!customer||!readProfile(actor,customer.profile)) invalid('enrollment_customer_not_found',404);
      if(!await canChangeEnrollmentEmail(c,actor,customer)) invalid('enrollment_email_change_forbidden',403);
      await lockEnrollmentEmail(c,next);
      return operation(c,actor.id,q.body,{leadId:customer.id,kind:emailChangeKind},async()=>{
        // Finish active requests and require a fresh code for the destination mailbox before access can move.
        await c.query('DELETE FROM enrollment_email_sessions WHERE email=:p1',[next]);
        await c.query('DELETE FROM enrollment_email_challenges WHERE email=:p1',[next]);
        const sql=changeEmailStatements[kind as RecordKind];
        const record=(await c.query(sql.lock,[recordId])).rows[0];
        await lockIdentityRegistry(c);
        const current=await canonicalIdentity(c,customer.id);
        const linked=(await c.query('SELECT lead_id FROM enrollment_customer_records WHERE kind=:p1 AND record_id=:p2',[kind,recordId])).rows[0];
        const owner=linked&&await canonicalIdentity(c,linked.lead_id);
        if(!current||current.id!==customer.id||owner?.id!==customer.id||!readProfile(actor,current.profile))
          invalid('enrollment_customer_not_found',404);
        if(!await canChangeEnrollmentEmail(c,actor,current)) invalid('enrollment_email_change_forbidden',403);
        if(record?.email!==previous) invalid('enrollment_email_changed',409);
        await c.query(sql.save,[recordId,next]);
        await c.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,'enrollment.record.email.change',:p2)",
          [actor.id,{customerId:customer.id,kind,recordId,previousEmail:previous,email:next,reason:reason.trim()}]);
        return {recordId,email:next};
      });
    });
    r.set('Cache-Control','no-store').json(result);
  }));
}
