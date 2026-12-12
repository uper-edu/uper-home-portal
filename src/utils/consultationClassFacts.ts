import {enrollmentWeeklyScheduleText} from './enrollmentCatalog';
/** Deterministic interpretation of validated public schedule fields, never customer intent. */
export function consultationClassFacts<T extends Record<string,any>>(rows:readonly T[]){
 return rows.map(row=>{
  const plan=row.weeklySchedule;
  if(!plan||!Array.isArray(plan.days)||!plan.days.length||!plan.days.every((d:unknown)=>Number.isInteger(d)&&Number(d)>=1&&Number(d)<=7)||!Number.isSafeInteger(plan.lessons)||plan.lessons<1)return row;
  const meetings=new Set(plan.days).size;
  return {...row,scheduleFacts:{meetingsPerWeek:meetings,periodsPerMeeting:plan.lessons,periodsPerWeek:meetings*plan.lessons,
   verifiedWeeklySchedule:enrollmentWeeklyScheduleText(plan,row.minutes,'en',row.timeZone)}};
 });
}
