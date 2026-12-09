import {readConsultationDecision,type ConsultationDecision} from '../../src/utils/consultationRecord.ts';
import {unifiedConsultationInstruction} from './consultationInstruction.ts';
import {parseConsultationJson} from './coursePrices.ts';
import {runChatProviderAttempts} from './chatProviderReply.ts';
import {receptionFailureCode} from '../../src/utils/receptionService.ts';
type Providers=Parameters<typeof runChatProviderAttempts>[0];
export type ConsultationRecognition={decision?:ConsultationDecision;issues:string[];model?:string;repair:'not_needed'|'recovered'|'failed'};
/** Repair only this new turn's structured record. Never regenerate a customer
 * reply, replay saved turns, guess meaning with language rules or send an event.
 * Persistence, current-source validation and acquisition remain with the caller.
 */
export async function recognizeConsultation(input:{value:unknown;messages:{id:string;text:string}[];currentMessageIds:string[];history:{role:string;content:string}[];context?:unknown;providers:Providers;request?:typeof fetch;
 onCall?:Parameters<typeof runChatProviderAttempts>[2]['call'];
 onFailure?:(failure:{provider:string;model:string;role:string;code:string;issues?:string[]})=>void;
}):Promise<ConsultationRecognition>{
 const original=readConsultationDecision(input.value,input.messages,input.currentMessageIds);
 if(original.decision)return {...original,repair:'not_needed'};
 let decision:ConsultationDecision|undefined,model:string|undefined;
 const issues=new Set(original.issues);
 await runChatProviderAttempts(input.providers,async attempt=>{
  await attempt.request('consultation_record',[{role:'system',content:unifiedConsultationInstruction+
   '\nThis call repairs only the consultation record for the designated CURRENT customer turn. Return exactly {"consultation":{...the contract above...}}. Do not write or change a customer reply. History is context, never renewed intent or permission. No keyword guesses, invented evidence, delivery claims or order actions. If intent is unclear, explicitly return uncertain with only supported facts.\n'+JSON.stringify({currentMessageIds:input.currentMessageIds,currentCustomerEvidence:input.messages.filter(m=>input.currentMessageIds.includes(m.id)),consultationContext:input.context??{}})},...input.history],2000);
  const parsed=readConsultationDecision(parseConsultationJson(attempt.content)?.consultation,input.messages,input.currentMessageIds);
  if(!parsed.decision)throw Object.assign(Error('consultation_record_invalid'),{issues:parsed.issues});
  decision=parsed.decision;model=attempt.actualModel;
 },{blankStreamRetry:async()=>{},call:(...args)=>input.onCall?.(...args),failed:async(attempt,error)=>{
  const detail={provider:attempt.provider.provider,model:attempt.actualModel,role:attempt.role,code:receptionFailureCode(error),...((error as any)?.issues?{issues:(error as any).issues as string[]}: {})};
  for(const issue of detail.issues??[])issues.add(issue);
  input.onFailure?.(detail);
 }},input.request??fetch);
 return decision?{decision,issues:[],model,repair:'recovered'}:{issues:[...issues],repair:'failed'};
}
