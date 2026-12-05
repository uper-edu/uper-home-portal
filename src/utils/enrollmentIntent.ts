import {emailChallengeSummary} from './enrollmentEmailDiagnostics';
import {validContactEmail} from './contactEmail';
import {enrollmentPhone} from './enrollmentInterests';
import {enrollmentLearnerNameKey} from './enrollmentOrderStatus';
import {crmInstant} from './crmOperatingTime';
import {parseContactPhone} from './contactPhone';

export const enrollmentIntentObservationHours=24;
export type EnrollmentIntentState='pending'|'verified'|'ordered'|'superseded';
export type EnrollmentIntentMailState='not_requested'|'accepted'|'simulated'|'rejected'|'unknown'|'waiting';
export type EnrollmentIntentInput={requestId:string;classId:string;email:string;name:string;phone:string;forAnother:boolean;priority:boolean;contactName?:string;quoteVersion?:string;language:'zh'|'en'|'id'};
export type EnrollmentIntentStage='pending'|'timeout'|'identity_pending'|'verified'|'ordered'|'superseded';
export type EnrollmentIntentRecord={
 id:string;customerId:string;customerName:string;learnerName?:string;orderIssue?:string;orderOutcomeState?:string;emailVerification?:{method:string;observedAt:string;verifiedAt:string|null};email:string;phone:string;forAnother:boolean;
 state:EnrollmentIntentStage;mailState:EnrollmentIntentMailState;attempts:number;createdAt:string;updatedAt:string;
 lastMailAt:string|null;verifiedAt:string|null;identityReadyAt:string|null;orderedAt:string|null;
 classId:string;level:string;classTitle:string;source:string;sourceStatus:string;sourceParameters:Record<string,string>;
 opportunityId:string|null;leadId:string|null;businessNumber:string|null;owner:string|null;orderId:string|null;
 format:string;provider:string;paidKnown?:boolean;paidAt:string|null;visitorKey:string;
 acceptedAttempts:number;mailHistory:{scope?:'application'|'email_access';purpose?:string;challengeId:string;state:string;at:string;completedAt?:string;expiresAt?:string|null;resendAt?:string|null;verification?:string;verificationAttempts?:number;verifiedAt?:string|null}[];
 metaEvents:{name:string;id:string;state:string;occurredAt:string;reason:string|null;businessKey:string}[];
};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function parseEnrollmentIntent(input:unknown):EnrollmentIntentInput|null{
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const b=input as Record<string,unknown>;
 if(typeof b.requestId!=='string'||!uuid.test(b.requestId)||typeof b.classId!=='string'||!/^[a-zA-Z0-9-]{1,64}$/.test(b.classId)||
  typeof b.name!=='string'||!b.name.trim()||b.name.length>120||typeof b.email!=='string'||
  typeof b.forAnother!=='boolean'||typeof b.priority!=='boolean')return null;
 if(b.contactName!==undefined&&(typeof b.contactName!=='string'||!b.contactName.trim()||b.contactName.length>120))return null;
 if(b.quoteVersion!==undefined&&(typeof b.quoteVersion!=='string'||b.quoteVersion.length>8192))return null;
 const email=b.email.trim().toLowerCase(),phone=enrollmentPhone(b.phone);
 if(!validContactEmail(email)||!phone)return null;
 return {...(typeof b.contactName==='string'?{contactName:b.contactName.trim()}:{}),...(typeof b.quoteVersion==='string'?{quoteVersion:b.quoteVersion}:{}),requestId:b.requestId,classId:b.classId,name:b.name.trim(),email,phone,forAnother:b.forAnother,priority:b.priority,
  language:b.language==='zh'||b.language==='en'?b.language:'id'};
}

