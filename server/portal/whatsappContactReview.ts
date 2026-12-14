import {contactStop,readContactDecision,type ContactDecision} from '../../src/utils/contactPreferences.ts';
import {receptionServiceState,type ReceptionServiceInput} from '../../src/utils/receptionService.ts';
import type {WhatsAppConsultation} from './whatsappConsultation.ts';
import type {reviewContactInstructions} from './contactUnderstanding.ts';

type Incoming={id:string;direction:string;body:string;kind:string;data?:{interactive?:unknown}};
type ReviewResult=Awaited<ReturnType<typeof reviewContactInstructions>>;
export type Review={decision?:ContactDecision;usage:NonNullable<ReviewResult['reviewUsage']>;failures:NonNullable<ReviewResult['reviewFailures']>;source:'combined'|'separate'|'fallback'|'conflict'};

// Only combine new, single text turns. Product actions, mixed/pending batches,
// staff handling and returns following a restriction keep their dedicated check.
export function canCombineReview(input:ReceptionServiceInput,profile:unknown,incoming:Incoming[],jobs:number){
 const m=incoming[0];
 return input.channel==='whatsapp'&&jobs===1&&incoming.length===1&&m.direction==='in'&&m.kind==='text'&&!!m.body?.trim()&&!m.data?.interactive&&
  !!profile&&!contactStop(profile,'whatsapp',true)&&input.control==='ai'&&input.mode==='auto'&&receptionServiceState(input).canGenerate;
}

export async function assessContact(messages:Incoming[],ids:string[],independent:()=>Promise<ReviewResult>,
 combined?:{result?:WhatsAppConsultation}):Promise<Review>{
 const inbound=messages.filter(m=>m.direction==='in'&&ids.includes(m.id));
 const result=combined?.result;
 const parsed=readContactDecision(result?.turnContact,inbound,ids);
 const base={usage:[],failures:[]};
 const stop=parsed?.stop==='whatsapp'||parsed?.stop==='all';
 if(combined&&parsed?.evidence.length&&!result?.contactConflict&&result?.stopContact===stop){
  return {...base,source:'combined',decision:parsed};
 }
 // A missing/bad control cannot be treated as permission. Validate fresh evidence
 // even on the fallback, and never clear an explicit stop on a conflicting result.
 const source=combined?'fallback':'separate';
 try{
  const checked=await independent();
  const decision=readContactDecision(checked,inbound,ids);
  const audit={usage:checked.reviewUsage??[],failures:checked.reviewFailures??[]};
  if(combined&&(result?.contactConflict||result?.stopContact||stop)&&
    decision?.stop!=='whatsapp'&&decision?.stop!=='all')return {...audit,source:'conflict'};
  return {...audit,source,decision};
 }catch(error){
  const failure=error as Partial<ReviewResult>|null;
  return {source,usage:failure?.reviewUsage??[],failures:failure?.reviewFailures??[]};
 }
}
