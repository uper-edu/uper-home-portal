import {randomUUID} from 'node:crypto';
import {canonicalIdentity} from './identityConsolidation.ts';
import {discoverIdentity} from './identityReview.ts';
import {invalid,normalizeContactPhone,fact} from './trustWorkflow.ts';
import {enrollmentLearnerNameKey} from '../../src/utils/enrollmentOrderStatus.ts';
import {emailVerificationPending,customerAwaitingEmailQualification} from '../../src/utils/crmEmailVerification.ts';
import {assignNewLead} from './autoAssignment.ts';
import {event} from './store.ts';
import {recordMetaCustomer} from './metaConversions.ts';
import type {MetaCourseContext} from '../../src/utils/metaCourseContext.ts';
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
/** Called only inside the intent transaction, while holding the identity registry lock. */
export async function ensureProvisionalCustomer(c:Client,env:string,customerId:string,guest=false){
 const contact=(await c.query('SELECT * FROM enrollment_intent_customers WHERE environment=:p1 AND id=:p2 FOR UPDATE',[env,customerId])).rows[0];
 if(!contact)invalid('enrollment_intent_unavailable',409);
 if(contact.lead_id){
  const root=await canonicalIdentity(c,contact.lead_id);if(!root)invalid('enrollment_customer_unavailable',409);
  // A fresh explicit guest submission can qualify the same legacy provisional contact; never a passive backfill.
  if(guest&&customerAwaitingEmailQualification(root.profile)){
   if(root.profile.email?.trim().toLowerCase()!==contact.email||normalizeContactPhone(root.profile.whatsapp)!==normalizeContactPhone(contact.phone)||enrollmentLearnerNameKey(root.profile.fullName??'')!==enrollmentLearnerNameKey(contact.name))invalid('enrollment_intent_changed',409);
   root.profile={...root.profile,enrollmentGuestSubmission:true,...(root.profile.identityLifecycle!=='pending'?{enrollmentQualifiedAt:new Date().toISOString()}:{})};
   await c.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[root.id,root.profile]);
   if(root.profile.identityLifecycle!=='pending'&&!root.profile.owner)await assignNewLead(c,root.id,'registration');
  }
  return root;
 }
 const submittedAt=contact.created_at instanceof Date?contact.created_at.toISOString():String(contact.created_at).replace(' ','T').replace(/Z?$/,'Z');
 const profile={...(guest?{enrollmentGuestSubmission:true,enrollmentQualifiedAt:submittedAt}:{}),id:customerId,fullName:contact.name,name:contact.name,email:contact.email,whatsapp:contact.phone,team:'sales',owner:null,
  entryPoint:'enrollment',submittedAt,enrollmentEmailPending:true,enrollmentEmailVerified:false,enrollmentIntentCustomerId:customerId,
  identityLifecycle:'independent',currentStage:'progress:unreached',tier:'Unqualified',stageUpdatedAt:submittedAt};
 const inserted=(await c.query('INSERT INTO portal_leads(id,profile,created_at) VALUES(:p1,:p2,:p3)',[customerId,profile,new Date(submittedAt)])).rows[0];
 const identityVisitor=randomUUID();
 await c.query('INSERT INTO visitor_sessions(id,lead_id,expires_at) VALUES(:p1,:p2,UTC_TIMESTAMP(6))',[identityVisitor,customerId]);
 if(await discoverIdentity(c,identityVisitor,customerId,profile)){
  profile.identityLifecycle='pending';
  if(guest)delete profile.enrollmentQualifiedAt;
  await c.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[customerId,profile]);
 }
 await c.query('UPDATE enrollment_intent_customers SET lead_id=:p3,updated_at=UTC_TIMESTAMP(6) WHERE environment=:p1 AND id=:p2',[env,customerId,customerId]);
 await fact(c,customerId,'enrollment.intent.customer_saved','visitor',{customerId,qualification:guest?'guest_submission':'email_pending'});
 if(guest&&!profile.identityLifecycle.includes('pending'))await assignNewLead(c,customerId,'registration');
 return {id:customerId,profile:{...profile,businessNumber:inserted.business_number}};
}
/** Promote the same record. Owner, notes, contact decisions and tasks are never reset. */
export async function promoteProvisionalCustomer(c:Client,id:string,record:{id:string;name?:string;email:string;phone:string;selfEnrollment?:boolean;metaCourse?:MetaCourseContext;metaIntentId?:string}){
 const lead=await canonicalIdentity(c,id);
 if(!lead||!emailVerificationPending(lead.profile))return null;
 const current=(await c.query('SELECT profile FROM portal_leads WHERE id=:p1 FOR UPDATE',[lead.id])).rows[0]?.profile;
 if(!current||current.email?.trim().toLowerCase()!==record.email||normalizeContactPhone(current.whatsapp)!==normalizeContactPhone(record.phone)||
  enrollmentLearnerNameKey(current.fullName)!==enrollmentLearnerNameKey(record.name??''))invalid('enrollment_intent_changed',409);
 const at=new Date().toISOString(),visitorId=randomUUID();
 // This expired internal session is solely identity evidence, not a visitor login or ownership assertion.
 await c.query('INSERT INTO visitor_sessions(id,lead_id,expires_at) VALUES(:p1,:p2,UTC_TIMESTAMP(6))',[visitorId,lead.id]);
 const matches=await discoverIdentity(c,visitorId,lead.id,current),pending=Boolean(matches)||current.identityLifecycle==='pending';
 const profile={...current,enrollmentEmailPending:false,enrollmentEmailVerified:true,enrollmentQualifiedAt:at,
  ...(pending?{identityLifecycle:'pending'}:{})};
 await c.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[lead.id,profile]);
 await fact(c,lead.id,'enrollment.email_verified','visitor',{intentId:record.id,via:'provisional_customer',identityPending:pending});
 if(!pending&&!current.enrollmentGuestSubmission){
  if(!profile.owner)await assignNewLead(c,lead.id,'registration');
  await event(c,'lead.created',lead.id,{source:'enrollment',enrollmentIntentId:record.id,enrollmentEmailVerified:true});
 }
 await recordMetaCustomer(c,lead.id,{email:record.email,phone:record.phone,verifiedEmailOnly:!record.selfEnrollment,isNew:!current.enrollmentGuestSubmission,pending,course:record.metaCourse,intentId:record.metaIntentId});
 return {id:lead.id,profile,newCustomer:true};
}
