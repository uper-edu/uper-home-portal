import {readContactDecision,type ContactDecision} from './contactPreferences';
/** Shared website/WhatsApp business evidence. This module never interprets free text.
 * The model supplies meaning; the application checks types, provenance and changes.
 */
export const consultationDecisionVersion='consultation-v3' as const;
export const consultationFactFields=['level','format','schedule','budget','start','goal','concern'] as const;
export const consultationOfferKinds=['comparison','class_watch','answer','summary','newsletter'] as const;
export type ConsultationFactField=typeof consultationFactFields[number];
export type ConsultationOfferKind=typeof consultationOfferKinds[number];
export type ConsultationEvidence={messageId:string;quote:string};
export type ConsultationSubject='contact'|'another_learner'|'uncertain';
export type ConsultationQualification='qualified'|'not_qualified'|'withdrawn'|'uncertain';
export type ConsultationFact={field:ConsultationFactField;value:unknown;operation:'set'|'add'|'remove'|'clear';certainty:'stated'|'recommended'|'uncertain';evidence:ConsultationEvidence};
export type ConsultationDecision={
 version:typeof consultationDecisionVersion;
 qualification:ConsultationQualification;subject:ConsultationSubject;
 subjectChanged:boolean;summary:string;evidence:ConsultationEvidence[];facts:ConsultationFact[];
 nextAction:'continue'|'compare'|'confirm_answer'|'watch_schedule'|'send_summary'|'wait_return'|'respect_stop';
 contact?:{owner:'contact';fullName?:string|null;email?:string|null;whatsapp?:string|null;replace?:boolean;evidence:ConsultationEvidence};
 offer?:{kind:ConsultationOfferKind;reason:string;evidence:ConsultationEvidence;classIds:string[];classReference?:'previous_pair';existingOfferId?:string;requested:boolean;deliveryChannel?:'email'|'current'};
 contactControl?:ContactDecision;
 contactInvitation:'none'|'declined'|'stopped'|'requested';
 communication?:{language:'en'|'id'|'zh'|null;explicit:boolean;evidence:ConsultationEvidence};
};
export type ConsultationMessageEvidence={id:string;text:string};
export function groundRequestedComparison(decision:ConsultationDecision|undefined,shownTogether:readonly string[]){
 const offer=decision?.offer;
 if(!decision||decision.subjectChanged||offer?.kind!=='comparison'||offer.classReference!=='previous_pair'||!offer.requested||offer.existingOfferId||offer.classIds.length||shownTogether.length!==2||new Set(shownTogether).size!==2)return decision;
 const {classReference:_classReference,...groundedOffer}=offer;
 return {...decision,offer:{...groundedOffer,classIds:[...shownTogether]}};
}
const object=(v:unknown):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max=1000):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=max;
const strings=(v:unknown,max=12):v is string[]=>Array.isArray(v)&&v.length<=max&&v.every(x=>text(x,191));
const oneOf=<T extends string>(v:unknown,values:readonly T[]):v is T=>typeof v==='string'&&values.includes(v as T);
const ownKeys=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).every(k=>keys.includes(k));
export function consultationEvidence(value:unknown,messages:ConsultationMessageEvidence[],currentIds:readonly string[]):value is ConsultationEvidence{
 if(!object(value)||!ownKeys(value,['messageId','quote'])||!text(value.messageId,191)||!text(value.quote,2000)||!currentIds.includes(value.messageId))return false;
 return messages.some(m=>m.id===value.messageId&&m.text.includes(value.quote));
}
export function validConsultationFactValue(field:ConsultationFactField,value:unknown):boolean{
 if(field==='level')return strings(value,9)&&value.length>0&&value.every(v=>/^HSK [1-9]$/.test(v));
 if(field==='format')return strings(value,3)&&value.length>0&&value.every(v=>['standard','small','one-on-one'].includes(v));
 if(field==='start')return text(value,400);
 if(field==='goal'||field==='concern')return strings(value,12)&&value.length>0&&value.every(v=>v.length<=400);
 if(field==='budget')return object(value)&&ownKeys(value,['minimum','maximum','currency','unit'])&&
  oneOf(value.unit,['course','month','lesson','unspecified'])&&typeof value.currency==='string'&&/^[A-Z]{3}$/.test(value.currency)&&
  (value.minimum!==undefined||value.maximum!==undefined)&&[value.minimum,value.maximum].every(v=>v===undefined||typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=1_000_000_000)&&
  !(typeof value.minimum==='number'&&typeof value.maximum==='number'&&value.minimum>value.maximum);
 if(field==='schedule'){
  if(!object(value)||!ownKeys(value,['days','periods','earliest','latestEnd','timeZone','description']))return false;
  if(!Object.keys(value).length)return false;
  if(value.days!==undefined&&(!Array.isArray(value.days)||!value.days.length||value.days.length>7||value.days.some((n:unknown)=>!Number.isInteger(n)||Number(n)<1||Number(n)>7)))return false;
  if(value.periods!==undefined&&(!strings(value.periods,5)||!value.periods.length||!value.periods.every((p:string)=>['weekday','weekend','morning','afternoon','evening'].includes(p))))return false;
  for(const key of ['earliest','latestEnd'])if(value[key]!==undefined&&(typeof value[key]!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value[key])))return false;
  if(value.description!==undefined&&!text(value.description,400))return false;
  if(value.timeZone!==undefined){if(!text(value.timeZone,100))return false;try{new Intl.DateTimeFormat('en',{timeZone:value.timeZone});}catch{return false;}}
  return true;
 }
 return false;
}
/** Invalid evidence cannot create a fact. Field codes only: never echo a prompt or contact. */
export function readConsultationDecision(value:unknown,messages:ConsultationMessageEvidence[],currentIds:readonly string[]):{decision?:ConsultationDecision;issues:string[]}{
 const issues:string[]=[];
 if(!object(value))return {issues:['consultation_missing']};
 const check=(ok:boolean,code:string)=>{if(!ok)issues.push(code);};
 check(value.version===consultationDecisionVersion,'consultation_version');
 check(oneOf(value.qualification,['qualified','not_qualified','withdrawn','uncertain']),'consultation_qualification');
 check(oneOf(value.subject,['contact','another_learner','uncertain']),'consultation_subject');
 check(typeof value.subjectChanged==='boolean','consultation_subject_change');
 check(typeof value.summary==='string'&&value.summary.length<=600,'consultation_summary');
 check(oneOf(value.nextAction,['continue','compare','confirm_answer','watch_schedule','send_summary','wait_return','respect_stop']),'consultation_next_action');
 check(oneOf(value.contactInvitation,['none','declined','stopped','requested']),'consultation_contact_invitation');
 check(Array.isArray(value.evidence)&&value.evidence.length<=8&&value.evidence.every((e:unknown)=>consultationEvidence(e,messages,currentIds)),'consultation_evidence');
 if(value.qualification==='qualified'||value.qualification==='withdrawn')check(Array.isArray(value.evidence)&&value.evidence.length>0,'consultation_qualification_evidence');
 check(Array.isArray(value.facts)&&value.facts.length<=24,'consultation_facts');
 if(Array.isArray(value.facts))for(const f of value.facts){
  const valid=object(f)&&oneOf(f.field,consultationFactFields)&&oneOf(f.operation,['set','add','remove','clear'])&&
   oneOf(f.certainty,['stated','recommended','uncertain'])&&consultationEvidence(f.evidence,messages,currentIds)&&
   (f.operation==='clear'?f.value===null:validConsultationFactValue(f.field,f.value));
  check(!!valid,'consultation_fact');
  if(valid&&['add','remove'].includes(f.operation))check(Array.isArray(f.value),'consultation_fact_operation');
 }
 if(value.contactControl!==undefined)check(!!readContactDecision(value.contactControl,messages.map(m=>({id:m.id,body:m.text})),currentIds),'consultation_contact_control');
 if(value.communication!==undefined){
  const c=value.communication;
  check(object(c)&&ownKeys(c,['language','explicit','evidence'])&&(c.language===null||oneOf(c.language,['en','id','zh']))&&typeof c.explicit==='boolean'&&consultationEvidence(c.evidence,messages,currentIds)&&
   (c.language!=='zh'||c.explicit===true)&&(c.language!==null||c.explicit===true),'consultation_communication');
 }
 if(value.contact!==undefined){
  check(object(value.contact)&&ownKeys(value.contact,['fullName','email','whatsapp','replace','evidence','owner'])&&value.contact.owner==='contact'&&
   consultationEvidence(value.contact.evidence,messages,currentIds),'consultation_contact');
  if(object(value.contact)){
   check(value.contact.fullName!==undefined||value.contact.email!==undefined||value.contact.whatsapp!==undefined||value.contact.replace===true,'consultation_contact_empty');
   check(value.contact.replace===undefined||typeof value.contact.replace==='boolean','consultation_contact_replace');
   if(value.contact.fullName!==undefined&&value.contact.fullName!==null)check(text(value.contact.fullName,120),'consultation_contact_name');
   if(value.contact.email!==undefined&&value.contact.email!==null)check(text(value.contact.email,191)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.contact.email),'consultation_email');
   if(value.contact.whatsapp!==undefined&&value.contact.whatsapp!==null)check(text(value.contact.whatsapp,40)&&/^\+?[0-9 ()-]{8,40}$/.test(value.contact.whatsapp),'consultation_phone');
   // A contact field must actually occur in its quoted evidence, not elsewhere in history.
   for(const field of ['fullName','email','whatsapp'])if(typeof value.contact[field]==='string')check(typeof value.contact.evidence?.quote==='string'&&value.contact.evidence.quote.includes(value.contact[field]),'consultation_contact_quote');
  }
 }
 if(value.offer!==undefined){
  const o=value.offer;
  check(object(o)&&ownKeys(o,['kind','reason','evidence','classIds','classReference','existingOfferId','requested','deliveryChannel'])&&oneOf(o.kind,consultationOfferKinds)&&
   text(o.reason,400)&&consultationEvidence(o.evidence,messages,currentIds)&&strings(o.classIds,10)&&typeof o.requested==='boolean'&&
   (o.classReference===undefined||o.classReference==='previous_pair'&&o.kind==='comparison'&&o.requested&&o.classIds.length===0&&!o.existingOfferId)&&
   (o.existingOfferId===undefined||text(o.existingOfferId,191))&&(o.deliveryChannel===undefined||oneOf(o.deliveryChannel,['email','current'])),'consultation_offer');
 }
 if(issues.length)return {issues:[...new Set(issues)]};
 // Keep the quoted spelling through both channel and persistence validation.
 // Identity comparisons and explicit service recipients normalize separately.
 const contact=value.contact?{owner:'contact' as const,...Object.fromEntries(['fullName','email','whatsapp'].filter(k=>Object.hasOwn(value.contact,k)).map(k=>[k,value.contact[k]===null?null:value.contact[k].trim()])),...(value.contact.replace!==undefined?{replace:value.contact.replace}:{}),evidence:value.contact.evidence}:undefined;
 return {issues:[],decision:{...(value.contactControl?{contactControl:readContactDecision(value.contactControl,messages.map(m=>({id:m.id,body:m.text})),currentIds)}:{}),version:consultationDecisionVersion,qualification:value.qualification,subject:value.subject,subjectChanged:value.subjectChanged,
  summary:value.summary.trim(),evidence:value.evidence,facts:value.facts,nextAction:value.nextAction,contactInvitation:value.contactInvitation,
  ...(contact?{contact}:{}),...(value.communication?{communication:value.communication}:{}),...(value.offer?{offer:value.offer}:{})}};
}
export type ConsultationFactRecord={fact:ConsultationFact;inputValue?:unknown;observedAt:string;subject:ConsultationSubject};
export type ConsultationFacts={current:Partial<Record<ConsultationFactField,ConsultationFactRecord>>;recommendations:Partial<Record<ConsultationFactField,ConsultationFactRecord>>;history:ConsultationFactRecord[]};
export function emptyConsultationFacts():ConsultationFacts{return {current:{},recommendations:{},history:[]};}
/** Apply explicit operations only. Omission never withdraws a previous customer fact. */
export function mergeConsultationFacts(previous:ConsultationFacts|undefined,decision:ConsultationDecision,observedAt:string):ConsultationFacts{
 const result=structuredClone(previous??emptyConsultationFacts());
 if(!Number.isFinite(Date.parse(observedAt)))throw Error('consultation_observation_time_invalid');
 if(decision.subjectChanged){
  if([...Object.values(result.current),...Object.values(result.recommendations)].some(r=>r&&Date.parse(r.observedAt)>Date.parse(observedAt)))return result;
  result.current={};result.recommendations={};
 }
 for(const fact of decision.facts){
  if(fact.certainty==='uncertain')continue;
  if(result.history.some(r=>r.fact.field===fact.field&&r.fact.evidence.messageId===fact.evidence.messageId&&
   JSON.stringify({...r.fact,value:Object.hasOwn(r,'inputValue')?r.inputValue:r.fact.value})===JSON.stringify(fact)))continue;
  const target=fact.certainty==='recommended'?result.recommendations:result.current;
  const prior=target[fact.field];
  if(prior&&Date.parse(prior.observedAt)>Date.parse(observedAt))continue;
  if(prior&&prior.fact.evidence.messageId===fact.evidence.messageId&&JSON.stringify(prior.fact)===JSON.stringify(fact))continue;
  let value=fact.value;
  if(fact.operation==='add'||fact.operation==='remove'){
   if(prior&&!Array.isArray(prior.fact.value))continue;
   const base=Array.isArray(prior?.fact.value)?prior.fact.value:[];
   value=fact.operation==='add'?[...new Set([...base,...fact.value as string[]])]:base.filter(v=>!(fact.value as string[]).includes(v));
  }
  const record={fact:{...fact,value},inputValue:fact.value,observedAt,subject:decision.subject};
  result.history.push(record);
  if(fact.operation==='clear'||Array.isArray(value)&&!value.length)delete target[fact.field];else target[fact.field]=record;
 }
 return result;
}
