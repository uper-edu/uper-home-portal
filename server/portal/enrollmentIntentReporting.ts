import {emailChallengeFacts,emailChallengeSummary} from '../../src/utils/enrollmentEmailDiagnostics.ts';
import {guestVisitorDigest} from './enrollmentGuestAccess.ts';
import {emailCodePending,submittedWithoutOrder} from '../../src/utils/enrollmentSubmissionState.ts';
import {enrollmentFirstPaidSql} from './enrollmentFinancialFacts.ts';
import {createHash} from 'node:crypto';
import type {Express,Request,Response} from 'express';
import type {Employee} from './identity.ts';
import {allowed} from './identity.ts';
import {metaEnvironment} from './metaConversionSettings.ts';
import {enrollmentIntentStage,enrollmentIntentCohort,enrollmentEmailAttemptCounts,type EnrollmentIntentRecord} from '../../src/utils/enrollmentIntent.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import {invalid} from './trustWorkflow.ts';
import type {IntentClient} from './enrollmentIntents.ts';

const iso=(v:unknown)=>v instanceof Date?v.toISOString():typeof v==='string'?crmInstant(v)?.toISOString()??null:null;
const sqlTime=(v:number)=>new Date(v).toISOString().replace('T',' ').replace('Z','');
export const enrollmentEmailProvider=(email:string)=>{
 const domain=email.trim().toLowerCase().split('@')[1]??'';
 if(['icloud.com','me.com','mac.com'].includes(domain))return 'iCloud';
 if(['gmail.com','googlemail.com'].includes(domain))return 'Gmail';
 if(['outlook.com','hotmail.com','live.com','msn.com'].includes(domain))return 'Outlook';
 if(['yahoo.com','yahoo.co.id','ymail.com'].includes(domain))return 'Yahoo';
 return domain||'unknown';
};
export async function readEnrollmentIntentRecords(c:IntentClient,actor:Employee,{start,end,now=Date.now(),level='',format='',includeEvents=true,pendingOnly=false,eventWindow=false}:{start?:number;end?:number;now?:number;level?:string;format?:string;includeEvents?:boolean;pendingOnly?:boolean;eventWindow?:boolean}={}):Promise<EnrollmentIntentRecord[]>{
 const {rows}=await c.query(`SELECT i.*,p.name,p.email,p.phone,p.for_another,p.lead_id AS provisional_lead_id,
  origin.profile AS origin_profile,canonical.profile AS profile,canonical.id AS canonical_lead_id,
  touch.last_source AS captured_source, COALESCE(i.opportunity_id,relation.opportunity_id) AS resolved_opportunity_id,
  ${enrollmentFirstPaidSql('o',':p1')} AS paid_at, o.state AS order_state
  FROM enrollment_application_intents i JOIN enrollment_intent_customers p ON p.environment=i.environment AND p.id=i.customer_id
  LEFT JOIN portal_leads origin ON origin.id=COALESCE(i.lead_id,p.lead_id)
  LEFT JOIN portal_leads canonical ON canonical.id=COALESCE(NULLIF(origin.profile->>'$.identityMergedInto','null'),origin.id)
  LEFT JOIN enrollment_orders o ON o.id=i.order_id
  LEFT JOIN enrollment_customer_records relation ON relation.kind='order' AND relation.record_id=i.order_id
  LEFT JOIN meta_conversion_touches touch ON touch.environment=i.environment AND touch.business_kind='intent' AND touch.business_id=i.id
  WHERE i.environment=:p1 AND (((:p2 IS NULL OR i.created_at>=:p2) AND (:p3 IS NULL OR i.created_at<:p3)) OR (:p7=1 AND i.verified_at>=:p2 AND i.verified_at<:p3))
   AND (:p6=0 OR i.verified_at IS NULL AND i.state<>'superseded')
   AND (:p4='' OR i.data->>'$.course.level'=:p4) AND (:p5='' OR i.data->>'$.course.format'=:p5)
  ORDER BY i.created_at DESC,i.id DESC`,[metaEnvironment(),Number.isFinite(start)?sqlTime(start!):null,Number.isFinite(end)?sqlTime(end!):null,level,format,Number(pendingOnly),Number(eventWindow)]);
 const visible=rows.filter(row=>allowed(actor,row.profile??{owner:null,team:'sales'}));
 const visibleEmails=[...new Set(visible.map(r=>r.email))];
 const attempts=visibleEmails.length?(await c.query(`SELECT * FROM enrollment_email_attempts WHERE environment=:p1 AND email IN (SELECT value FROM JSON_TABLE(:p2,'$[*]' COLUMNS(value VARCHAR(254) PATH '$')) contact_emails) ORDER BY requested_at,id`,[metaEnvironment(),JSON.stringify(visibleEmails)])).rows:[];

 const keys=[...new Set(visible.flatMap(r=>['intent:'+r.id,...(r.canonical_lead_id?['lead:'+r.canonical_lead_id]:[]),...(r.lead_id?['lead:'+r.lead_id]:[]),...(r.order_id?['order:'+r.order_id]:[])]))];
 const events=includeEvents&&keys.length?(await c.query(`SELECT id,event_name,business_key,state,reason,occurred_at FROM meta_conversion_events
  WHERE environment=:p1 AND business_key IN (SELECT value FROM JSON_TABLE(:p2,'$[*]' COLUMNS(value VARCHAR(255) PATH '$')) AS event_keys)
  ORDER BY occurred_at,id`,[metaEnvironment(),JSON.stringify(keys)])).rows:[];
 return visible.map(row=>{
  const profile=row.profile??{},source=row.captured_source??row.source??{};
  const verifiedAt=iso(row.verified_at),identityPending=profile.identityLifecycle==='pending';
  const identityReadyAt=(verifiedAt||row.data.guestSubmission)&&!identityPending?iso(row.identity_ready_at)||iso(row.origin_profile?.identityMergedAt)||iso(profile.identityReleasedAt):null;
  const history=[...new Map([...(row.data.mailHistory??[]),...attempts.filter(a=>a.email===row.email&&(a.intent_id===row.id||!a.intent_id&&a.visitor_digest===guestVisitorDigest(row.visitor_id)||(row.data.mailHistory??[]).some((h:any)=>h.challengeId===a.id))).map(a=>({scope:a.intent_id===row.id?'application':'email_access',purpose:a.purpose,challengeId:a.id,state:a.delivery_state,at:iso(a.requested_at)!,expiresAt:iso(a.expires_at),resendAt:iso(a.resend_at),verification:a.verification_state,verificationAttempts:Number(a.attempts),verifiedAt:iso(a.verified_at)}))].map(m=>[m.challengeId,m])).values()];
  const eventKeys=new Set(['intent:'+row.id,...(row.canonical_lead_id?['lead:'+row.canonical_lead_id]:[]),...(row.lead_id?['lead:'+row.lead_id]:[]),...(row.order_id?['order:'+row.order_id]:[])]);
  return {id:row.id,customerId:row.customer_id,customerName:row.name,email:row.email,phone:row.phone,forAnother:Boolean(row.data.input?.forAnother??row.for_another),learnerName:row.data.input?.name,orderIssue:row.data.orderOutcome?.reason,orderOutcomeState:row.data.orderOutcome?.state,emailVerification:row.data.emailVerification,
   state:enrollmentIntentStage(row.state,iso(row.created_at),verifiedAt,row.order_id,identityPending,now),mailState:[...history].sort((a,b)=>b.at.localeCompare(a.at))[0]?.state??row.mail_state,attempts:Math.max(Number(row.mail_attempts),history.length),
   createdAt:iso(row.created_at)!,updatedAt:iso(row.updated_at)!,lastMailAt:iso(row.last_mail_at),verifiedAt,identityReadyAt,orderedAt:iso(row.ordered_at),
   classId:row.class_id,level:row.data.course?.level??'',format:row.data.course?.format??'',classTitle:row.data.classTitle,
   source:source.parameters?.utm_source||source.platform||(Object.keys(source.parameters??{}).length?'unknown':'direct'),sourceStatus:source.status,
   sourceParameters:source.parameters??{},opportunityId:row.resolved_opportunity_id??null,leadId:row.canonical_lead_id??null,businessNumber:profile.businessNumber??null,owner:profile.owner??null,orderId:row.order_id??null,
   provider:enrollmentEmailProvider(row.email),paidKnown:Boolean(row.paid_at)||['paid','recovered','refunding','refunded'].includes(row.order_state),paidAt:iso(row.paid_at),visitorKey:createHash('sha256').update('enrollment-intent-analytics:'+row.visitor_id).digest('hex'),
   acceptedAttempts:Math.max(Number(row.data.mailAcceptedAttempts??0),history.filter(m=>['accepted','simulated'].includes(m.state)).length),mailHistory:history,metaEvents:events.filter(e=>eventKeys.has(e.business_key)).map(e=>({name:e.event_name,id:e.id,state:e.state,reason:e.reason,occurredAt:iso(e.occurred_at)!,businessKey:e.business_key}))};
 });
}

