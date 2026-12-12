import {enrollmentClassStartLabel,enrollmentCourseTitle,enrollmentScheduleLabel,type PublicEnrollmentClass} from './enrollmentCatalog';
import {whatsAppClassCopy,type WhatsAppLanguage} from './whatsappInteractive';
/** Published class facts shared by messaging and email; no storage or sender. */
export function whatsAppClassSummary(row:PublicEnrollmentClass,language:WhatsAppLanguage){
 const copy=whatsAppClassCopy(language);
 const price=new Intl.NumberFormat(language==='en'?'en-GB':'id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(row.price);
 return [enrollmentCourseTitle(row,language),copy.start+': '+enrollmentClassStartLabel(row,language),copy.schedule+': '+enrollmentScheduleLabel(row,language),copy.price+': '+price,row.teacherType==='foreign'?copy.china:''].filter(Boolean).join('\n');
}
