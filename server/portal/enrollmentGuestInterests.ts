import {createHash,randomUUID} from 'node:crypto';
import type {Express,Request,Response} from 'express';
import {validContactEmail} from '../../src/utils/contactEmail.ts';
import {enrollmentPhone,parseDemand} from '../../src/utils/enrollmentInterests.ts';
import {enrollmentMetaCourse,metaCourseContext} from '../../src/utils/metaCourseContext.ts';
import {saveGuestContact,type GuestContact} from './enrollmentGuestContact.ts';
import {ensureEnrollmentIntentOpportunity} from './enrollmentCrm.ts';
import {recordMetaCustomer,snapshotMetaEnrollmentInterest} from './metaConversions.ts';
import {recordEnrollmentAttribution} from './enrollmentAttribution.ts';
import {activeLearnerOrder,learnerWaitlist} from './enrollmentLearners.ts';
import {allowsEnrollment,takenSeats,reconcileWaitlist} from './enrollmentInterests.ts';
import {readPublicEnrollmentAppointments} from './enrollmentCatalog.ts';
import {event} from './store.ts';
import {fact,invalid} from './trustWorkflow.ts';
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
type Handler=(q:Request,r:Response)=>Promise<unknown>;
const kinds=['waitlist','preferences','private'] as const;
type Kind=typeof kinds[number];
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const guestInterestKind=(kind:Kind)=>'guest_'+kind;
function contact(body:any):GuestContact{
 const name=typeof body.name==='string'?body.name.trim():'',contactName=typeof body.contactName==='string'?body.contactName.trim():undefined;
 const email=typeof body.email==='string'?body.email.trim().toLowerCase():'',phone=enrollmentPhone(body.phone??body.criteria?.phone);
 if(!name||name.length>120||!phone||!validContactEmail(email)||typeof body.forAnother!=='boolean'||body.forAnother&&(!contactName||contactName.length>120))invalid('enrollment_invalid_application');
 return {name,email,phone,forAnother:body.forAnother,...(body.forAnother?{contactName}:{})};
}
/** First submissions only. Existing-record management stays behind the original email session. */
export function mountGuestEnrollmentInterests(app:Express,ctx:{wrap:(fn:Handler)=>any;post:(path:string,fn:Handler)=>void;transact:(fn:(c:Client)=>Promise<any>)=>Promise<any>;visitor:(q:Request,r:Response)=>Promise<{id:string}>;lockClass:(c:Client,id:string)=>Promise<any>;expireSeats:(c:Client,id:string)=>Promise<void>;requireNewEnrollment:(c:Client)=>Promise<void>}){
 const base='/api/enrollment/guest-interests';
 app.get(base+'/:kind/results/:requestId',ctx.wrap(async(q,r)=>{
  const kind=String(q.params.kind) as Kind,requestId=String(q.params.requestId);if(!kinds.includes(kind)||!uuid.test(requestId))invalid('enrollment_invalid_application');
  const visitor=await ctx.visitor(q,r);
  const result=await ctx.transact(async c=>{const row=(await c.query('SELECT visitor_id,payload FROM site_submissions WHERE kind=:p1 AND request_id=:p2',[guestInterestKind(kind),requestId])).rows[0];return row?.visitor_id===visitor.id?{state:'saved',result:row.payload.result}:{state:'unconfirmed'};});
  r.set('Cache-Control','no-store').json(result);
 }));
 ctx.post(base,async(q,r)=>{
  const kind=q.body?.kind as Kind,requestId=q.body?.requestId;
  if(!kinds.includes(kind)||typeof requestId!=='string'||!uuid.test(requestId))invalid('enrollment_invalid_application');
  const input=contact(q.body),criteria=kind==='waitlist'?null:parseDemand(q.body.criteria??{});
  if(kind!=='waitlist'&&!criteria)invalid('enrollment_invalid_demand');
  const classId=kind==='waitlist'?q.body.classId:undefined,appointmentId=kind==='private'?q.body.appointmentId:undefined;
  if(kind==='waitlist'&&(typeof classId!=='string'||!/^[a-zA-Z0-9-]{1,64}$/.test(classId))||kind==='private'&&(typeof appointmentId!=='string'||!/^[a-zA-Z0-9-]{1,64}$/.test(appointmentId)||criteria?.format!=='one-on-one'))invalid('enrollment_invalid_application');
  const visitor=await ctx.visitor(q,r),normalized={kind,...input,criteria,classId:classId??null,appointmentId:appointmentId??null},hash=createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
  const result=await ctx.transact(async c=>{
   // Existing enrollment routes lock class before identity; keep one order across entry points.
   const cohort=kind==='waitlist'?await ctx.lockClass(c,classId):null;
   // The identity lock also serializes receipt/content deduplication across tabs.
   const {lockIdentityRegistry}=await import('./identityConsolidation.ts');await lockIdentityRegistry(c);
   const prior=(await c.query('SELECT visitor_id,input_hash,payload FROM site_submissions WHERE kind=:p1 AND request_id=:p2 FOR UPDATE',[guestInterestKind(kind),requestId])).rows[0];
   if(prior){if(prior.visitor_id!==visitor.id||prior.input_hash!==hash)invalid('enrollment_request_conflict',409);return prior.payload.result;}
   const duplicate=(await c.query(`SELECT lead_id,payload FROM site_submissions s WHERE kind=:p1 AND visitor_id=:p2 AND input_hash=:p3 AND created_at>=TIMESTAMPADD(HOUR,-24,UTC_TIMESTAMP(6))
    AND ((s.payload->>'$.recordKind'='waitlist' AND EXISTS(SELECT 1 FROM enrollment_waitlist w WHERE w.id=s.payload->>'$.recordId' AND w.state='waiting'))
     OR (s.payload->>'$.recordKind'='demand' AND EXISTS(SELECT 1 FROM enrollment_demands d WHERE d.id=s.payload->>'$.recordId' AND d.state='active')))
    ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE`,[guestInterestKind(kind),visitor.id,hash])).rows[0];
   if(duplicate){await c.query('INSERT INTO site_submissions(id,kind,request_id,input_hash,visitor_id,lead_id,payload) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7)',[randomUUID(),guestInterestKind(kind),requestId,hash,visitor.id,duplicate.lead_id,duplicate.payload]);return duplicate.payload.result;}
   const recent=(await c.query("SELECT COUNT(*) AS n FROM site_submissions WHERE visitor_id=:p1 AND kind IN ('guest_waitlist','guest_preferences','guest_private') AND created_at>=TIMESTAMPADD(HOUR,-1,UTC_TIMESTAMP(6))",[visitor.id])).rows[0];
   if(Number(recent.n)>=20)invalid('enrollment_intent_rate_limited',429);
   await ctx.requireNewEnrollment(c);
   const offer=kind==='private'?(await readPublicEnrollmentAppointments(c,appointmentId))[0]:null;
   if(kind==='private'&&(!offer||offer.level!==criteria!.level))invalid('enrollment_appointment_unavailable',409);
   if(cohort&&!['published','cancelled','completed'].includes(cohort.state))invalid('enrollment_class_unavailable',409);
   const course=cohort?enrollmentMetaCourse({...cohort.data,id:cohort.id,courseId:cohort.course_id}):offer?.metaCourse??metaCourseContext({level:criteria!.level,format:criteria!.format});
   const {lead}=await saveGuestContact(c,visitor.id,input,q.body.source);
   let id:string|undefined,recordKind:'waitlist'|'demand'|undefined,state='saved',quote:unknown;
   if(cohort){
    await ctx.expireSeats(c,cohort.id);const seats=await takenSeats(c,cohort.id);
    if(await activeLearnerOrder(c,cohort.id,input.email,input.name)||await learnerWaitlist(c,cohort.id,input.email,input.name))state='existing';
    else if(!allowsEnrollment(cohort))state='unavailable';
    else if(seats<cohort.data.capacity)state='seat_available';
    else{await reconcileWaitlist(c,cohort,seats);id=randomUUID();recordKind='waitlist';await c.query("INSERT INTO enrollment_waitlist(id,class_id,email,phone,learner_name,state,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,'waiting',UTC_TIMESTAMP(6))",[id,cohort.id,input.email,input.phone,input.name]);}
   }else{
    id=randomUUID();recordKind='demand';
    const appointment=offer?{templateId:offer.id,learnerKey:(input.forAnother?'delegate:':'self:')+input.name,learnerName:input.name,lessons:offer.lessons,minutes:offer.minutes,total:offer.price*offer.lessons,teacherType:offer.teacherType}:undefined;
    if(appointment)quote={lessons:appointment.lessons,minutes:appointment.minutes,total:appointment.total};
    await c.query("INSERT INTO enrollment_demands(id,email,revision,state,criteria,updated_at) VALUES(:p1,:p2,1,'active',:p3,UTC_TIMESTAMP(6))",[id,input.email,{...criteria,...(appointment?{appointment}:{})}]);
   }
   // An already existing enrollment is not a new purchase opportunity.
   const opportunityId=state==='existing'?null:await ensureEnrollmentIntentOpportunity(c,lead,course.level??'',input.name);
   if(id&&recordKind){await c.query('INSERT INTO enrollment_customer_records(kind,record_id,lead_id,opportunity_id,created_at) VALUES(:p1,:p2,:p3,:p4,UTC_TIMESTAMP(6))',[recordKind,id,lead.id,opportunityId]);await recordEnrollmentAttribution(c,recordKind,id,q.body.source);}
   await recordMetaCustomer(c,lead.id,{email:input.email,phone:input.phone,isNew:lead.profile.enrollmentGuestSubmission===true,pending:lead.profile.identityLifecycle==='pending',course});
   if(id&&recordKind)await snapshotMetaEnrollmentInterest(c,recordKind,id,course);
   const result={kind,state,...(id?{id,revision:1}:{}),...(quote?{quote}:{})};
   await c.query('INSERT INTO site_submissions(id,kind,request_id,input_hash,visitor_id,lead_id,payload) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7)',[randomUUID(),guestInterestKind(kind),requestId,hash,visitor.id,lead.id,{guestInterest:true,input,course,recordKind:recordKind??null,recordId:id??null,opportunityId,result}]);
   await fact(c,lead.id,'enrollment.guest_interest.saved','visitor',{requestId,kind,recordId:id??null,state,learnerName:input.name});
   if(lead.profile.enrollmentGuestSubmission&&!lead.profile.enrollmentSalesAnnounced&&lead.profile.identityLifecycle!=='pending'){
    await event(c,'lead.created',lead.id,{source:'enrollment',guestInterestKind:kind});
    await c.query('UPDATE portal_leads SET profile=:p2 WHERE id=:p1',[lead.id,{...lead.profile,enrollmentSalesAnnounced:true}]);
   }
   return result;
  });r.json(result);
 });
}