export function enrollmentIntentSummary(records:EnrollmentIntentRecord[],now=Date.now()){
 const active=records.filter(r=>r.state!=='superseded'),pending=active.filter(emailCodePending);
 const byCustomer=(rows:EnrollmentIntentRecord[])=>new Set(rows.map(r=>r.leadId??r.customerId)).size;
 return {...enrollmentIntentCohort(active,now),visitors:new Set(active.map(r=>r.visitorKey)).size,
  pending:byCustomer(pending),failed:byCustomer(pending.filter(r=>r.mailState==='rejected')),unknown:byCustomer(pending.filter(r=>r.mailState==='unknown')),
  timeout:byCustomer(pending.filter(r=>r.state==='timeout')),paid:active.filter(r=>r.paidKnown||r.paidAt).length,
  ...enrollmentEmailAttemptCounts(active),orders:new Set(active.flatMap(r=>r.orderId?[r.orderId]:[])).size,
  opportunities:new Set(active.flatMap(r=>r.opportunityId?[r.opportunityId]:[])).size,paidOrders:new Set(active.filter(r=>r.paidKnown||r.paidAt).flatMap(r=>r.orderId?[r.orderId]:[])).size,
  email:emailChallengeSummary(emailChallengeFacts(active),now)};
}
export function enrollmentIntentAnalytics(records:EnrollmentIntentRecord[],now=Date.now()){
 const rows=records.filter(r=>r.state!=='superseded');
 const group=(key:(r:EnrollmentIntentRecord)=>string)=>{
  const map=new Map<string,EnrollmentIntentRecord[]>();for(const row of rows){const label=key(row),values=map.get(label)??[];values.push(row);map.set(label,values);}
  return [...map].map(([label,values])=>({label,...enrollmentIntentSummary(values,now)})).sort((a,b)=>b.submitted-a.submitted||a.label.localeCompare(b.label));
 };
 return {summary:enrollmentIntentSummary(rows,now),sources:group(r=>r.source),providers:group(r=>r.provider),levels:group(r=>r.level),formats:group(r=>r.format),
  campaigns:group(r=>r.sourceParameters.meta_campaign_id||r.sourceParameters.utm_campaign||'unknown'),
  adsets:group(r=>r.sourceParameters.meta_adset_id||'unknown'),ads:group(r=>r.sourceParameters.meta_ad_id||'unknown')};
}

