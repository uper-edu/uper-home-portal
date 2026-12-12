import {useRef,useState,type AnchorHTMLAttributes} from 'react';
import {enrollmentConsultationParameter,promotionEvidenceKeys,type EnrollmentConsultationSurface} from '../utils/promotionNavigation';
import {trackEvent} from '../utils/analytics';
import {publicWhatsAppEntryUrl,whatsAppReturnContext} from '../utils/publicWhatsAppEntry';
import {marketingHeaders,settleMarketingCapture} from '../services/metaMarketing';

const consultationKeys=[...promotionEvidenceKeys,enrollmentConsultationParameter];

/** Prepare context only. The learner still decides whether to send the WhatsApp message. */
export function EnrollmentWhatsAppLink({message,source,surface,language,orderId,children,...props}:
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>,'href'|'onClick'|'target'|'rel'>&{
    message:string; source:string; surface:EnrollmentConsultationSurface; language:'zh'|'en'|'id'; orderId?:string;
  }) {
  const pending=useRef(false);
  const [busy,setBusy]=useState(false);
  const href=publicWhatsAppEntryUrl(message,source,surface,language,orderId);

  return <a {...props} href={href} target="_blank" rel="noopener noreferrer" aria-busy={busy||undefined}
    onClick={async event=>{
      trackEvent('link_click',surface==='/link'?{target:'whatsapp',entry_point:'linkhub'}:{target:'enrollment_whatsapp_consultation'});
      if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      event.preventDefault();
      if(pending.current)return;
      pending.current=true;
      setBusy(true);
      const tab=window.open('about:blank','_blank');
      if(tab)tab.opener=null;
      let destination=href;
      try{
        await settleMarketingCapture();
        const params=new URLSearchParams(source);
        const context=new URLSearchParams(consultationKeys.flatMap(key=>
          params.getAll(key).slice(0,4).map(value=>[key,value.slice(0,191)])));
        const response=await fetch('/api/enrollment/consultation',{
          method:'POST',headers:{'Content-Type':'application/json',...marketingHeaders()},body:JSON.stringify({source:context.toString(),surface,message,language,orderId,...(whatsAppReturnContext(source)!==undefined?{returnContext:whatsAppReturnContext(source)}:{})}),
          signal:AbortSignal.timeout(3_000),
        });
        if(response.ok){
          const data=await response.json();
          const target=new URL(data.href);
          if(target.origin==='https://wa.me'&&/^\/\d{6,20}$/.test(target.pathname))destination=target.href;
        }
      }catch{
        // WhatsApp remains available when source capture is temporarily unavailable.
      }finally{
        pending.current=false;
        setBusy(false);
        if(tab?.closed)return;
        (tab??window).location.replace(destination);
      }
    }}>{children}</a>;
}
