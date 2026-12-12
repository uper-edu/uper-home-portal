import {validContactEmail} from '../utils/contactEmail';
import {validContactPhone} from '../utils/contactPhone';
import {readVisitorContact,writeVisitorContact,type VisitorContact} from './visitorContact';
import {mergeContactPrefill} from '../utils/contactPrefill';

export function rememberVisitorContact(owner:string,fields:VisitorContact) {
  const email=fields.email?.trim().toLowerCase();
  const whatsapp=fields.whatsapp?.trim();
  if ((!email || !validContactEmail(email))&&(!whatsapp||!validContactPhone(whatsapp))) return;
  const current=readVisitorContact(owner);
  const contact:VisitorContact=mergeContactPrefill(email&&current?.email&&email!==current.email?{}:current??{},fields);
  writeVisitorContact(owner,contact);
}
