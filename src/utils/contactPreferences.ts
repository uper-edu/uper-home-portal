/** Meaning is provided by the model or an explicit staff action, never keyword matching. */
export type ContactChannel='web'|'whatsapp';
export const contactScopes=['web','whatsapp','web_marketing','whatsapp_marketing','marketing','all'] as const;
export type ContactScope=typeof contactScopes[number];
/** Legacy marketing/all remain global. New local requests never widen them. */
export function contactScopeAffects(scope:ContactScope,channel:string,marketing=false){
 return scope==='all'||scope===channel||marketing&&(scope==='marketing'||scope===channel+'_marketing');
}
export function contactScopeLabel(scope:ContactScope,lang:string){
 const labels:Record<ContactScope,[string,string,string]>={web:['官网Chat主动联系','Proactive website Chat contact','Kontak proaktif Chat situs'],whatsapp:['WhatsApp主动联系','Proactive WhatsApp contact','Kontak WhatsApp proaktif'],web_marketing:['官网Chat营销联系','Website Chat marketing','Pemasaran Chat situs'],whatsapp_marketing:['WhatsApp营销联系','WhatsApp marketing','Pemasaran WhatsApp'],marketing:['所有渠道营销联系','Marketing on all channels','Pemasaran semua saluran'],all:['所有渠道主动联系','Proactive contact on all channels','Kontak proaktif semua saluran']};
 return labels[scope][lang==='zh'?0:lang==='id'?2:1];
}
export type ContactPurpose='answer'|'schedule'|'price'|'marketing';
export const contactPurposes:ContactPurpose[]=['answer','schedule','price','marketing'];
export const contactTopics=['trial','business_video','timetable','interest_check'] as const;
export type ContactTopic=typeof contactTopics[number];
export const wakeTemplates=[
 {name:'uper_trial_class_wakeup_id_01',topic:'trial'},
 {name:'customer_wake_up_call_02',topic:'business_video'},
 {name:'customer_wake_up_call_03',topic:'timetable'},
 {name:'customer_wake_up_call_04',topic:'interest_check'}
] as const;
type MarketingTemplate={name:string;language:string;category:string;status:string;adviceVerified?:boolean};
// Verification comes from the approved catalog, never from the reply payload.
function verifiedMarketingTopic(template?:MarketingTemplate):ContactTopic|undefined{
 if(template?.category!=='MARKETING'||template.status!=='APPROVED'||template.language!=='id'||template.adviceVerified!==true)return;
 return wakeTemplates.find(item=>item.name===template.name)?.topic;
}
export function renewedTemplateMatches(request?:ContactRequest,template?:MarketingTemplate){
 const topic=verifiedMarketingTopic(template);
 return !!topic&&!!readContactAdvice(request?.advice)?.topics.includes(topic);
}
export type ContactAdvice={topics:ContactTopic[];frequency:'ongoing'|'once'|'limited'};
export function readContactAdvice(value:any):ContactAdvice|undefined{
 if(!value||!['ongoing','once','limited'].includes(value.frequency)||!Array.isArray(value.topics)||
    !value.topics.length||value.topics.length>contactTopics.length||!value.topics.every((topic:unknown)=>contactTopics.includes(topic as ContactTopic)))return;
 return {topics:[...new Set<ContactTopic>(value.topics)],frequency:value.frequency};
}
export type ContactEvidence={advice?:ContactAdvice;channel:string;conversationId:string;messageId?:string;quote:string;at:string;actor:string};
export type ContactRequest=ContactEvidence&{id:string;purpose:ContactPurpose;fulfilledBy?:string;claimedBy?:string};
export type ContactPreferences={version:1;stops:Partial<Record<ContactScope,ContactEvidence>>;requests:Partial<Record<ContactPurpose,ContactRequest>>};
export type ContactDecision={advice?:ContactAdvice;stop:'none'|ContactScope;service:boolean;followup:'none'|ContactPurpose;evidence:{messageId:string;quote:string}[]};
export function contactPreferences(profile:any):ContactPreferences{
 const stored=profile?.contactPreferences;
 const value:ContactPreferences={version:1,stops:{...(stored?.version===1?stored.stops:{})},requests:{...(stored?.version===1?stored.requests:{})}};
 if(profile?.whatsappContactStoppedAt&&!value.stops.whatsapp)value.stops.whatsapp={channel:'whatsapp',conversationId:'legacy',quote:'',actor:'legacy',at:profile.whatsappContactStoppedAt};
 return value;
}
export function withThreadContactStops<T extends object>(profile:T,threadPreferences:unknown){
 const policy=contactPreferences(profile),local=contactPreferences({contactPreferences:threadPreferences});
 for(const scope of contactScopes){
  const stop=local.stops[scope],current=policy.stops[scope];
  if(stop&&(!current||Date.parse(stop.at)>Date.parse(current.at)))policy.stops[scope]=stop;
 }
 return {...profile,contactPreferences:policy};
}
export function contactStops(profile:any,channel='whatsapp',marketing=false){
 const stops=contactPreferences(profile).stops;
 return contactScopes.filter(scope=>contactScopeAffects(scope,channel,marketing)&&!!stops[scope])
  .map(scope=>({scope,evidence:stops[scope]!})).sort((a,b)=>Date.parse(b.evidence.at)-Date.parse(a.evidence.at));
}
export function contactStop(profile:any,channel='whatsapp',marketing=false){return contactStops(profile,channel,marketing)[0]?.evidence;}
/** Contact requests are purpose- and channel-bound; another channel is no authority. */
export function contactRequest(profile:any,purpose:ContactPurpose,channel:ContactChannel='whatsapp'){
 const request=contactPreferences(profile).requests[purpose];return request?.channel===channel?request:undefined;
}
export function readContactDecision(value:any,messages:{id:string;body:string}[],ids:readonly string[]):ContactDecision|undefined{
 if(!value||!['none',...contactScopes].includes(value.stop)||typeof value.service!=='boolean'||!['none',...contactPurposes].includes(value.followup)||!Array.isArray(value.evidence)||value.evidence.length>8)return;
 if((value.stop!=='none'||value.service||value.followup!=='none')&&!value.evidence.length)return;
 if(value.evidence.some((e:any)=>!e||typeof e.messageId!=='string'||typeof e.quote!=='string'||!e.quote.trim()||e.quote.length>2000||!ids.includes(e.messageId)||!messages.some(m=>m.id===e.messageId&&m.body.includes(e.quote))))return;
 if(['web','whatsapp','all'].includes(value.stop)&&(value.service||value.followup!=='none'))return;
 const advice=value.stop==='none'&&value.followup==='marketing'&&value.evidence.length===1?readContactAdvice(value.advice):undefined;
 return {...(advice?{advice}:{}),stop:value.stop,service:value.service,followup:value.followup,evidence:value.evidence.map((e:any)=>({messageId:e.messageId,quote:e.quote}))};
}
// A new request is an exception for its channel and purpose. It never deletes a stop.
// An unknown timestamp cannot prove that the request followed the restriction.
export function requestAfterStops(request:ContactRequest|undefined,stops:ReturnType<typeof contactStops>){
 return !!request&&stops.every(({scope,evidence})=>Date.parse(request.at)>Date.parse(evidence.at)&&
  !((scope==='marketing'||scope==='whatsapp_marketing')&&request.purpose==='answer'));
}
export function renewedSubscription(request:ContactRequest|undefined,stops:ReturnType<typeof contactStops>,conversationId?:string){
 return !!request&&!!stops.length&&request.purpose==='marketing'&&request.channel==='whatsapp'&&
  !!request.id&&!!conversationId&&request.conversationId===conversationId&&
  !!request.messageId&&request.actor==='ai'&&!!request.quote?.trim()&&requestAfterStops(request,stops);
}
export function templateContactBasis(profile:any,category:string,purpose:ContactPurpose,messageId?:string,openWindow=false,manualMarketing=false,conversationId?:string,template?:MarketingTemplate){
 if(!['UTILITY','MARKETING'].includes(category)||!contactPurposes.includes(purpose))return {allowed:false,reason:'template_unavailable'};
 const stops=contactStops(profile,'whatsapp',category==='MARKETING');
 const request=contactRequest(profile,purpose);
 if(manualMarketing&&category==='MARKETING'&&purpose==='marketing'&&!stops.length&&!request)
   return {allowed:true,basisId:'manual-marketing',purpose};
 // A renewed subscription lifts a stop only for the topics the customer named.
 // Changing the selected purpose or confirming a warning must never widen it.
 if(stops.length&&category==='MARKETING'){
  const subscription=contactRequest(profile,'marketing');
  if(!conversationId||!renewedSubscription(subscription,stops,conversationId))return {allowed:false,reason:'contact_stopped'};
  if(!renewedTemplateMatches(subscription,template))return {allowed:false,reason:'marketing_topic_stopped'};
  if(purpose!=='marketing')return {allowed:false,reason:'marketing_purpose_required'};
 }else if(stops.length&&!(purpose==='marketing'?renewedSubscription(request,stops,conversationId):requestAfterStops(request,stops)))return {allowed:false,reason:'contact_stopped'};
 if(request&&!request.fulfilledBy&&(!request.claimedBy||request.claimedBy===messageId))return {allowed:true,basisId:request.id,purpose};
 if(openWindow&&category==='UTILITY'&&purpose==='answer'&&!stops.length&&(!request?.claimedBy||request.fulfilledBy))
   return {allowed:true,basisId:'current-service-window',purpose};
 // An older service-contact record never grants general marketing permission.
 if(category==='UTILITY'&&purpose==='answer'&&profile?.whatsappFollowupAllowed===true)return {allowed:true,basisId:'legacy-service',purpose};
 return {allowed:false,reason:'customer_request_required'};
}
export function contactServiceReplyAllowed(profile:any,replyIds:readonly string[],returned?:{messageIds:string[];stopAt:string;at:string},channel:ContactChannel='whatsapp'){
 const stop=contactStop(profile,channel);if(!stop)return true;
 return !!returned&&returned.stopAt===stop.at&&Date.parse(returned.at)>Date.parse(stop.at)&&replyIds.some(id=>returned.messageIds.includes(id));
}
export function contactReplyRestriction(profile:unknown,replyIds:readonly string[],returned:Parameters<typeof contactServiceReplyAllowed>[2],channel:ContactChannel,messages:readonly {id:string;direction:string;data?:{handling?:{state?:string}}}[]){
 if(contactServiceReplyAllowed(profile,replyIds,returned,channel))return;
 const answered=messages.filter(message=>message.direction==='in'&&message.data?.handling?.state==='answered').map(message=>message.id);
 return contactServiceReplyAllowed(profile,answered,returned,channel)?'answered':'stopped';
}
