import {renderEnrollmentEmail,enrollmentEmailSubjects} from './enrollmentEmail.ts';
import {renderConsultationEmail} from './consultationEmail.ts';
import {readMailBrand,type MailBrand} from '../../src/utils/mailBrand.ts';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
export const mailPreviewKinds=[...Object.keys(enrollmentEmailSubjects),'summary','comparison','newsletter','course_update'] as const;
export async function offlineMailPreview(html:string){
 const logo=await readFile(new URL('../../public/uper-logo.png',import.meta.url)).catch(()=>process.env.TRIAL_FRONTEND_DIRECTORY?readFile(path.join(process.env.TRIAL_FRONTEND_DIRECTORY,'uper-logo.png')).catch(()=>undefined):undefined);
 const safe=html.replace(/href="[^"]*"/g,'href="#preview-only"').replace(/src="[^"]*"/g,logo?'src="data:image/png;base64,'+logo.toString('base64')+'"':'src=""');
 return safe.replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; form-action \'none\'">');
}
/** Only fictional inputs. This route cannot send, queue or mint an order token. */
export async function mailBrandPreview(kind:unknown,language:unknown,settings:MailBrand){
 if(typeof kind!=='string'||!mailPreviewKinds.includes(kind as any)||language!=='en'&&language!=='id')throw Object.assign(Error('mail_preview_invalid'),{status:400});
 const brand=readMailBrand(settings),origin='https://example.invalid';
 const facts={language,brand,salutation:'Maya (Demo)',class:'HSK 1',format:'standard',firstLesson:'2027-01-16T15:00',timeZone:'Asia/Jakarta' as const,
  weeklySchedule:{days:[6,7],start:'15:00',lessons:1},minutes:45,teacherType:'local' as const,sessions:23,price:920000,received:920000,expected:920000,refunded:400000,installment:400000,deadline:'2026-12-12T18:00',code:'123456',orderId:'DEMO-202612-001',url:'/enrollment/payment?order=demo'};
 const classes=[{...facts,id:'00000000-0000-4000-8000-000000000001',level:'HSK 1',availability:'open',schedule:'Saturday / Sunday 15:00 WIB'}];
 const message=kind in enrollmentEmailSubjects?renderEnrollmentEmail(kind as keyof typeof enrollmentEmailSubjects,facts,{PORTAL_ENV:'test',PORTAL_PUBLIC_ORIGIN:origin}):
  renderConsultationEmail({kind,language,brand,origin,record:{data:{facts:{current:{level:{fact:{value:['HSK 1']}}}}}},classes,confirmUrl:origin+'/demo/confirm',unsubscribeUrl:origin+'/demo/unsubscribe',preferencesUrl:origin+'/demo/preferences'});
 // Build packaging places public assets alongside web. Preview stays offline
 // even when an administrator is reviewing a custom remote logo URL.
 return {...message,html:await offlineMailPreview(message.html),sample:true};
}