/** This groups unverified submissions only. It is never proof of the person's identity. */
export function enrollmentIntentContactParts(input:Pick<EnrollmentIntentInput,'name'|'email'|'phone'|'forAnother'>){
 return [enrollmentLearnerNameKey(input.name),input.email.trim().toLowerCase(),parseContactPhone(input.phone)?.number??input.phone,input.forAnother];
}
export function enrollmentIntentFingerprintParts(input:EnrollmentIntentInput){
 return [...enrollmentIntentContactParts(input),input.classId,input.priority,input.contactName??null];
}
export function enrollmentIntentStage(state:EnrollmentIntentState,createdAt:unknown,verifiedAt:unknown,orderId:unknown,identityPending:boolean,now=Date.now()):EnrollmentIntentStage{
 if(state==='superseded')return 'superseded';
 if(orderId||state==='ordered')return 'ordered';
 if(verifiedAt)return identityPending?'identity_pending':'verified';
 const at=crmInstant(createdAt instanceof Date?createdAt.toISOString():typeof createdAt==='string'?createdAt:undefined)?.getTime();
 return Number.isFinite(at)&&now-at!>=enrollmentIntentObservationHours*3600000?'timeout':'pending';
}

/** Application cohort only. Legacy verified/rate/duration fields describe application confirmations, not actual OTP requests. Email diagnostics use challenge IDs separately. */
export function enrollmentIntentCohort(records:Pick<EnrollmentIntentRecord,'id'|'customerId'|'verifiedAt'|'identityReadyAt'|'orderId'|'createdAt'>[],now=Date.now()){
 const submitted=new Map(records.map(r=>[r.id,r]));const rows=[...submitted.values()];
 const verified=rows.filter(r=>r.verifiedAt),ready=rows.filter(r=>r.identityReadyAt),ordered=rows.filter(r=>r.orderId);
 const mature=rows.filter(r=>{const at=crmInstant(r.createdAt)?.getTime();return Number.isFinite(at)&&now-at!>=enrollmentIntentObservationHours*3600000;});
 const times=verified.flatMap(r=>{const start=crmInstant(r.createdAt)?.getTime(),end=crmInstant(r.verifiedAt)?.getTime();return Number.isFinite(start)&&Number.isFinite(end)&&end!>=start!?[(end!-start!)/1000]:[];}).sort((a,b)=>a-b);
 const mid=Math.floor(times.length/2),median=times.length?(times.length%2?times[mid]:(times[mid-1]+times[mid])/2):null;
 return {submitted:rows.length,customers:new Set(rows.map(r=>(r as {leadId?:string|null}).leadId??r.customerId)).size,verified:verified.length,identityReady:ready.length,ordered:ordered.length,
  matureSubmitted:mature.length,matureUnverified:mature.filter(r=>!r.verifiedAt).length,medianVerificationSeconds:median,
  verificationRate:rows.length?verified.length/rows.length:null,orderRate:rows.length?ordered.length/rows.length:null};
}

export type EnrollmentIntentSummary=ReturnType<typeof enrollmentIntentCohort>&{
 orders:number;opportunities:number;paidOrders:number;email:ReturnType<typeof emailChallengeSummary>;visitors:number;pending:number;failed:number;unknown:number;timeout:number;paid:number;attempts:number;acceptedAttempts:number;
};
export type EnrollmentIntentAnalytics={summary:EnrollmentIntentSummary;from?:string;to?:string;level?:string;format?:string}&Record<'sources'|'providers'|'levels'|'formats'|'campaigns'|'adsets'|'ads',({label:string}&EnrollmentIntentSummary)[]>;
export type EnrollmentIntentReport={asOf:string;records:EnrollmentIntentRecord[];summary:EnrollmentIntentSummary;analytics:EnrollmentIntentAnalytics};

/** A mailbox-access attempt may appear beside several same-visitor intents. Count the actual request once. */
export function enrollmentEmailAttemptCounts(records:Pick<EnrollmentIntentRecord,'attempts'|'acceptedAttempts'|'mailHistory'>[]){
 const all=new Map(records.flatMap(r=>r.mailHistory.map(h=>[h.challengeId,h] as const)));
 const accepted=[...all.values()].filter(h=>['accepted','simulated'].includes(h.state)).length;
 return {attempts:all.size+records.reduce((n,r)=>n+Math.max(0,r.attempts-r.mailHistory.length),0),
  acceptedAttempts:accepted+records.reduce((n,r)=>n+Math.max(0,r.acceptedAttempts-r.mailHistory.filter(h=>['accepted','simulated'].includes(h.state)).length),0)};
}
