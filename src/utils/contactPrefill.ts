import {validContactEmail} from './contactEmail.ts';
import {parseContactPhone} from './contactPhone.ts';
export type ContactPrefillFields={fullName?:string;email?:string;whatsapp?:string;forAnother?:boolean};
export type ContactPrefillChange={fullName?:string|null;email?:string|null;whatsapp?:string|null;replace?:boolean};
/** Format and explicit field changes only. Ownership/meaning must be established by the caller. */
export function mergeContactPrefill(previous:ContactPrefillFields,change:ContactPrefillChange):ContactPrefillFields{
 const next:ContactPrefillFields=change.replace?{}:{...previous};
 for(const field of ['fullName','email','whatsapp'] as const){
  if(!Object.hasOwn(change,field))continue;
  const raw=change[field];if(raw===null){delete next[field];continue;}
  if(typeof raw!=='string')continue;
  const value=raw.trim();
  if(field==='fullName'){if(value&&value.length<=120)next.fullName=value;}
  else if(field==='email'){if(validContactEmail(value))next.email=value.toLowerCase();}
  else {const phone=parseContactPhone(value);if(phone)next.whatsapp=phone.number;}
 }
 return next;
}
/** Explicit forms have separate contact and learner names. Never take a delegate's learner name. */
export function submittedContactPrefill(input:any):ContactPrefillChange{
 if(!input||typeof input!=='object'||Array.isArray(input))return {};
 return {fullName:input.forAnother===true?input.contactName:input.fullName??input.name,
  email:input.email,whatsapp:input.whatsapp??input.phone??input.criteria?.phone};
}
