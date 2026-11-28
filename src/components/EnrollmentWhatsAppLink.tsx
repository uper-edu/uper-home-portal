import {useRef,useState,type AnchorHTMLAttributes} from 'react';
import {enrollmentConsultationParameter,promotionEvidenceKeys,type EnrollmentConsultationSurface} from '../utils/promotionNavigation';
import {trackEvent} from '../utils/analytics';
import {enrollmentCopy} from '../utils/enrollmentCatalog';
import {socialProfiles} from './SocialProfileIcon';

const consultationKeys=[...promotionEvidenceKeys,enrollmentConsultationParameter];

/** Prepare context only. The learner still decides whether to send the WhatsApp message. */
export function EnrollmentWhatsAppLink({message,source,surface,language,children,...props}:
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>,'href'|'onClick'|'target'|'rel'>&{
    message:string; source:string; surface:EnrollmentConsultationSurface; language:'zh'|'en'|'id';
  }) {
  const pending=useRef(false);
  const [busy,setBusy]=useState(false);
  const href=new URL(socialProfiles.whatsapp.url);
  if(message)href.searchParams.set('text',message);

  return <a {...props} href={href.href} target="_blank" rel="noopener noreferrer" aria-busy={busy||undefined}
    onClick={async event=>{
      trackEvent('link_click',surface==='/link'?{target:'whatsapp',entry_point:'linkhub'}:{target:'enrollment_whatsapp_consultation'});
      if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      event.preventDefault();
      if(pending.current)return;
      pending.current=true;
      setBusy(true);
      const tab=window.open('about:blank','_blank');
      if(tab)tab.opener=null;
      const destination=new URL(href);
      try{
        const params=new URLSearchParams(source);
        const context=new URLSearchParams(consultationKeys.flatMap(key=>
          params.getAll(key).slice(0,4).map(value=>[key,value.slice(0,191)])));
        const response=await fetch('/api/enrollment/consultation',{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source:context.toString(),surface}),
          signal:AbortSignal.timeout(3_000),
        });
        if(response.ok){
          const code=(await response.json()).consultation?.code;
          if(typeof code==='string'&&/^[A-F0-9]{8}-[A-F0-9]{4}$/.test(code)){
            const codeLabel=enrollmentCopy(language,['咨询编号','Consultation code','Kode konsultasi']);
            destination.searchParams.set('text',[message,codeLabel+' '+code].filter(Boolean).join('\n'));
          }
        }
      }catch{
        // WhatsApp remains available when source capture is temporarily unavailable.
      }finally{
        pending.current=false;
        setBusy(false);
        if(tab?.closed)return;
        (tab??window).location.replace(destination.href);
      }
    }}>{children}</a>;
}
