import {learnerAction,paymentPath} from '../../src/utils/learnerAction.ts';
import {learnerSalesUrl,type LearnerSalesLink} from '../../src/utils/promotionNavigation.ts';
import {readWhatsAppInteractive,whatsAppLanguage,type WhatsAppLanguage} from '../../src/utils/whatsappInteractive.ts';
import {createWhatsAppBrowseContext,waContextHash} from './whatsappEnrollment.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {invalid} from './trustWorkflow.ts';

export async function prepareLearnerLinks(db:any,channel:'web'|'whatsapp',access:any,employee:{id:string;displayName?:string}){
  const {receptionSalesLink}=await import('./enrollmentAttribution.ts');
  const {readReceptionCustomerProgress}=await import('./enrollmentCrm.ts');
  const link=await receptionSalesLink(db,channel,access.source,employee);
  if(!link)invalid('reception_link_unavailable',409);
  const customerId=access.source.lead_id&&(access.profile.id??access.source.lead_id);
  const progress=customerId?await readReceptionCustomerProgress(db,{...access.profile,id:customerId}):null;
  const payments=progress?.records.filter(record=>record.kind==='order'&&['awaiting_payment','partial'].includes(record.state)&&
    !record.pendingProof&&!record.paymentPaused&&!record.classCancelled&&Number(record.price)>Number(record.received))
    .map(record=>({id:record.id,level:record.class?.level,balance:record.state==='partial'}))??[];
  const recent=channel==='whatsapp'?(await db.query(`SELECT data->>'$.language' AS language FROM whatsapp_messages
    WHERE environment=:p1 AND conversation_id=:p2 AND direction='out' AND data->>'$.language' IN ('zh','en','id')
    ORDER BY created_at DESC,id DESC LIMIT 1`,[waEnvironment(),access.source.id])).rows[0]:null;
  const language=whatsAppLanguage(recent?.language??new URLSearchParams(link.query).get('lang')??'id');
  return {...link,payments,language};
}

export function learnerButton(link:LearnerSalesLink & {payments:{id:string;balance:boolean}[];language:WhatsAppLanguage},
  path:unknown,text:string,conversation:any,messageId:string,origin:string,now:Date){
  if(typeof path!=='string'||!origin)invalid('reception_link_unavailable',409);
  const action=learnerAction(path,link.language);
  const payment=path.split('?')[0]==='/enrollment/payment';
  if(!action||action.text!==text||(payment?!link.payments.some(order=>paymentPath(order)===path):path.includes('?')))
    invalid('reception_link_unavailable',409);
  const browse=createWhatsAppBrowseContext(conversation,messageId,{},link.language,origin,now);
  const url=new URL(learnerSalesUrl(origin,path,link));
  url.searchParams.set('lang',link.language);
  url.searchParams.set('wa_context',new URL(browse.url).searchParams.get('wa_context')!);
  const interactive=readWhatsAppInteractive({type:'cta_url',body:{text},action:{name:'cta_url',parameters:{display_text:action.label,url:url.href}}});
  if(!interactive)invalid('reception_link_unavailable',409);
  return {interactive,language:link.language,learnerPath:path,enrollmentBrowseContext:{...browse.context,destinationHash:waContextHash(url.href)}};
}
