import {promotionEvidenceKeys,enrollmentConsultationParameter,enrollmentSalesReferenceParameter} from './promotionNavigation.ts';

/** Conversation metadata keeps business source evidence, never browser/click matching identifiers. */
export function chatLandingPage(page:unknown):string {
  if(typeof page!=='string'||!page.startsWith('/')||page.startsWith('//'))return '';
  let url:URL;
  try{url=new URL(page.slice(0,8192),'https://portal.invalid');}catch{return '';}
  if(url.origin!=='https://portal.invalid')return '';
  const params=new URLSearchParams();
  const keys=[...promotionEvidenceKeys,'c',enrollmentConsultationParameter,enrollmentSalesReferenceParameter];
  let count=0;
  for(const key of keys)for(const value of url.searchParams.getAll(key)){
    if(count++>=24)break;
    params.append(key,value.slice(0,191));
  }
  return url.pathname.slice(0,300)+(params.size?'?'+params.toString():'');
}
