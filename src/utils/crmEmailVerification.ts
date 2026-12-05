/** An explicit provisional marker, never inferred from an old/missing email flag. */
export const emailVerificationPending=(profile:any)=>profile?.enrollmentEmailPending===true;
export function emailVerificationLabel(lang:string){return lang==='zh'?'邮箱待验证':lang==='id'?'Email belum diverifikasi':'Email verification pending';}
export const customerAwaitingEmailQualification=(profile:any)=>emailVerificationPending(profile)&&profile?.enrollmentGuestSubmission!==true;
export const customerQualifiedAt=(profile:any)=>customerAwaitingEmailQualification(profile)?null:profile?.enrollmentQualifiedAt??profile?.submittedAt??null;
