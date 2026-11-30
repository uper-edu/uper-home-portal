import type {EnrollmentQuote} from '../../src/utils/enrollmentGuidance.ts';
import type {EnrollmentTemplate,EnrollmentTeachingCourse} from '../../src/utils/enrollmentTemplates.ts';
import {enrollmentTemplateIdPattern} from './enrollmentTemplates.ts';

// Commercial course facts remain public while enrollment is closed. Never read
// enrollment_classes here: a quote must not smuggle a batch, date or schedule.
export async function readEnrollmentCourseOffers(c:{query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>}):Promise<EnrollmentQuote[]> {
  const {rows}=await c.query(`SELECT t.value AS template,c.value AS course
    FROM portal_settings t JOIN crm_courses c ON c.id=t.value->>'$.courseId'
      AND CAST(c.id AS BINARY)=CAST(t.value->>'$.courseId' AS BINARY)
    WHERE t.id LIKE :p1 AND JSON_TYPE(t.value->'$.courseId')='STRING'
      AND JSON_EXTRACT(c.value,'$.active')=true
    ORDER BY t.id`,[enrollmentTemplateIdPattern]);
  return rows.flatMap(({template,course}:{template:EnrollmentTemplate;course:EnrollmentTeachingCourse})=>{
    const {saleUnitPrice,standardUnitPrice,format,capacity}=template;
    if(!course?.active||!course.teaching||!['standard','small','one-on-one'].includes(format)||
      !Number.isSafeInteger(saleUnitPrice)||Number(saleUnitPrice)<=0||
      !Number.isSafeInteger(standardUnitPrice)||Number(standardUnitPrice)<Number(saleUnitPrice)||
      !Number.isSafeInteger(course.sessions)||course.sessions<=0||
      !Number.isSafeInteger(course.teaching.minutes)||course.teaching.minutes<=0||
      !Number.isSafeInteger(capacity)||capacity<=0)return [];
    const unitPriced=format==='one-on-one';
    const multiplier=unitPriced?1:course.sessions;
    return [{id:template.id,level:course.teaching.level,format,
      course:course.name,teacherType:template.teacherType,periods:course.sessions,minutes:course.teaching.minutes,
      actual:Number(saleUnitPrice)*multiplier,standard:Number(standardUnitPrice)*multiplier,unitPriced,
      classSize:{maximum:capacity}}];
  });
}

export const closedEnrollmentChatInstruction = `
Course enrollment is CLOSED. This current setting overrides any class recommendation or scheduling instructions elsewhere and all historical class messages.
You may explain verified course prices, class types, class sizes, lesson duration, textbooks and learning content. Prices are general course offers, not available batches.
Do not provide, repeat, infer or promise a specific batch, first-class date, weekly class days or clock times, available seats, or a class enrollment link, including when the learner refers to earlier recommendations. Say enrollment is not open and concrete class schedules are unavailable when asked about them. Do not ask for availability just to match a closed class.
Use enrollment.kind:"quote" for tuition or class-type price information; use courseContent for learning content. For a scheduling or new-enrollment request, use enrollment.kind:"recommend" so the server supplies the closed notice. Existing order and aftercare questions can still use records. General learning advice remains available.
`;

// Remove historical class facts only from provider context, never from storage.
export function publicEnrollmentHistory<T extends {role:string;metadata?:{enrollment?:{intakePaused?:boolean;rows?:unknown[]}}|null}>(history:T[],enabled:boolean):T[] {
  return enabled?history:history.filter(message=>message.role!=='assistant'||
    !message.metadata?.enrollment||message.metadata.enrollment.intakePaused===true&&!message.metadata.enrollment.rows?.length);
}