export function mountEnrollmentIntentReporting(app:Express,{wrap,staff,transact}:{wrap:(fn:(q:Request,r:Response)=>Promise<unknown>)=>any;staff:(q:Request,permission:string)=>Promise<Employee>;transact:(work:(c:IntentClient)=>Promise<any>)=>Promise<any>}){
 app.get('/api/crm/enrollment/application-intents',wrap(async(q,r)=>{
  const actor=await staff(q,'crm.read'),now=Date.now();
  const start=q.query.from===undefined?undefined:Date.parse(String(q.query.from)),end=q.query.to===undefined?undefined:Date.parse(String(q.query.to));
  if(start!==undefined&&!Number.isFinite(start)||end!==undefined&&!Number.isFinite(end)||start!==undefined&&end!==undefined&&start>=end)invalid('enrollment_intent_invalid');
  const all=await transact(c=>readEnrollmentIntentRecords(c,actor,{start,end,now,level:String(q.query.level??''),format:String(q.query.format??'')})),stage=String(q.query.stage??'pending'),mail=String(q.query.mail??'all'),search=String(q.query.q??'').trim().toLowerCase().slice(0,200);
  if(!['pending','timeout','verified','all'].includes(stage)||!['all','accepted','simulated','rejected','unknown','waiting','not_requested'].includes(mail))invalid('enrollment_intent_invalid');
  const matched=all.filter(x=>x.state!=='superseded'&&(stage==='all'||stage==='pending'&&!x.verifiedAt||stage==='verified'&&!!x.verifiedAt||stage==='timeout'&&x.state==='timeout')&&
   (mail==='all'||(mail==='accepted'?['accepted','simulated'].includes(x.mailState):x.mailState===mail))&&
   (!search||[x.customerName,x.email,x.phone,x.id,x.businessNumber??'',x.classTitle].join(' ').toLowerCase().includes(search)));
  r.set('Cache-Control','private, no-store').json({asOf:new Date(now).toISOString(),records:q.query.summary==='1'?[]:matched,summary:enrollmentIntentSummary(all,now),analytics:enrollmentIntentAnalytics(all,now)});
 }));
}

/** Call only after customer visibility has been established; no public identity inference. */
export async function attachEnrollmentApplicationSummaries(c:IntentClient,leads:any[]){
 if(!leads.length)return;
 const rows=(await c.query(`SELECT i.*,canonical.id AS canonical_id FROM enrollment_application_intents i JOIN portal_leads original ON original.id=i.lead_id
 JOIN portal_leads canonical ON canonical.id=COALESCE(NULLIF(original.profile->>'$.identityMergedInto','null'),original.id)
 WHERE i.environment=:p1 AND JSON_CONTAINS(:p2,JSON_QUOTE(canonical.id)) AND i.data->>'$.guestSubmission'='true' AND i.state<>'superseded'
 ORDER BY (i.order_id IS NULL) DESC,i.updated_at DESC,i.id`,[metaEnvironment(),JSON.stringify(leads.map(l=>l.id))])).rows;
 for(const lead of leads){const candidates=rows.filter(r=>r.canonical_id===lead.id),row=candidates.find(r=>submittedWithoutOrder({state:r.state,orderId:r.order_id,orderIssue:r.data.orderOutcome?.reason}))??candidates[0];if(row)lead.enrollmentApplication={id:row.id,opportunityId:row.opportunity_id,learnerName:row.data.input.name,classTitle:row.data.classTitle,orderId:row.order_id,issue:row.data.orderOutcome?.reason,outcome:row.data.orderOutcome?.state,at:iso(row.created_at)};}
}
