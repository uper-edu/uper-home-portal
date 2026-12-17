import {enrollmentCopy} from './enrollmentCatalog';

export function assistanceCapacityStatus({occupied,capacity}:{occupied:number;capacity:number},lang:'zh'|'en'|'id'){
  const excess=occupied-capacity;
  if(excess<0)return;
  if(excess===0)return {tone:'warning' as const,label:enrollmentCopy(lang,['已满','Full','Penuh'])};
  return {tone:'danger' as const,label:enrollmentCopy(lang,[
    `已超员 ${excess} 人`,`${excess} over capacity`,`Melebihi kapasitas ${excess} orang`,
  ])};
}

export function enrollmentAssistancePath(id:string,lang:string){
  return '/enrollment/assist?'+new URLSearchParams({lang})+'#a='+encodeURIComponent(id);
}

export type EnrollmentAssistanceMail={
  id:string;
  state:'simulated'|'failed'|'accepted'|'queued'|'unknown'|'cancelled';
  recordedAt:string;
  language?:'zh'|'en'|'id';
};
export const canRetryEnrollmentAssistanceMail=(mail?:EnrollmentAssistanceMail)=>mail?.state==='failed';
export const enrollmentPreviewOrigin='http://localhost:3000';

export const maxAssistanceAmount=1_000_000_000;
export function validAssistanceAmount(value:unknown):value is number {
  return typeof value==='number' && Number.isSafeInteger(value) && value>0 && value<=maxAssistanceAmount;
}
