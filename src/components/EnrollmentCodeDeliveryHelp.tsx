import {publicWhatsAppEntryUrl} from '../utils/publicWhatsAppEntry';
import {useId} from 'react';
import {enrollmentCodeHelpCopy,enrollmentCodeHelpHref} from '../utils/enrollmentCodeHelp';
import {SocialProfileIcon,socialProfiles} from './SocialProfileIcon';
export function EnrollmentCodeDeliveryHelp({language,successfulSends}:{language:string;successfulSends:number}){
 const title=useId(),index=language==='zh'?0:language==='id'?2:1;
 if(successfulSends<1)return null;
 return <section className="enrollment-code-help" aria-labelledby={title}>
  {successfulSends>=2?<div id={title} className="enrollment-code-help-contact">
   <strong>{enrollmentCodeHelpCopy.still[index]}</strong>
   <a href={enrollmentCodeHelpHref(new URL(publicWhatsAppEntryUrl('',typeof window==='undefined'?'':window.location.search,'/enrollment',language),typeof window==='undefined'?'https://uperedu.com':window.location.origin).href,language)} target="_blank" rel="noopener noreferrer">
    <SocialProfileIcon platform="whatsapp" className="size-4"/>{enrollmentCodeHelpCopy.help[index]}<span aria-hidden="true">↗</span>
   </a>
  </div>:<strong id={title}>{enrollmentCodeHelpCopy.title[index]}</strong>}
  <p>{enrollmentCodeHelpCopy.steps[index]}</p>
 </section>;
}
