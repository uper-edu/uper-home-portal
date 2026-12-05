import {enrollmentQuoteVersion,type EnrollmentQuote} from '../../src/utils/enrollmentQuote.ts';
import {invalid} from './trustWorkflow.ts';
export function enrollmentQuote(cohort:{id:string;data:any}):EnrollmentQuote{
 const {price,firstLesson,schedule,timeZone,minutes,sessions,teacherType}=cohort.data;
 return {price,currency:'IDR',firstLesson,schedule,timeZone,minutes,sessions,teacherType,version:enrollmentQuoteVersion({id:cohort.id,...cohort.data})};
}
export function requireEnrollmentQuote(intent:any,cohort:{id:string;data:any}){
 if(intent.data?.quote?.acceptedVersion!==enrollmentQuote(cohort).version)invalid('enrollment_quote_changed',409);
}
