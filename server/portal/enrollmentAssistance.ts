import {classOpeningMidnight, classRecruitmentOpen} from './enrollmentClassTimeSql.ts';
import {invalid} from './trustWorkflow.ts';
import {validAssistanceAmount} from '../../src/utils/enrollmentAssistance.ts';
import type {EnrollmentClassConfig} from '../../src/utils/enrollmentCatalog.ts';

type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
type Cohort={state:string;accepting?:number;course_active:number;revision:number;data:EnrollmentClassConfig & {recruitmentPausedAt?:string}};

// This predicate is exclusively for an authorized CRM opportunity. Never make
// the public, waitlist or transfer paths depend on the assisted sales policy.
export function allowsAssistance(cohort:Cohort,level:string) {
  return cohort.state==='published' && !cohort.data.recruitmentPausedAt &&
    Number(cohort.course_active)===1 && cohort.data.level===level && validAssistanceAmount(cohort.data.price);
}

export function assistancePricing(cohort:Cohort,input:{amountDue?:unknown;classRevision?:unknown}) {
  if(input.classRevision!==cohort.revision)invalid('enrollment_assistance_quote_changed',409);
  if(!validAssistanceAmount(input.amountDue))invalid('enrollment_assistance_amount');
  return {price:input.amountDue,classPriceAtIssue:cohort.data.price};
}

export function validateInvitation(cohort:Cohort,saved:{
  class_revision:number;data:{quote:{level:string;price:number};classPriceAtIssue?:number}
}) {
  const {quote,classPriceAtIssue}=saved.data;
  if(!allowsAssistance(cohort,quote.level))invalid('enrollment_class_unavailable',409);
  if(saved.class_revision!==cohort.revision||
    !validAssistanceAmount(quote.price) || (classPriceAtIssue===undefined
      ? !Number(cohort.accepting) || quote.price!==cohort.data.price
      : classPriceAtIssue!==cohort.data.price))invalid('enrollment_assistance_quote_changed',409);
}

export async function assistanceClasses(c:Client,level:string) {
  // Read-only projection of expireSeats + takenSeats, including live transfer holds.
  const {rows}=await c.query(`SELECT e.id,e.data,e.revision, g.class_id IS NOT NULL AS opened,
    (SELECT COUNT(*) FROM enrollment_orders o WHERE o.class_id=e.id
      AND o.state NOT IN ('expired','ended','refunding','refunded')
      AND (o.state<>'awaiting_payment' OR o.received>0 OR o.payment_due_at>=UTC_TIMESTAMP(6)
        OR o.upload_expires_at>=UTC_TIMESTAMP(6))) +
    (SELECT COUNT(*) FROM enrollment_transfer_invitations i WHERE i.target_class_id=e.id
      AND i.state='offered' AND LEAST(i.expires_at,${classOpeningMidnight('e.')})>UTC_TIMESTAMP(6)) AS seats
    FROM enrollment_classes e JOIN crm_courses course ON course.id=e.course_id
    LEFT JOIN enrollment_class_openings g ON g.class_id=e.id
    WHERE e.state='published' AND ${classRecruitmentOpen('e.')} AND JSON_EXTRACT(course.value,'$.active')=true
      AND e.data->>'$.level'=:p1
    ORDER BY e.first_lesson_at>=UTC_TIMESTAMP(6) DESC,
      ABS(TIMESTAMPDIFF(SECOND,e.first_lesson_at,UTC_TIMESTAMP(6))),e.id`,[level]);
  return rows.flatMap(({id,data,revision,opened,seats})=>{
    const {level,courseName,batchNumber,format,period,timeZone,firstLesson,schedule,teacherType,price,capacity}=data;
    const occupied=Number(seats);
    const remaining=Math.max(0,capacity-occupied);
    if(!validAssistanceAmount(price))return [];
    return [{id,revision,level,courseName,batchNumber,format,period,timeZone,firstLesson,schedule,teacherType,
      price,capacity,occupied,remaining,opened:Boolean(Number(opened)),sessions:data.sessions,minutes:data.minutes,
      weeklySchedule:data.weeklySchedule,holidayDates:data.holidayDates}];
  });
}

type RecordSummary={kind:string;state:string;id:string;class:{id:string}|null;price:number|null;received:number|null;learnerName?:string};

// A fully paid order needs no new invitation. Existing funds stay on their
// original order and cannot be applied to a different class or learner.
export function unseatedPayments(records:RecordSummary[]){
  return records.flatMap(row=>row.kind==='order'&&row.state==='expired'&&row.class&&row.price!=null&&row.price>0&&
    row.received!=null&&row.received>=row.price
    ?[{id:row.id,classId:row.class.id,received:row.received,learnerName:row.learnerName}]:[]);
}
