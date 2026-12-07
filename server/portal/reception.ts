import {publishReceptionChange} from './receptionEvents.ts';
import {randomUUID,createHash} from 'node:crypto';
import {allowed,type Employee} from './identity.ts';
import {canClaimRecord} from '../../src/utils/accessControl.ts';
import {invalid,operation} from './trustWorkflow.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {waConversationAccess,canWhatsAppReply,whatsappReply} from './whatsappConversations.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import type {ReceptionChannel,ReceptionHelp,ReceptionMode} from '../../src/utils/reception.ts';
import {receptionResponseAccepted} from '../../src/utils/reception.ts';
export type ReceptionThread={environment:string;channel:ReceptionChannel;conversation_id:string;mode:ReceptionMode;owner_id:string|null;revision:number;data:{help?:ReceptionHelp;draft?:string;draftFor?:string;lastSeenAt?:string;reads?:Record<string,string>};created_at:Date;updated_at:Date};
export async function receptionThread(db:any,channel:ReceptionChannel,id:string,create=false,lock=false):Promise<ReceptionThread|undefined>{
  if(create)await db.query("INSERT INTO reception_threads(environment,channel,conversation_id,mode,owner_id,revision,data,created_at,updated_at) VALUES(:p1,:p2,:p3,'auto',NULL,0,:p4,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE conversation_id=conversation_id",[waEnvironment(),channel,id,{}]);
  return (await db.query('SELECT * FROM reception_threads WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3'+(lock?' FOR UPDATE':''),[waEnvironment(),channel,id])).rows[0];
}
export async function saveReception(db:any,row:ReceptionThread){
  await db.query('UPDATE reception_threads SET mode=:p4,owner_id=:p5,revision=revision+1,data=:p6,updated_at=UTC_TIMESTAMP(6) WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3',[waEnvironment(),row.channel,row.conversation_id,row.mode,row.owner_id,row.data]);row.revision++;
}
export async function receptionActivity(db:any,row:Pick<ReceptionThread,'channel'|'conversation_id'>,actor:string,kind:string,key:string,data:any={},leadId?:string|null){
  await db.query('INSERT INTO reception_activities(environment,id,event_key,channel,conversation_id,lead_id,actor,kind,data,created_at) VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,:p8,:p9,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE id=id',[waEnvironment(),randomUUID(),key,row.channel,row.conversation_id,leadId??null,actor,kind,data]);
}
export async function raiseReceptionHelp(db:any,channel:ReceptionChannel,id:string,reason:string,evidenceId:string,leadId?:string|null,now=new Date()){
  const row=(await receptionThread(db,channel,id,true,true))!;
  if(row.data.help&&row.data.help.state!=='resolved')return row;
  const cfg=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',['reception_v1:'+waEnvironment()])).rows[0]?.value??{};
  const seconds=(v:any,f:number)=>Number.isSafeInteger(v)&&v>0&&v<=86400?v:f;
  row.data.help={id:randomUUID(),reason:reason.slice(0,500),createdAt:now.toISOString(),claimSeconds:seconds(cfg.claimSeconds,60),replySeconds:seconds(channel==='web'?cfg.webReplySeconds:cfg.whatsappReplySeconds,channel==='web'?120:180),state:row.owner_id?'claimed':'waiting',...(row.owner_id?{owner:row.owner_id,claimedAt:now.toISOString()}:{})};
  await saveReception(db,row);
  await receptionActivity(db,row,'system','help.identified','help:'+row.data.help.id,{helpId:row.data.help.id,evidenceId,reason,identifiedAt:now.toISOString()},leadId);
  return row;
}
export async function receptionAccess(db:any,e:Employee,channel:ReceptionChannel,id:string,lock=false){
  if(!['web','whatsapp'].includes(channel))invalid('reception_not_found',404);
  let source:any;
  if(channel==='whatsapp')source=await waConversationAccess(db,e,id,lock);
  else{
    source=(await db.query('SELECT c.*,l.profile FROM conversations c LEFT JOIN portal_leads l ON l.id=c.lead_id WHERE c.id=:p1'+(lock?' FOR UPDATE':''),[id])).rows[0];
    if(source?.lead_id&&source.profile?.identityMergedInto)source.profile=(await canonicalIdentity(db,source.lead_id))?.profile;
    if(!source||!allowed(e,source.profile??{owner:null,team:'sales'}))invalid('reception_not_found',404);
  }
  const profile=source.profile??{owner:null,team:'sales'};
  const canReply=canWhatsAppReply(e,profile)||canClaimRecord(e,profile);
  return {source,profile,canReply,row:await receptionThread(db,channel,id,false,lock)};
}
export async function receptionAction(db:any,e:Employee,channel:ReceptionChannel,id:string,body:any){
  const access=await receptionAccess(db,e,channel,id,true);
  const row=access.row??(await receptionThread(db,channel,id,true,true))!;
  return operation(db,e.id,body,{leadId:access.source.lead_id??'visitor:'+id,kind:'reception.action:'+channel+':'+id,authorize:async()=>{await receptionAccess(db,e,channel,id);}},async()=>{
    if(!access.canReply)invalid('reception_forbidden',403);
    if(body.revision!==row.revision)invalid('reception_changed',409);
    const help=row.data.help,active=help&&help.state!=='resolved';
    if(body.action==='claim'&&row.owner_id===e.id&&row.mode===(body.mode==='manual'?'manual':'assist'))return {revision:row.revision};
    if(body.action==='claim'){
      if(row.owner_id&&row.owner_id!==e.id)invalid('reception_already_taken',409);
      row.owner_id=e.id;row.mode=body.mode==='manual'?'manual':'assist';
      if(active){await receptionEscalate(db,row);help.owner=e.id;help.claimedAt??=new Date().toISOString();help.state=help.firstReplyAt?'replied':'claimed';}
    }else if(body.action==='mode'){
      if(row.owner_id!==e.id)invalid('reception_claim_required',409);
      if(!['auto','manual','assist'].includes(body.mode))invalid('reception_mode_invalid');
      if(body.mode==='auto'&&active)invalid('reception_resolve_first',409);
      row.mode=body.mode;if(body.mode==='auto')row.owner_id=null;
    }else if(body.action==='release'){
      if(row.owner_id!==e.id)invalid('reception_claim_required',409);
      row.owner_id=null;row.mode='auto';if(active){help.state='waiting';delete help.owner;}
    }else if(body.action==='resolve'){
      if(row.owner_id!==e.id||!active)invalid('reception_claim_required',409);
      if(typeof body.conclusion!=='string'||!body.conclusion.trim()||body.conclusion.length>1000||!['resolved','unreachable','followup'].includes(body.outcome))invalid('reception_conclusion_required');
      if(body.outcome==='resolved'&&!help.firstReplyAt)invalid('reception_reply_required',409);
      Object.assign(help,{state:'resolved',resolvedAt:new Date().toISOString(),conclusion:body.conclusion.trim(),outcome:body.outcome});row.owner_id=null;row.mode='auto';
    }else if(body.action==='finish'){
      if(row.owner_id!==e.id)invalid('reception_claim_required',409);
      if(active){
        // A completed staff handoff is not a claim that the customer's issue was resolved.
        const response=help.response;
        const evidence=channel==='web'?
          (await db.query("SELECT m.id FROM messages m JOIN reception_activities a ON a.environment=:p1 AND a.channel='web' AND a.conversation_id=m.conversation_id AND a.kind='message.submitted' AND a.data->>'$.messageId'=m.id AND a.data->>'$.helpId'=:p3 WHERE m.conversation_id=:p2 AND (:p4 IS NULL OR m.id=:p4) AND m.status='completed' AND m.metadata->>'$.humanService'='true' ORDER BY m.created_at DESC LIMIT 1",[waEnvironment(),id,help.id,response?.messageId??null])).rows[0]:
          (await db.query("SELECT m.id,m.state FROM whatsapp_messages m JOIN reception_activities a ON a.environment=m.environment AND a.channel='whatsapp' AND a.conversation_id=m.conversation_id AND a.kind='message.submitted' AND a.data->>'$.messageId'=m.id AND a.data->>'$.helpId'=:p3 WHERE m.environment=:p1 AND m.conversation_id=:p2 AND (:p4 IS NULL OR m.id=:p4) AND m.direction='out' AND m.actor NOT IN ('ai','service','system') ORDER BY m.created_at DESC,m.id DESC LIMIT 1",[waEnvironment(),id,help.id,response?.messageId??null])).rows[0];
        if(!evidence||response&&!receptionResponseAccepted(response.state)||!response&&!help.firstReplyAt||channel==='whatsapp'&&!receptionResponseAccepted(evidence.state))invalid('reception_reply_pending',409);
        Object.assign(help,{state:'resolved',resolvedAt:new Date().toISOString(),outcome:'handled'});
      }
      row.owner_id=null;row.mode='auto';
    }else invalid('reception_action_invalid');
    // Keep transport control and claim atomic. A manager cannot silently steal another employee's request.
    if(channel==='whatsapp'){
      const control=row.owner_id?'human':active&&!['resolve','finish'].includes(body.action)?'waiting':'ai';
      await db.query('UPDATE whatsapp_conversations SET control=:p3,owner_id=:p4,revision=revision+1 WHERE environment=:p1 AND id=:p2',[waEnvironment(),id,control,row.owner_id]);
      await db.query("UPDATE whatsapp_messages SET state='cancelled' WHERE environment=:p1 AND conversation_id=:p2 AND actor='ai' AND state='pending'",[waEnvironment(),id]);
    }
    await saveReception(db,row);
    await receptionActivity(db,row,e.id,'help.'+body.action,'op:'+e.id+':'+body.requestId,{helpId:help?.id,mode:row.mode,outcome:body.action==='finish'?'handled':body.outcome,conclusion:body.conclusion,...(body.action==='finish'&&help?.response?{messageId:help.response.messageId,responseState:help.response.state,simulation:help.response.state==='simulated'}:{})},access.source.lead_id);
    return {revision:row.revision};
  });
}
export async function markReceptionDelivery(db:any,channel:ReceptionChannel,id:string,messageId:string,actor:string,state:string,now=new Date()){
  if(['ai','service','system'].includes(actor))return;
  const row=await receptionThread(db,channel,id,false,true);if(!row)return;
  let appliesToHelp=false;
  if(row.data.help&&row.data.help.state!=='resolved'){
    const origin=(await db.query("SELECT data FROM reception_activities WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3 AND kind='message.submitted' AND data->>'$.messageId'=:p4 LIMIT 1",[waEnvironment(),channel,id,messageId])).rows[0];
    const legacy=origin?undefined:channel==='web'?
      (await db.query("SELECT created_at FROM messages WHERE conversation_id=:p1 AND id=:p2 AND metadata->>'$.humanService'='true'",[id,messageId])).rows[0]:
      (await db.query("SELECT created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3 AND direction='out' AND actor=:p4",[waEnvironment(),id,messageId,actor])).rows[0];
    appliesToHelp=origin?.data.helpId===row.data.help.id||!!legacy&&(crmInstant(legacy.created_at)?.getTime()??0)>=(crmInstant(row.data.help.createdAt)?.getTime()??Infinity);
    if(appliesToHelp&&(!row.data.help.response||row.data.help.response.messageId===messageId)){
      const prior=row.data.help.response;
      row.data.help.response={messageId,actor,state,at:prior&&receptionResponseAccepted(prior.state)&&receptionResponseAccepted(state)?prior.at:now.toISOString()};
      row.data.help.state=receptionResponseAccepted(state)?'replied':row.owner_id?'claimed':'waiting';
      await saveReception(db,row);
    }
  }
  await receptionActivity(db,row,actor,'message.'+state,'message:'+messageId+':'+state,{messageId,helpId:appliesToHelp?row.data.help?.id:undefined,simulation:state==='simulated'});
  // Simulated sends are never represented as actual customer delivery.
  if(!appliesToHelp||!['delivered','read'].includes(state)||!row.data.help||row.data.help.state==='resolved'||row.data.help.firstReplyAt)return;
  Object.assign(row.data.help,{firstReplyAt:now.toISOString(),firstReplyActor:actor,state:'replied'});await saveReception(db,row);
}
export async function receptionReply(db:any,e:Employee,channel:ReceptionChannel,id:string,body:any){
  const a=await receptionAccess(db,e,channel,id,true),row=a.row??(await receptionThread(db,channel,id,true,true))!;
  if(channel==='whatsapp')return operation(db,e.id,body,{leadId:a.source.lead_id,kind:'reception.reply:'+channel+':'+id,authorize:async()=>{await receptionAccess(db,e,channel,id);}},async()=>{
    if(!a.canReply)invalid('reception_forbidden',403);
    if(body.revision!==row.revision)invalid('reception_changed',409);
    if(body.kind!=='note'&&(row.owner_id!==e.id||row.mode==='auto'))invalid('reception_claim_required',409);
    const result=await whatsappReply(db,e,id,{...body,requestId:'reception:'+createHash('sha256').update(String(body.requestId)+':'+id).digest('hex'),revision:a.source.revision});
    await receptionActivity(db,row,e.id,body.kind==='note'?'note.saved':'message.submitted','submit:'+result.messageId,{messageId:result.messageId,helpId:row.data.help?.id,employeeName:e.displayName??e.id,replyMode:row.mode,aiDraftAvailable:!!row.data.draft},a.source.lead_id);
    if(body.kind!=='note'){row.data.draft='';delete row.data.draftFor;if(row.data.help&&row.data.help.state!=='resolved')row.data.help.response={messageId:result.messageId,actor:e.id,state:'pending',at:new Date().toISOString()};await saveReception(db,row);}
    return result;
  });
  return operation(db,e.id,body,{leadId:a.source.lead_id??'visitor:'+id,kind:'reception.reply:'+channel+':'+id,authorize:async()=>{await receptionAccess(db,e,channel,id);}},async()=>{
    if(!a.canReply)invalid('reception_forbidden',403);
    if(body.revision!==row.revision)invalid('reception_changed',409);
    if(body.kind!=='note'&&(row.owner_id!==e.id||row.mode==='auto'))invalid('reception_claim_required',409);
    if(typeof body.text!=='string'||!body.text.trim()||body.text.length>4000)invalid('reception_text_required');
    const mid=randomUUID();
    if(body.kind!=='note'){
      await db.query("INSERT INTO messages(id,conversation_id,request_id,role,content,status,metadata) VALUES(:p1,:p2,:p3,'assistant',:p4,'completed',:p5)",[mid,id,'human:'+body.requestId,body.text.trim(),{humanService:true}]);
      await db.query('UPDATE conversations SET updated_at=UTC_TIMESTAMP(6) WHERE id=:p1',[id]);
    }
    await receptionActivity(db,row,e.id,body.kind==='note'?'note.saved':'message.submitted','submit:'+mid,{messageId:mid,helpId:row.data.help?.id,employeeName:e.displayName??e.id,replyMode:row.mode,aiDraftAvailable:!!row.data.draft,...(body.kind==='note'?{text:body.text.trim()}:{})},a.source.lead_id);
    if(body.kind!=='note'){row.data.draft='';delete row.data.draftFor;if(row.data.help&&row.data.help.state!=='resolved'){row.data.help.response={messageId:mid,actor:e.id,state:'saved',at:new Date().toISOString()};row.data.help.state='replied';}await saveReception(db,row);}
    return {messageId:mid};
  });
}
export async function receptionVisitorSeen(db:any,id:string,receivedRequests:string[]=[]){
  const row=await receptionThread(db,'web',id,false,true);if(!row)return;
  row.data.lastSeenAt=new Date().toISOString();
  await db.query('UPDATE reception_threads SET data=:p4 WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3',[waEnvironment(),'web',id,row.data]);
  const pending=(await db.query("SELECT a.actor,a.data FROM reception_activities a WHERE a.environment=:p1 AND a.channel='web' AND a.conversation_id=:p2 AND a.kind='message.submitted' AND EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=:p2 AND m.id=a.data->>'$.messageId' AND JSON_CONTAINS(:p3,JSON_QUOTE(m.request_id))) AND NOT EXISTS(SELECT 1 FROM reception_activities d WHERE d.environment=a.environment AND d.event_key=CONCAT('message:',a.data->>'$.messageId',':delivered'))",[waEnvironment(),id,JSON.stringify(receivedRequests)])).rows;
  for(const m of pending)await markReceptionDelivery(db,'web',id,m.data.messageId,m.actor,'delivered');
}
export async function storeReceptionDraft(db:any,channel:ReceptionChannel,id:string,text:string,evidence:string){
  const row=await receptionThread(db,channel,id,true,true);
  if(!row||row.mode==='auto'||!row.owner_id)return false;
  row.data.draft=text;row.data.draftFor=evidence;await saveReception(db,row);
  const hash=createHash('sha256').update(text).digest('hex').slice(0,24);await receptionActivity(db,row,'ai','reply.drafted','draft:'+createHash('sha256').update(channel+':'+id+':'+evidence+':'+hash).digest('hex'),{text,evidenceId:evidence,mode:row.mode});return true;
}
export async function receptionEscalate(db:any,row:ReceptionThread,now=new Date()){
  const h=row.data.help;if(!h||h.state!=='waiting'||h.escalated||now.getTime()-(crmInstant(h.createdAt)?.getTime()??now.getTime())<h.claimSeconds*1000)return;
  h.escalated=true;await saveReception(db,row);await receptionActivity(db,row,'system','help.overdue','overdue:'+h.id,{helpId:h.id});
}

export async function maintainReceptionHelp(transaction:<T>(work:(db:any)=>Promise<T>)=>Promise<T>){
  const changes=await transaction(async db=>{const rows=(await db.query("SELECT * FROM reception_threads WHERE environment=:p1 AND data->>'$.help.state'='waiting' AND COALESCE(data->>'$.help.escalated','false')<>'true' ORDER BY channel,conversation_id FOR UPDATE",[waEnvironment()])).rows,changed:any[]=[];for(const row of rows){const before=row.revision;await receptionEscalate(db,row);if(row.revision!==before)changed.push(row);}return changed;});
  for(const row of changes)publishReceptionChange(row.channel,row.conversation_id);
}
