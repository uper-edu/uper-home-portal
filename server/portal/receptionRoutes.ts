import {matchRecordedAds} from './customerJourney.ts';
import {loadJourneyAsset} from './journeyMedia.ts';
import {withTemplateAdviceVersion} from './whatsappTemplateAdvice.ts';
import {reportHttpFailure} from '../failures.ts';
import {markVisibleInbound} from './receptionRead.ts';
import {readReceptionPresence,writeReceptionPresence} from './receptionPresence.ts';
import {publishReceptionPresence,subscribeReceptionPresence} from './receptionEvents.ts';
import {isAiAdministrator} from '../../src/utils/aiServicePolicy.ts';
import {billingConversation} from './whatsappBilling.ts';
import {canReadBillingReport} from './whatsappBillingRoutes.ts';
import {contactReviewSource} from './contactPreferences.ts';
import {withThreadContactStops} from '../../src/utils/contactPreferences.ts';
import {readCustomerConversations,readCustomerConversationHistory} from './customerConversations.ts';
import {listReception,receptionPeers} from './receptionList.ts';
export {listReception} from './receptionList.ts';
import {readReceptionHistory,restrictJourneyEvidence} from './receptionHistory.ts';
import {prepareLearnerLinks} from './learnerActions.ts';
import {readReceptionConversions,readReceptionDiagnostics} from './receptionDiagnostics.ts';
import {projectReceptionHelp} from './receptionWork.ts';
import {receptionServiceState,receptionServicePolicy} from '../../src/utils/receptionService.ts';
import {pendingReceptionMessages,webReceptionContinuation} from './receptionPending.ts';
import {whatsAppPublicSource} from './whatsappAttribution.ts';
import {readReceptionCustomerProgress} from './enrollmentCrm.ts';
import {publishReceptionChange,subscribeReceptionChanges,trackReceptionStream} from './receptionEvents.ts';
import type {Express,Request,Response} from 'express';
import {platform,salesInboxReader,type Employee} from './identity.ts';
import {validMutationOrigin} from './accessTransport.ts';
import {pool,tx} from './store.ts';
import {invalid} from './trustWorkflow.ts';
import {waEnvironment} from './whatsappSettings.ts';
import {canWhatsAppReply} from './whatsappConversations.ts';
import {own} from './runtime.ts';
import {receptionAccess,receptionAction,receptionReply,receptionThread,receptionVisitorSeen,receptionEscalate,storeReceptionDraft,raiseReceptionHelp} from './reception.ts';
import {whatsappConsultation} from './whatsappConsultation.ts';
import {readConsultationContext} from './consultationRead.ts';
import {readConsultationRecord,readConsultationSettings} from './consultationRecords.ts';
import {readPublicEnrollmentClasses} from './enrollmentCatalog.ts';
import {prepareCourseUpdate} from './courseUpdateMail.ts';
import type {ReceptionChannel} from '../../src/utils/reception.ts';
const wrap=(fn:(q:Request,r:Response)=>Promise<any>)=>(q:Request,r:Response)=>void fn(q,r).catch(e=>{reportHttpFailure(e,'receptionRoutes');return r.status(e.status??503).json({error:e.status?e.message:'reception_unavailable'});});
async function actor(q:Request){const e=await platform.authenticate(q);if(!e||e.active===false)invalid('login_required',401);if(!e.permissions.includes('crm.read'))invalid('reception_forbidden',403);if(q.method!=='GET'&&!validMutationOrigin(q))invalid('reception_origin_forbidden',403);return e;}
async function activitiesFor(db:any,ch:ReceptionChannel,id:string){
  return (await db.query('SELECT * FROM reception_activities WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3 ORDER BY created_at DESC,id DESC LIMIT 200',[waEnvironment(),ch,id])).rows;
}
// Fetch evidence only for the authorized thread, on demand in Records.
async function contactEventsFor(db:any,channel:ReceptionChannel,id:string,customerId:string|null){
 if(!customerId)return [];
 const events=await db.query("SELECT kind,actor,created_at,data FROM crm_facts WHERE lead_id=:p1 AND kind IN ('contact.preference','contact.service_confirmed') AND data->>'$.channel'=:p2 AND data->>'$.conversationId'=:p3 ORDER BY created_at DESC,id DESC LIMIT 201",[customerId,channel,id]);
 return events.rows.map((r:any)=>({
  recordedAt:r.created_at,confirmed:r.kind==='contact.service_confirmed',reviewer:r.actor==='ai'?undefined:r.data.reviewer,
  stop:r.data.stop,followup:r.data.followup,evidence:r.data.evidence
 }));
}
export async function receptionDetail(db:any,e:Employee,ch:ReceptionChannel,id:string,defer=false){
  const a=await receptionAccess(db,e,ch,id,false,true),row=a.row;
  const history=await readReceptionHistory(db,ch,id),messages=history.messages;
  const customerId=a.source.lead_id?(a.profile.id??a.source.lead_id):null;
  const peers=await receptionPeers(db,e,customerId,ch,id,true);
  if(a.transcriptOnly){
    restrictJourneyEvidence(messages);
    return {...history,canTakeOver:a.canTakeOver,replyOnly:true,thread:{automation:row?.data.automation,id,channel:ch,name:a.profile.fullName??'Anonymous visitor',profile:{owner:a.profile.owner},control:a.source.control,ownerId:row?.owner_id,mode:row?.mode??'auto',revision:row?.revision??0,lastSeenAt:row?.data.lastSeenAt,lastInboundAt:a.source.last_inbound_at},peers,activities:[],orders:[],pending:[],templates:[],canReply:a.shiftReply,actorId:e.id};
  }
  const entries=messages.flatMap((m:any)=>m.data?.journey?.adId?[m.data.journey]:[]);
  if(entries.length)await matchRecordedAds(db,waEnvironment(),entries).catch(()=>{/* evidence stays reported */});
  const customerProgress=customerId?await readReceptionCustomerProgress(db,{...a.profile,id:customerId}):{records:[],opportunities:[],summary:null};
  const orders=customerProgress.records.filter(record=>record.kind==='order').map(record=>({...record,class_id:record.class?.id,student:record.learnerName,opportunity_id:record.opportunityId,created_at:record.createdAt}));
  const projected=peers.find((p:any)=>p.channel===ch&&p.id===id);
  const activities=defer&&(projected?.help||!row?.data.help)?[]:await activitiesFor(db,ch,id);
  const help=projected?.help??projectReceptionHelp(row?.data.help,activities);
  const pending=ch==='whatsapp'?await pendingReceptionMessages(db,id):(await db.query("SELECT id,metadata->>'$.handling.state' AS handling_state FROM messages WHERE conversation_id=:p1 AND role='user' AND metadata->>'$.handling.version'=:p2 AND metadata->>'$.handling.state' IN ('pending','deferred','resume_requested','queued') ORDER BY sequence LIMIT 100",[id,receptionServicePolicy])).rows;
  const consultation=await readConsultationContext(db,ch,id);
  const templates=ch==='whatsapp'?(await db.query("SELECT name,language,status,category,data FROM whatsapp_templates WHERE environment=:p1 AND status='APPROVED'",[waEnvironment()])).rows.map(withTemplateAdviceVersion):[];
  const review=ch==='whatsapp'&&row?.data.contactReviewVersion===1?await contactReviewSource(db,id):undefined;
  const reviewing=!!review,reviewRequired=review?.review_state==='needs_review';
  const profile=withThreadContactStops(a.profile,row?.data.contactPreferences);
  return {...history,canManageTemplates:isAiAdministrator(e),canReadBillingReport:canReadBillingReport(e),...(ch==='whatsapp'?{billing:await billingConversation(db,{...a.source,freeEntryWindow:row?.data.whatsappWindowV1})}:{}),canRecordContact:canWhatsAppReply(e,a.profile),templates,consultation,...(defer?{recordsDeferred:true}:{diagnostics:await readReceptionDiagnostics(db,ch,id),contactEvents:await contactEventsFor(db,ch,id,customerId)}),conversions:await readReceptionConversions(db,customerId,{channel:ch,id},undefined,defer),pending,thread:{contactReviewPending:reviewing,contactReviewRequired:reviewRequired,contactReviewSourceId:review?.conversation_id,contactServiceReturn:row?.data.contactServiceReturn,pendingCount:projected?.pendingCount??0,pendingSince:projected?.pendingSince,lastActivityAt:projected?.lastActivityAt,control:a.source.control,service:receptionServiceState({channel:ch,control:a.source.control,mode:row?.mode,ownerId:row?.owner_id,help,automation:row?.data.automation}),automation:row?.data.automation,channel:ch,id,leadId:a.source.lead_id,name:a.profile.fullName??'Anonymous visitor',profile,source:ch==='web'?a.source.attribution:whatsAppPublicSource(a.source.source),mode:row?.mode??'auto',ownerId:row?.owner_id??null,revision:row?.revision??0,help,lastSeenAt:row?.data.lastSeenAt,lastInboundAt:a.source.last_inbound_at,freeEntryWindow:row?.data.whatsappWindowV1},messages,peers,orders,customerProgress,customerId,activities,draft:row?.data.draft??'',draftFor:row?.data.draftFor,canTakeOver:a.canTakeOver,replyOnly:!a.canReply,canReply:a.canReply||a.shiftReply,actorId:e.id};
}
export function mountReceptionRoutes(app:Express){
  const base='/api/crm/reception';
  const customerBase='/api/crm/leads/:leadId/conversation-history';
  app.get(base+'/whatsapp/:id/journey-media/:message/:asset',wrap(async(q,r)=>{
    r.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
    const e=await actor(q),thread=String(q.params.id);
    const access=await receptionAccess(pool,e,'whatsapp',thread,false,true);
    if(access.transcriptOnly)invalid('reception_not_found',404);
    const row=(await pool.query(`SELECT data->'$.referral' AS referral FROM whatsapp_messages
      WHERE environment=:p1 AND conversation_id=:p2 AND id=:p3 AND direction='in'`,
      [waEnvironment(),thread,String(q.params.message)])).rows[0];
    const media=await loadJourneyAsset(row?.referral,q.params.asset as 'image'|'video'|'thumbnail').catch(()=>undefined);
    if(!media)return r.status(404).end();
    return r.type(media.type).send(media.body);
  }));
  app.get(base+'/consultation-summary',wrap(async(q,r)=>{
    const e=await actor(q);const result=await listReception(pool,e,{...q.query,filter:'all'});
    r.set('Cache-Control','no-store').json({counts:result.consultationCounts,asOf:result.serverTime,timeZone:'Asia/Jakarta'});
  }));
  app.get(customerBase,wrap(async(q,r)=>{const e=await actor(q);r.set('Cache-Control','no-store').json(await readCustomerConversations(pool,e,String(q.params.leadId)));}));
  app.get(customerBase+'/:channel/:conversationId',wrap(async(q,r)=>{const e=await actor(q);r.set('Cache-Control','no-store').json(await readCustomerConversationHistory(pool,e,String(q.params.leadId),q.params.channel as ReceptionChannel,String(q.params.conversationId),q.query.before));}));
  app.get(base,wrap(async(q,r)=>{
    const e=await actor(q),start=performance.now(),page=await listReception(pool,e,q.query);
    r.set('Server-Timing','inbox;dur='+Math.round(performance.now()-start));
    r.set('Cache-Control','no-store').json({...page,actorId:e.id,canReadBillingReport:canReadBillingReport(e)});
  }));
  app.get(base+'/presence',wrap(async(q,r)=>{const e=await actor(q);r.set('Cache-Control','no-store').json(await readReceptionPresence(pool,await platform.employees(),e));}));
  app.post(base+'/presence',wrap(async(q,r)=>{const e=await actor(q);const result=await tx(db=>writeReceptionPresence(db,e,q.body));if(result.changed)publishReceptionPresence();if(q.body.action==='leave')return r.status(204).end();r.set('Cache-Control','no-store').json(await readReceptionPresence(pool,await platform.employees(),e));}));
  app.get(base+'/events',wrap(async(q,r)=>{
    await actor(q);
    r.set({'Content-Type':'text/event-stream','Cache-Control':'no-store, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});r.flushHeaders();
    r.write('retry: 3000\nevent: ready\ndata: {}\n\n');
    let closed=false,working=false,batch:ReturnType<typeof setTimeout>|undefined;
    const pending=new Map<string,{channel:ReceptionChannel;id:string}>();
    const untrack=trackReceptionStream(r);
    const stopPresence=subscribeReceptionPresence(()=>{if(!closed&&r.writableLength<65536)r.write('event: presence\ndata: {}\n\n');});
    const flush=async()=>{
      batch=undefined;if(closed||working)return;working=true;
      const changes=[...pending.values()];pending.clear();
      try{
        const e=await actor(q);
        for(const change of changes){
          try{await receptionAccess(pool,e,change.channel,change.id,false,true);}catch(error){if([403,404].includes((error as any).status))continue;throw error;}
          if(closed)break;
          if(r.writableLength>65536){r.end();break;}
          r.write('event: change\ndata: '+JSON.stringify(change)+'\n\n');
        }
      }catch(error){if(!closed){reportHttpFailure(error,'reception.stream');if([401,403].includes((error as any).status))r.write('event: auth-expired\ndata: {}\n\n');r.end();}}
      finally{working=false;if(!closed&&pending.size&&!batch)batch=setTimeout(()=>void flush(),120);}
    };
    const unsubscribe=subscribeReceptionChanges(change=>{if(closed)return;pending.set(change.channel+'/'+change.id,change);if(pending.size>256){r.end();return;}if(!working&&!batch)batch=setTimeout(()=>void flush(),120);});
    const heartbeat=setInterval(()=>{if(!closed){if(r.writableLength>65536)r.end();else r.write(': heartbeat\n\n');}},20000);heartbeat.unref();
    r.on('close',()=>{closed=true;stopPresence();unsubscribe();untrack();clearInterval(heartbeat);if(batch)clearTimeout(batch);pending.clear();});
  }));
  app.get(base+'/:channel/:id/history',wrap(async(q,r)=>{const e=await actor(q),ch=q.params.channel as ReceptionChannel,id=String(q.params.id);const access=await receptionAccess(pool,e,ch,id,false,true);
    const history=await readReceptionHistory(pool,ch,id,q.query.before,q.query.around);
    if(access.transcriptOnly)restrictJourneyEvidence(history.messages);
    r.set('Cache-Control','no-store').json(history);}));
  app.get(base+'/:channel/:id/course-email',wrap(async(q,r)=>{
    const e=await actor(q),a=await receptionAccess(pool,e,q.params.channel as ReceptionChannel,String(q.params.id));if(!a.canReply)invalid('reception_forbidden',403);
    const record=await readConsultationRecord(pool,q.params.channel as ReceptionChannel,String(q.params.id));if(!record)invalid('consultation_unavailable',404);
    const subscription=(await pool.query("SELECT state,recipient,data FROM consultation_subscriptions WHERE environment=:p1 AND record_id=:p2 AND state='confirmed' ORDER BY confirmed_at DESC,id LIMIT 1",[waEnvironment(),record.id])).rows[0];
    if(!subscription)invalid('consultation_subscription_required',409);
    return r.set('Cache-Control','no-store').json({recipient:subscription.recipient,language:subscription.data?.language==='en'?'en':'id',mode:(await readConsultationSettings(pool)).deliveryMode,classes:await readPublicEnrollmentClasses(pool,{summaryOnly:true})});
  }));
  app.post(base+'/:channel/:id/course-email',wrap(async(q,r)=>{
    const e=await actor(q);const result=await tx(async db=>{const a=await receptionAccess(db,e,q.params.channel as ReceptionChannel,String(q.params.id),true);if(!a.canReply)invalid('reception_forbidden',403);
      const record=await readConsultationRecord(db,q.params.channel as ReceptionChannel,String(q.params.id),true);if(!record)invalid('consultation_unavailable',404);
      return prepareCourseUpdate(db,record,e.id,q.body);});publishReceptionChange(q.params.channel as ReceptionChannel,String(q.params.id));return r.set('Cache-Control','no-store').json(result);
  }));
  app.get(base+'/:channel/:id/course-email/results/:requestId',wrap(async(q,r)=>{
    const e=await actor(q),a=await receptionAccess(pool,e,q.params.channel as ReceptionChannel,String(q.params.id));if(!a.canReply)invalid('reception_forbidden',403);
    const record=await readConsultationRecord(pool,q.params.channel as ReceptionChannel,String(q.params.id));if(!record)invalid('consultation_unavailable',404);
    const saved=(await pool.query("SELECT id,state FROM consultation_service_requests WHERE environment=:p1 AND record_id=:p2 AND kind='course_update' AND ((request_id=:p3 AND data->>'$.actor'=:p4) OR JSON_CONTAINS(COALESCE(data->'$.requestAliases',JSON_ARRAY()),:p5))",[waEnvironment(),record.id,q.params.requestId,e.id,JSON.stringify({actor:e.id,requestId:q.params.requestId})])).rows[0];return r.set('Cache-Control','no-store').json(saved??{state:'unconfirmed'});
  }));
  app.get(base+'/:channel/:id/records',wrap(async(q,r)=>{
    const e=await actor(q),ch=q.params.channel as ReceptionChannel,id=String(q.params.id);
    const access=await receptionAccess(pool,e,ch,id,false,true);
    if(access.transcriptOnly)invalid('reception_forbidden',403);
    const customerId=access.source.lead_id?(access.profile.id??access.source.lead_id):null;
    const records=q.query.tab==='followup'
      ?{activities:await activitiesFor(pool,ch,id)}
      :{conversions:await readReceptionConversions(pool,customerId,{channel:ch,id}),diagnostics:await readReceptionDiagnostics(pool,ch,id),contactEvents:await contactEventsFor(pool,ch,id,customerId)};
    r.set('Cache-Control','no-store').json({...records,channel:ch,id,customerId,actorId:e.id});
  }));
  app.get(base+'/:channel/:id',wrap(async(q,r)=>{
    const employee=await actor(q),start=performance.now();
    const detail=await receptionDetail(pool,employee,q.params.channel as ReceptionChannel,String(q.params.id),q.query.view==='conversation');
    r.set('Server-Timing','thread;dur='+Math.round(performance.now()-start));
    const canShareLearnerLinks='customerProgress' in detail&&(salesInboxReader(employee)||employee.permissions.includes('crm.assign'));
    r.set('Cache-Control','no-store').json({...detail,canShareLearnerLinks});
  }));
  app.post(base+'/:channel/:id/read',wrap(async(q,r)=>{
    const e=await actor(q);
    if(q.body?.actorId&&q.body.actorId!==e.id)invalid('reception_forbidden',403);
    const result=await tx(db=>markVisibleInbound(db,e,q.params.channel as ReceptionChannel,String(q.params.id),q.body?.messageId));
    r.json(result);
  }));
  app.post(base+'/:channel/:id/learner-links',wrap(async(request,response)=>{
    const employee=await actor(request);
    if(!salesInboxReader(employee)&&!employee.permissions.includes('crm.assign'))invalid('reception_forbidden',403);
    const channel=request.params.channel as ReceptionChannel;
    const link=await tx(async db=>{
      const access=await receptionAccess(db,employee,channel,String(request.params.id),false,true);
      if(access.transcriptOnly)invalid('reception_forbidden',403);
      return prepareLearnerLinks(db,channel,access,employee);
    });
    response.set('Cache-Control','no-store').json(link);
  }));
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
  app.post('/api/portal/conversations/:id/reception',wrap(async(q,r)=>{if(!validMutationOrigin(q))invalid('reception_origin_forbidden',403);const c=await own(q,r);const ids=q.body.receivedRequests??[];if(!Array.isArray(ids)||ids.length>100||ids.some((v:any)=>typeof v!=='string'||v.length>191))invalid('reception_receipt_invalid');const delivered=await tx(db=>receptionVisitorSeen(db,c.id,ids));if(delivered)publishReceptionChange('web',c.id);const current=await receptionThread(pool,'web',c.id);const state=receptionServiceState({channel:'web',mode:current?.mode,ownerId:current?.owner_id,help:current?.data.help,automation:current?.data.automation});r.json({saved:true,delivered:delivered??0,...(state.canGenerate?{resume:await webReceptionContinuation(pool,c.id)}:{})});}));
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
