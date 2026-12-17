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
