import {assertVisitorScope,visitorScope} from './visitorScope';
import {readVisitorContact,writeVisitorContact} from './visitorContact';
import {mergeContactPrefill} from '../utils/contactPrefill';
/** Only an authenticated same-origin response for this cookie/scope can update the form cache. */
export function applyOwnedContactPrefill(owner:string,value:any){
 if(!owner||owner!==visitorScope()||value?.version!=='contact-prefill-v1'||value.available!==true||
  !Number.isFinite(value.observedAt)||typeof value.revision!=='string'||!value.contact||typeof value.contact!=='object')return;
 const previous=readVisitorContact(owner);
 if((previous?.prefillAt??0)>value.observedAt||previous?.prefillRevision===value.revision)return;
 const contact=mergeContactPrefill({},value.contact);
 if(typeof value.contact.forAnother==='boolean')contact.forAnother=value.contact.forAnother;
 writeVisitorContact(owner,{...contact,prefillAt:value.observedAt,prefillRevision:value.revision});
}
export async function refreshOwnedContactPrefill(owner:string,signal?:AbortSignal){
 assertVisitorScope(owner);
 const response=await fetch('/api/portal/contact-prefill',{cache:'no-store',headers:{'X-Visitor-Scope':owner},signal});
 assertVisitorScope(owner);if(!response.ok)throw Error('contact_prefill_unavailable');
 const data=await response.json();assertVisitorScope(owner);signal?.throwIfAborted();applyOwnedContactPrefill(owner,data);return data;
}
