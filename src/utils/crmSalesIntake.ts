import {eligibleOwner, permittedRecord, type AccessEmployee} from './accessControl';
import {validContactEmail} from './contactEmail';
import {parseContactPhone} from './contactPhone';
import {enrollmentOpportunityLevels} from './enrollmentCatalog';
import {contactOccurrence} from './crmInteractionTimeline';

export function canCreateSalesCustomer(actor:AccessEmployee) {
  const own = {owner:actor.id};
  return eligibleOwner(actor) && ['crm.own','crm.read','crm.write','crm.followup'].every(key=>permittedRecord(actor,own,key));
}

export const intakeChannels = ['Phone Call','WhatsApp','Campus Visit','Email','Other'] as const;
export const intakeNeeds = ['goal','availability'] as const;
export type IntakeIdentity = {fullName:string;whatsapp:string;email:string};
export type IntakeTarget={leadId:string;revision:number;opportunityId:string|null;opportunityRevision:number|null};
export type IntakePreview = {status:'new'|'blocked'|'ambiguous'|'unavailable'} | {status:'existing';learnerName?:string;target:IntakeTarget;fullName:string;businessNumber:string};
export type IntakeReceipt = {operationKind:'sales.intake';customerCreated:boolean;opportunityCreated:boolean;leadId:string;businessNumber:string;logId:string|null;opportunityId:string|null};
export type SalesIntake = IntakeIdentity & {
  requestId:string;
  target?:IntakeTarget;
  sameLearner?:true;
  source:string;
  summary:string;
  needs:Partial<Record<typeof intakeNeeds[number],string>>;
  level:string;
} & ({kind:'internal'} | {
  kind:'discussed';
  channel:typeof intakeChannels[number];
  contactDirection:'sales'|'customer';
  occurrenceMode:'now'|'specified'|'unknown';
  occurredAt?:string;
});

function reject(reason:string):never {
  throw Object.assign(Error('intake_'+reason),{status:400});
}

function fields(raw:unknown, keys:readonly string[]):Record<string,unknown> {
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!keys.includes(key)))reject('invalid');
  return raw as Record<string,unknown>;
}

function line(value:unknown,limit:number) {
  if(value===undefined)return '';
  if(typeof value!=='string'||value.length>limit||/[\u0000-\u001f\u007f]/.test(value))reject('invalid');
  return value.trim();
}

const identityKeys = ['fullName','whatsapp','email'];
export function intakeLookup(raw:unknown) {
  const body=fields(raw,[...identityKeys,'level']);
  const level=line(body.level,32);
  if(level&&!enrollmentOpportunityLevels.includes(level))reject('level');
  const phone=line(body.whatsapp,40);
  const whatsapp=phone?parseContactPhone(phone)?.number:'';
  if(phone&&!whatsapp)reject('phone');
  const email=line(body.email,254).toLowerCase();
  if(!validContactEmail(email,false))reject('email');
  if(!whatsapp&&!email)reject('contact');
  return {whatsapp:whatsapp||'',email,level};
}

export function intakeIdentity(raw:unknown):IntakeIdentity {
  const body=fields(raw,identityKeys);
  const fullName=line(body.fullName,191);
  if(!fullName)reject('name');
  const {whatsapp,email}=intakeLookup(body);
  return {fullName,whatsapp,email};
}

function expectedTarget(raw:unknown):IntakeTarget|undefined{
  if(raw===undefined)return;
  const {leadId,revision,opportunityId,opportunityRevision}=fields(raw,['leadId','revision','opportunityId','opportunityRevision']);
  const validRevision=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
  if(typeof leadId!=='string'||!leadId||leadId.length>191||!validRevision(revision))reject('target');
  if(opportunityId===null&&opportunityRevision===null)return {leadId,revision,opportunityId:null,opportunityRevision:null};
  if(typeof opportunityId!=='string'||!opportunityId||opportunityId.length>36||!validRevision(opportunityRevision))reject('target');
  return {leadId,revision,opportunityId,opportunityRevision};
}

export function intakeRequestId(value:unknown) {
  if(typeof value!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value))reject('request');
  return value;
}

/** Only sales' explicit selections carry business meaning. Free text is retained as evidence. */
export function parseSalesIntake(raw:unknown,now=new Date()):SalesIntake {
  const body=fields(raw,[...identityKeys,'requestId','source','summary','level','needs','target','sameLearner','kind','channel','contactDirection','occurrenceMode','occurredAt']);
  const {fullName,whatsapp,email,kind,channel,contactDirection,occurrenceMode,occurredAt}=body;
  const target=expectedTarget(body.target);
  const {level,...contacts}=intakeLookup({whatsapp,email,level:body.level});
  const identity=target?{...contacts,fullName:''}:intakeIdentity({fullName,...contacts});
  const requestId=intakeRequestId(body.requestId);
  const source=line(body.source,200);
  const rawNeeds=fields(body.needs===undefined?{}:body.needs,intakeNeeds);
  const needs:SalesIntake['needs']={};
  for(const field of intakeNeeds){
    const value=line(rawNeeds[field],500);
    if(value)needs[field]=value;
  }
  if(target&&(source||fullName||Object.keys(needs).length))reject('target');
  const summary=body.summary===undefined?'':body.summary;
  if(typeof summary!=='string'||summary.length>2000||(!summary.trim()&&(kind==='discussed'||target||level||Object.keys(needs).length)))reject('summary');
  if(target?.opportunityId ? body.sameLearner!==true : body.sameLearner!==undefined)reject('learner');
  const common={...identity,requestId,target,source,level,needs,summary,...(target?.opportunityId?{sameLearner:true as const}:{})};
  if(kind==='internal'){
    if([channel,contactDirection,occurrenceMode,occurredAt].some(x=>x!==undefined))reject('invalid');
    return {...common,kind};
  }
  if(kind!=='discussed'||!intakeChannels.some(item=>item===channel)||
    (contactDirection!=='sales'&&contactDirection!=='customer'))reject('invalid');
  if(!['now','specified','unknown'].some(value=>value===occurrenceMode)||
    (occurrenceMode!=='specified'&&occurredAt!==undefined))reject('time');
  const contact={channel,contactDirection,occurrenceMode,...(occurredAt===undefined?{}:{occurredAt})};
  try{contactOccurrence({...contact,recordKind:'contact',connectStatus:'Connected'},now);}
  catch{reject('time');}
  return {...common,kind,...contact} as SalesIntake;
}
