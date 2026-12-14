import type {ReceptionHelp,ReceptionMode} from './reception';
export const receptionServicePolicy='reception-sop-20261208030959';
export type ReceptionHelpCategory='knowledge_gap'|'human_requested'|'business_action'|'ai_failure'|'delivery_failure';
export type ReceptionPauseKind='human_requested'|'contact_stopped'|'ai_failure'|'delivery_failure'|'delivery_unknown'|'colleague_queue';
export type ReceptionAutomation={version:typeof receptionServicePolicy;paused?:{kind:ReceptionPauseKind;code:string;at:string;recoverOnInbound:boolean;messageId?:string};resumedAt?:string;resumedBy?:string};
export type ReceptionServiceInput={channel:string;mode?:ReceptionMode;ownerId?:string|null;control?:string;help?:ReceptionHelp;automation?:ReceptionAutomation};
export type ReceptionServiceState={state:'automatic'|'automatic_help'|'manual'|'waiting_human'|'paused';code?:string;canGenerate:boolean;canResume:boolean};
/** Project real transport and ownership facts. A display preference never overrides a pause. */
export function receptionServiceState(input:ReceptionServiceInput):ReceptionServiceState{
 if(input.ownerId||input.mode&&input.mode!=='auto')return {state:'manual',canGenerate:false,canResume:false};
 const pause=input.automation?.paused;
 if(pause)return {state:['human_requested','colleague_queue'].includes(pause.kind)?'waiting_human':'paused',code:pause.code,canGenerate:false,canResume:pause.kind!=='contact_stopped'};
 if(input.channel==='whatsapp'&&input.control&&input.control!=='ai')return {state:'paused',code:'legacy_waiting',canGenerate:false,canResume:input.control==='waiting'};
 if(input.channel==='web'&&input.help&&input.help.state!=='resolved'&&input.automation?.version!==receptionServicePolicy)return {state:'waiting_human',code:'legacy_waiting',canGenerate:false,canResume:true};
 return {state:input.help&&(input.help.state!=='resolved'||input.help.issues?.some(i=>i.status==='open'))?'automatic_help':'automatic',canGenerate:true,canResume:false};
}
export const receptionReplyDelivered=(state:string)=>['delivered','read','simulated'].includes(state);
export function receptionFailureCode(error:unknown){
 const e=error as {name?:string;message?:string};
 if(e?.name==='TimeoutError'||e?.name==='AbortError')return 'provider_timeout';
 if(e instanceof SyntaxError)return 'provider_json_invalid';
 const http=/^Provider HTTP ([1-5][0-9]{2})$/.exec(e?.message??'');if(http)return 'provider_http_'+http[1];
 if(e?.message==='model_mismatch')return 'provider_model_mismatch';
 if(['Blank provider reply','Blank provider reply after non-stream retry'].includes(e?.message??''))return 'provider_blank';
 if(['Provider response error','Claude stream error'].includes(e?.message??''))return 'provider_stream_error';
 if(e?.message?.startsWith('Provider stopped with finish_reason: '))return 'provider_finish_rejected';
 if(['whatsapp_ai_contract_invalid','whatsapp_ai_contact_invalid'].includes(e?.message??''))return e.message!;
 if(e?.message==='Answer truncated')return 'provider_truncated';
 if(e?.message==='Missing provider stream end marker')return 'provider_stream_incomplete';
 return 'provider_request_failed';
}
/** Event types are protocol facts, not guesses about a customer's natural-language intent. */
export function readWhatsAppReaction(value:unknown){
 if(!value||typeof value!=='object')return;
 const v=value as {message_id?:unknown;emoji?:unknown};
 if(typeof v.message_id!=='string'||!v.message_id||v.message_id.length>191||typeof v.emoji!=='string'||[...v.emoji].length>32)return;
 return {messageId:v.message_id,emoji:v.emoji};
}
export function receptionReactionSummary(messages:{kind?:string;provider_id?:string;data?:any;created_at?:unknown}[]){
 const latest=new Map<string,any>();
 for(const m of messages){const r=m.kind==='reaction'?m.data?.reaction:undefined;if(r&&typeof r.messageId==='string'&&typeof r.emoji==='string')latest.set(r.messageId,r);}
 return latest;
}

/** Only customer questions in the transcript actually loaded for the staff member can be covered. */
export function receptionVisibleReplyIds(messages:{id:string;direction:string;kind?:string;data?:any}[]){
 return messages.filter(m=>m.direction==='in'&&m.kind!=='reaction'&&m.data?.handling?.version===receptionServicePolicy&&['pending','deferred','resume_requested','delivery_failed'].includes(m.data.handling.state)).map(m=>m.id);
}
