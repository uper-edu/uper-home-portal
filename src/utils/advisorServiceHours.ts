import {calendarSample,working,type WorkCalendar} from './workCalendar';

export const advisorServiceHoursPath='/api/chat/advisor-hours';

export function advisorServiceHours(now:Date,calendar:WorkCalendar) {
  const parts=new Intl.DateTimeFormat('en-CA',{
    timeZone:calendar.timezone,year:'numeric',month:'2-digit',day:'2-digit',
  }).formatToParts(now);
  const part=(type:string)=>parts.find(entry=>entry.type===type)?.value;
  const day=new Date(`${part('year')}-${part('month')}-${part('day')}T00:00:00Z`);
  const sample=(time:string)=>calendarSample(day.toISOString().slice(0,10),time,calendar.timezone);
  if(working(now,calendar))return {open:true,nextChangeAt:sample(calendar.end).toISOString()};
  for(let offset=0;offset<=7;offset++,day.setUTCDate(day.getUTCDate()+1)){
    if(!calendar.days.includes(day.getUTCDay()))continue;
    const start=sample(calendar.start);
    if(start>now)return {open:false,nextChangeAt:start.toISOString()};
  }
  return null;
}

export type AdvisorServiceHours=NonNullable<ReturnType<typeof advisorServiceHours>>;
