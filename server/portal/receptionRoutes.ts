import {projectReceptionHelp,receptionLegacyEvidence,receptionQueueFacts} from './receptionWork.ts';
import {compareReceptionWork,receptionWork} from '../../src/utils/receptionWork.ts';
import {receptionServiceState,receptionServicePolicy} from '../../src/utils/receptionService.ts';
import {pendingReceptionMessages,webReceptionContinuation} from './receptionPending.ts';
import {whatsAppPublicSource,whatsAppMessageProjection} from './whatsappAttribution.ts';
import {readReceptionCustomerProgress} from './enrollmentCrm.ts';
import {publishReceptionChange,subscribeReceptionChanges,trackReceptionStream} from './receptionEvents.ts';
import type {Express,Request,Response} from 'express';
import {platform,allowed,type Employee} from './identity.ts';
import {validMutationOrigin} from './accessTransport.ts';
import {pool,tx} from './store.ts';
import {invalid} from './trustWorkflow.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {canonicalIdentity} from './identityConsolidation.ts';
import {canWhatsAppReply} from './whatsappConversations.ts';
import {canClaimRecord} from '../../src/utils/accessControl.ts';
import {own} from './runtime.ts';
import {receptionAccess,receptionAction,receptionReply,receptionThread,receptionVisitorSeen,receptionEscalate,storeReceptionDraft,raiseReceptionHelp} from './reception.ts';
import {whatsappConsultation} from './whatsappConsultation.ts';
import {crmInstant} from '../../src/utils/crmOperatingTime.ts';
import type {ReceptionChannel} from '../../src/utils/reception.ts';
import {receptionNeedsAttention} from '../../src/utils/reception.ts';
const wrap=(fn:(q:Request,r:Response)=>Promise<any>)=>(q:Request,r:Response)=>void fn(q,r).catch(e=>r.status(e.status??503).json({error:e.status?e.message:'reception_unavailable'}));
async function actor(q:Request){const e=await platform.authenticate(q);if(!e||e.active===false)invalid('login_required',401);if(!e.permissions.includes('crm.read'))invalid('reception_forbidden',403);if(q.method!=='GET'&&!validMutationOrigin(q))invalid('reception_origin_forbidden',403);return e;}
export async function listReception(db:any,e:Employee,query:any={}){
  const wa=(await db.query("SELECT 'whatsapp' AS channel,c.id,c.control,c.lead_id,c.updated_at,c.last_inbound_at,l.profile,c.source,(SELECT m.body FROM whatsapp_messages m WHERE m.environment=c.environment AND m.conversation_id=c.id AND m.direction<>'note' AND m.kind<>'reaction' ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS preview,(SELECT m.id FROM whatsapp_messages m WHERE m.environment=c.environment AND m.conversation_id=c.id AND m.actor='ai' AND m.direction='out' AND m.state IN ('accepted','sent','delivered','read','simulated') ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS auto_reply_id,(SELECT m.created_at FROM whatsapp_messages m WHERE m.environment=c.environment AND m.conversation_id=c.id AND m.actor='ai' AND m.direction='out' AND m.state IN ('accepted','sent','delivered','read','simulated') ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS auto_reply_at FROM whatsapp_conversations c JOIN portal_leads l ON l.id=c.lead_id WHERE c.environment=:p1",[waEnvironment()])).rows;
  const web=(await db.query("SELECT 'web' AS channel,c.id,c.lead_id,c.updated_at,c.attribution AS source,l.profile,(SELECT MAX(m.created_at) FROM messages m WHERE m.conversation_id=c.id AND m.role='user') AS last_inbound_at,(SELECT m.content FROM messages m WHERE m.conversation_id=c.id ORDER BY m.sequence DESC LIMIT 1) AS preview,(SELECT m.id FROM messages m WHERE m.conversation_id=c.id AND m.role='assistant' AND m.model IS NOT NULL AND m.status='completed' ORDER BY m.sequence DESC LIMIT 1) AS auto_reply_id,(SELECT m.created_at FROM messages m WHERE m.conversation_id=c.id AND m.role='assistant' AND m.model IS NOT NULL AND m.status='completed' ORDER BY m.sequence DESC LIMIT 1) AS auto_reply_at FROM conversations c LEFT JOIN portal_leads l ON l.id=c.lead_id WHERE EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=c.id)")).rows;
  const states=(await db.query('SELECT * FROM reception_threads WHERE environment=:p1',[waEnvironment()])).rows;
  const map=new Map(states.map((s:any)=>[s.channel+':'+s.conversation_id,s]));
  const evidence=await receptionLegacyEvidence(db,states.filter((s:any)=>s.data?.help&&!Array.isArray(s.data.help.issues)).map((s:any)=>s.data.help.id));
  const [waFacts,webFacts]=await Promise.all([receptionQueueFacts(db,'whatsapp'),receptionQueueFacts(db,'web')]);
  const visible=[];
  for(const item of [...web,...wa]){
    if(item.profile?.identityMergedInto){const root=await canonicalIdentity(db,item.lead_id);if(!root)continue;item.profile=root.profile;item.lead_id=root.id;}
    const p=item.profile??{owner:null,team:'sales'};if(!allowed(e,p))continue;
    const state:any=map.get(item.channel+':'+item.id);
    const help=projectReceptionHelp(state?.data?.help,evidence);
    const facts:any=(item.channel==='whatsapp'?waFacts:webFacts).get(item.id)??{};
    const search=String(query.search??'').toLowerCase().trim().slice(0,191);
    if(search&&![p.fullName,p.email,p.whatsapp,item.preview].some(v=>String(v??'').toLowerCase().includes(search)))continue;
    if(query.channel&&query.channel!==item.channel)continue;
    if(query.filter==='urgent'&&!receptionNeedsAttention(help)||query.filter==='mine'&&state?.owner_id!==e.id)continue;
    visible.push({...facts,automation:state?.data?.automation,control:item.control,channel:item.channel,id:item.id,leadId:item.lead_id,customerKey:item.lead_id??'visitor:'+item.id,name:p.fullName??'Anonymous visitor',preview:String(item.preview??'').slice(0,240),source:item.channel==='whatsapp'?whatsAppPublicSource(item.source):item.source,updatedAt:facts.lastActivityAt??item.updated_at,lastInboundAt:item.last_inbound_at,mode:state?.mode??'auto',ownerId:state?.owner_id??null,help,revision:state?.revision??0,service:receptionServiceState({channel:item.channel,mode:state?.mode,ownerId:state?.owner_id,control:item.control,help,automation:state?.data?.automation}),canReply:canWhatsAppReply(e,p)||canClaimRecord(e,p),lastSeenAt:state?.data?.lastSeenAt,lastAutoReplyId:item.auto_reply_id??null,lastAutoReplyAt:item.auto_reply_at??null,unread:!!item.last_inbound_at&&(!state?.data?.reads?.[e.id]||(crmInstant(item.last_inbound_at)?.getTime()??0)>(crmInstant(state.data.reads[e.id])?.getTime()??0))});
  }
  visible.sort((a,b)=>compareReceptionWork(a,b,e.id,query.sort==='recent'?'recent':'priority'));
  return {items:visible,total:visible.length,serverTime:new Date().toISOString()};
}
export async function receptionDetail(db:any,e:Employee,ch:ReceptionChannel,id:string){
  const a=await receptionAccess(db,e,ch,id),row=a.row;
  const messages=ch==='web'?(await db.query("SELECT id,role AS actor,IF(role='user','in','out') AS direction,content AS body,status AS state,created_at,metadata AS data FROM messages WHERE conversation_id=:p1 AND status<>'generating' ORDER BY sequence DESC LIMIT 100",[id])).rows.reverse():
    (await db.query('SELECT id,provider_id,direction,actor,kind,body,state,data,created_at FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 ORDER BY created_at DESC,id DESC LIMIT 100',[waEnvironment(),id])).rows.reverse();
  const peers=(await listReception(db,e)).items.filter(t=>a.source.lead_id?t.leadId===(a.profile.id??a.source.lead_id):t.channel===ch&&t.id===id);
  const customerId=a.source.lead_id?(a.profile.id??a.source.lead_id):null;
  const customerProgress=customerId?await readReceptionCustomerProgress(db,{...a.profile,id:customerId}):{records:[],opportunities:[],summary:null};
  const orders=customerProgress.records.filter(record=>record.kind==='order').map(record=>({...record,class_id:record.class?.id,student:record.learnerName,opportunity_id:record.opportunityId,created_at:record.createdAt}));
  const activities=(await db.query('SELECT * FROM reception_activities WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3 ORDER BY created_at DESC,id DESC LIMIT 200',[waEnvironment(),ch,id])).rows;
  for(const message of messages){const origin=activities.find((a:any)=>['message.submitted','note.saved'].includes(a.kind)&&a.data.messageId===message.id);if(ch==='web'&&message.direction==='out'){message.actor=origin?.actor??'ai';if(origin&&activities.some((a:any)=>a.kind==='message.delivered'&&a.data.messageId===message.id))message.state='delivered';}if(origin)message.data={...message.data,employeeName:origin.data.employeeName??origin.actor,replyMode:origin.data.replyMode};}
  // Website notes stay out of public chat messages. Only this authorised CRM
  // transcript combines the existing private activity with customer messages.
  if(ch==='web'){
    for(const note of activities.filter((a:any)=>a.kind==='note.saved'&&typeof a.data.text==='string'))messages.push({id:note.data.messageId??note.id,actor:note.actor,direction:'note',body:note.data.text,state:'saved',created_at:note.created_at,data:{employeeName:note.data.employeeName??note.actor}});
    messages.sort((a:any,b:any)=>(crmInstant(a.created_at)?.getTime()??0)-(crmInstant(b.created_at)?.getTime()??0));
    if(messages.length>100)messages.splice(0,messages.length-100);
  }
  const projected=peers.find((p:any)=>p.channel===ch&&p.id===id);
  const help=projected?.help??projectReceptionHelp(row?.data.help,activities);
  const pending=ch==='whatsapp'?await pendingReceptionMessages(db,id):(await db.query("SELECT id,metadata->>'$.handling.state' AS handling_state FROM messages WHERE conversation_id=:p1 AND role='user' AND metadata->>'$.handling.version'=:p2 AND metadata->>'$.handling.state' IN ('pending','deferred','resume_requested','queued') ORDER BY sequence LIMIT 100",[id,receptionServicePolicy])).rows;
  return {pending,thread:{pendingCount:projected?.pendingCount??0,pendingSince:projected?.pendingSince,lastActivityAt:projected?.lastActivityAt,control:a.source.control,service:receptionServiceState({channel:ch,control:a.source.control,mode:row?.mode,ownerId:row?.owner_id,help,automation:row?.data.automation}),automation:row?.data.automation,channel:ch,id,leadId:a.source.lead_id,name:a.profile.fullName??'Anonymous visitor',profile:a.profile,source:ch==='web'?a.source.attribution:whatsAppPublicSource(a.source.source),mode:row?.mode??'auto',ownerId:row?.owner_id??null,revision:row?.revision??0,help,lastSeenAt:row?.data.lastSeenAt,lastInboundAt:a.source.last_inbound_at},messages:ch==='whatsapp'?messages.map(whatsAppMessageProjection):messages,peers,orders,customerProgress,customerId,activities,draft:row?.data.draft??'',draftFor:row?.data.draftFor,canReply:a.canReply,actorId:e.id};
}
export function mountReceptionRoutes(app:Express){
  const base='/api/crm/reception';
  app.get(base,wrap(async(q,r)=>{const e=await actor(q);r.set('Cache-Control','no-store').json(await listReception(pool,e,q.query));}));
  app.get(base+'/events',wrap(async(q,r)=>{
    await actor(q);
    r.set({'Content-Type':'text/event-stream','Cache-Control':'no-store, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});r.flushHeaders();
    r.write('retry: 3000\nevent: ready\ndata: {}\n\n');
    let closed=false,working=false,batch:ReturnType<typeof setTimeout>|undefined;
    const pending=new Map<string,{channel:ReceptionChannel;id:string}>();
    const untrack=trackReceptionStream(r);
    const flush=async()=>{
      batch=undefined;if(closed||working)return;working=true;
      const changes=[...pending.values()];pending.clear();
      try{
        const e=await actor(q);
        for(const change of changes){
          try{await receptionAccess(pool,e,change.channel,change.id);}catch(error){if([403,404].includes((error as any).status))continue;throw error;}
          if(closed)break;
          if(r.writableLength>65536){r.end();break;}
          r.write('event: change\ndata: '+JSON.stringify(change)+'\n\n');
        }
      }catch(error){if(!closed){if([401,403].includes((error as any).status))r.write('event: auth-expired\ndata: {}\n\n');r.end();}}
      finally{working=false;if(!closed&&pending.size&&!batch)batch=setTimeout(()=>void flush(),120);}
    };
    const unsubscribe=subscribeReceptionChanges(change=>{if(closed)return;pending.set(change.channel+'/'+change.id,change);if(pending.size>256){r.end();return;}if(!working&&!batch)batch=setTimeout(()=>void flush(),120);});
    const heartbeat=setInterval(()=>{if(!closed){if(r.writableLength>65536)r.end();else r.write(': heartbeat\n\n');}},20000);heartbeat.unref();
    r.on('close',()=>{closed=true;unsubscribe();untrack();clearInterval(heartbeat);if(batch)clearTimeout(batch);pending.clear();});
  }));
  app.get(base+'/:channel/:id',wrap(async(q,r)=>{const e=await actor(q);r.set('Cache-Control','no-store').json(await receptionDetail(pool,e,q.params.channel as ReceptionChannel,String(q.params.id)));}));
  app.post(base+'/:channel/:id/read',wrap(async(q,r)=>{const e=await actor(q);await tx(async db=>{const a=await receptionAccess(db,e,q.params.channel as ReceptionChannel,String(q.params.id),true);const state=a.row??(await receptionThread(db,q.params.channel as ReceptionChannel,String(q.params.id),true,true))!;const at=String(a.source.last_inbound_at instanceof Date?a.source.last_inbound_at.toISOString():a.source.updated_at instanceof Date?a.source.updated_at.toISOString():a.source.updated_at);if(state.data.reads?.[e.id]!==at){state.data.reads={...state.data.reads,[e.id]:at};await db.query('UPDATE reception_threads SET data=:p4 WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3',[waEnvironment(),state.channel,state.conversation_id,state.data]);}});r.json({saved:true});}));
  app.post(base+'/:channel/:id/actions',wrap(async(q,r)=>{const e=await actor(q);const result=await tx(db=>receptionAction(db,e,q.params.channel as ReceptionChannel,String(q.params.id),q.body));publishReceptionChange(q.params.channel as ReceptionChannel,String(q.params.id));r.json(result);}));
  app.post(base+'/:channel/:id/messages',wrap(async(q,r)=>{const e=await actor(q);const result=await tx(db=>receptionReply(db,e,q.params.channel as ReceptionChannel,String(q.params.id),q.body));publishReceptionChange(q.params.channel as ReceptionChannel,String(q.params.id));r.json(result);}));
  app.get(base+'/:channel/:id/results/:requestId',wrap(async(q,r)=>{const e=await actor(q);const a=await receptionAccess(pool,e,q.params.channel as ReceptionChannel,String(q.params.id));const result=(await pool.query('SELECT result FROM crm_operations WHERE actor=:p1 AND request_id=:p2',[e.id,q.params.requestId])).rows[0]?.result;if(!result||result.leadId!==(a.source.lead_id??'visitor:'+q.params.id))invalid('reception_result_unavailable',404);r.json(result);}));
  app.post(base+'/:channel/:id/draft',wrap(async(q,r)=>{
    const e=await actor(q),ch=q.params.channel as ReceptionChannel,id=String(q.params.id),a=await receptionAccess(pool,e,ch,id);
    if(!a.canReply||a.row?.owner_id!==e.id||a.row.mode==='auto')invalid('reception_claim_required',409);
    const version=a.row.revision;
    const history=ch==='web'?(await pool.query("SELECT id,IF(role='user','in','out') direction,content body,'text' kind FROM messages WHERE conversation_id=:p1 AND status IN ('saved','completed') ORDER BY sequence DESC LIMIT 30",[id])).rows.reverse():
      (await pool.query("SELECT id,direction,body,kind FROM whatsapp_messages WHERE environment=:p1 AND conversation_id=:p2 AND direction IN ('in','out') AND kind<>'reaction' ORDER BY created_at DESC,id DESC LIMIT 30",[waEnvironment(),id])).rows.reverse();
    const reply=await whatsappConsultation(pool,history,undefined,{currentMessageIds:history.filter((m:any)=>m.direction==='in').slice(-1).map((m:any)=>m.id),verifiedContext:(await import('./receptionWork.ts')).receptionVerifiedContext(a.row)});const evidence=history.filter((m:any)=>m.direction==='in').at(-1)?.id;
    await tx(async db=>{const latest=await receptionAccess(db,e,ch,id,true);if(latest.row?.revision!==version||latest.row.owner_id!==e.id)invalid('reception_changed',409);if(reply.humanRequested||reply.receptionHelp?.needed)await raiseReceptionHelp(db,ch,id,reply.receptionHelp?.reason||'Customer needs staff assistance',evidence,latest.source.lead_id);await storeReceptionDraft(db,ch,id,reply.reply,evidence);});
    r.json({draft:reply.reply,draftFor:evidence});
  }));
  app.post('/api/portal/conversations/:id/reception',wrap(async(q,r)=>{if(!validMutationOrigin(q))invalid('reception_origin_forbidden',403);const c=await own(q,r);const ids=q.body.receivedRequests??[];if(!Array.isArray(ids)||ids.length>100||ids.some((v:any)=>typeof v!=='string'||v.length>191))invalid('reception_receipt_invalid');const delivered=await tx(db=>receptionVisitorSeen(db,c.id,ids));if(delivered)publishReceptionChange('web',c.id);const current=await receptionThread(pool,'web',c.id);const state=receptionServiceState({channel:'web',mode:current?.mode,ownerId:current?.owner_id,help:current?.data.help,automation:current?.data.automation});r.json({saved:true,...(state.canGenerate?{resume:await webReceptionContinuation(pool,c.id)}:{})});}));
  app.get('/api/portal/conversations/:id/reception/events',wrap(async(q,r)=>{
    const c=await own(q,r);r.set({'Content-Type':'text/event-stream','Cache-Control':'no-store, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});r.flushHeaders();
    let closed=false;const untrack=trackReceptionStream(r);
    const emit=()=>{if(!closed){if(r.writableLength>65536)r.end();else r.write('event: change\ndata: {}\n\n');}};
    const unsubscribe=subscribeReceptionChanges(change=>{if(change.channel==='web'&&change.id===c.id)emit();});
    r.write('retry: 3000\nevent: ready\ndata: {}\n\n');
    const heartbeat=setInterval(()=>{if(!closed)r.write(': heartbeat\n\n');},20000);heartbeat.unref();
    r.on('close',()=>{closed=true;unsubscribe();untrack();clearInterval(heartbeat);});
  }));
}
