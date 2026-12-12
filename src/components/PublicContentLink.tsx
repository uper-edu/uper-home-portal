import type {AnchorHTMLAttributes} from 'react';
import {publicWhatsAppContentEntryUrl} from '../utils/publicWhatsAppEntry';
import type {EnrollmentConsultationSurface} from '../utils/promotionNavigation';

/** Resolve official WhatsApp content links without changing stored CMS content or third-party contacts. */
export function PublicContentLink({href,source,language,surface,children,...props}:Omit<AnchorHTMLAttributes<HTMLAnchorElement>,'href'>&{href?:string;source:string;language:string;surface:EnrollmentConsultationSurface}){
 let safe=false;try{safe=!!href&&['http:','https:','mailto:','tel:'].includes(new URL(href,'https://uperedu.com').protocol);}catch{}
 if(!safe)return <span>{children}</span>;
 return <a {...props} href={publicWhatsAppContentEntryUrl(href!,source,language,surface)}>{children}</a>;
}
