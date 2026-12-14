import {reportHttpFailure} from '../failures.ts';
import {createHash} from 'node:crypto';
import {monitorLayoutOrder,readMonitorLayout} from '../../src/utils/consultationMonitorLayout.ts';
import type {Express,Request,Response} from 'express';
import {monitorApi,monitorGroups,monitorMetricGroups,monitorMetricIds,monitorRules,reviewCategories,reviewVerdicts,
  type MonitorMetricId,type MonitorChannel,type MonitorGroup} from '../../src/utils/consultationMonitor.ts';
import {canReadMonitorMetric,monitorRuleKey,monitorScopes,monitorSelection,readConsultationMonitor} from './consultationMonitor.ts';
import {platform} from './identity.ts';
import {receptionAccess} from './reception.ts';
import {publishReceptionChange} from './receptionEvents.ts';
import {validMutationOrigin} from './accessTransport.ts';
import {invalid,operation} from './trustWorkflow.ts';
import {pool,tx} from './store.ts';
import {readConversionOverview,readConversionEvidence} from './consultationConversion.ts';
import {draftHistoricalConsultation,saveHistoricalConsultation} from './historicalConsultation.ts';
import {readReceptionConversions} from './receptionDiagnostics.ts';
import {readWhatsAppSettings,waEnvironment} from './whatsappSettings.ts';
import {whatsAppBusinessPhoneLast4} from '../../src/utils/whatsapp.ts';

const groups=Object.values(monitorGroups).flat() as readonly string[];
const ref=(v:unknown)=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,191}$/.test(v)?v:invalid('monitor_invalid_record',400);
const channel=(v:unknown):MonitorChannel=>v==='web'||v==='whatsapp'?v:invalid('monitor_invalid_record',400);
async function actor(q:Request){
  const e=await platform.authenticate(q);
  if(!e||e.active===false)invalid('login_required',401);
  if(e.passwordChangeRequired||!e.permissions.includes('crm.read'))invalid('monitor_forbidden',403);
  if(q.method!=='GET'&&!validMutationOrigin(q))invalid('monitor_origin_forbidden',403);
  return e;
}
const wrap=(fn:(q:Request,r:Response)=>Promise<unknown>)=>(q:Request,r:Response)=>{
  r.set('Cache-Control','private, no-store');
  void fn(q,r).catch(error=>{reportHttpFailure(error,'consultationMonitorRoutes');return r.status(error.status??503).json({error:error.status?error.message:'monitor_unavailable'});});
};

async function reviewEvidence(db:typeof pool,e:Awaited<ReturnType<typeof actor>>,ch:MonitorChannel,thread:string,message:string){
  const a=await receptionAccess(db,e,ch,thread);
  if(!monitorScopes(e).review)invalid('monitor_forbidden',403);
  const env=waEnvironment();
  const reply=(await db.query(ch==='web'
    ? "SELECT m.content AS reply,m.created_at,(SELECT u.content FROM messages u WHERE u.conversation_id=m.conversation_id AND u.request_id=m.request_id AND u.role='user') AS question FROM messages m WHERE :p1 IS NOT NULL AND m.conversation_id=:p2 AND m.id=:p3 AND m.role='assistant' AND m.model IS NOT NULL AND m.error IS NULL AND m.status='completed' AND COALESCE(m.metadata->>'$.monitorOutcome','completed')<>'deferred'"
    : "SELECT m.body AS reply,m.created_at,(SELECT GROUP_CONCAT(u.body ORDER BY u.created_at,u.id SEPARATOR ' / ') FROM whatsapp_messages u WHERE u.environment=m.environment AND u.conversation_id=m.conversation_id AND u.direction='in' AND JSON_CONTAINS(m.data->'$.receptionReplyTo',JSON_QUOTE(u.id))) AS question FROM whatsapp_messages m WHERE m.environment=:p1 AND m.conversation_id=:p2 AND m.id=:p3 AND m.direction='out' AND m.actor='ai' AND m.state IN ('delivered','read')",
    [env,thread,message])).rows[0];
  if(!reply)invalid('monitor_evidence_unavailable',404);
  const review=(await db.query("SELECT verdict,categories,note,created_at FROM consultation_monitor_reviews WHERE environment=:p1 AND channel=:p2 AND conversation_id=:p3 AND message_id=:p4",[env,ch,thread,message])).rows[0];
  return {reply:String(reply.reply).slice(0,16000),question:String(reply.question??'').slice(0,16000),at:reply.created_at,review,leadId:a.source.lead_id};
}

const layoutKey=(id:string)=>'consultation_monitor_layout:'+waEnvironment()+':'+createHash('sha256').update(id).digest('hex');
const readLayout=async(db:Pick<typeof pool,'query'>,key:string)=>
  readMonitorLayout((await db.query('SELECT value FROM portal_settings WHERE id=:p1',[key])).rows[0]?.value);

export function mountConsultationMonitorRoutes(app:Express){
  app.get(monitorApi+'/layout',wrap(async(q,r)=>{
    const e=await actor(q);
    r.json(await readLayout(pool,layoutKey(e.id)));
  }));
  app.post(monitorApi+'/layout',wrap(async(q,r)=>{
    const e=await actor(q),order=monitorLayoutOrder(q.body?.order),revision=q.body?.revision;
    if(!order||!Number.isSafeInteger(revision)||revision<0)invalid('monitor_invalid_layout',400);
    const key=layoutKey(e.id);
    const result=await tx(async db=>{
      await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE id=id',[key,{}]);
      const current=readMonitorLayout((await db.query('SELECT value FROM portal_settings WHERE id=:p1 FOR UPDATE',[key])).rows[0]?.value);
      if(current.order.every((id,index)=>id===order[index]))return {layout:current,conflict:false};
      if(current.revision!==revision)return {layout:current,conflict:true};
      const layout={order,revision:revision+1};
      await db.query('UPDATE portal_settings SET value=:p2 WHERE id=:p1',[key,layout]);
      return {layout,conflict:false};
    });
    r.status(result.conflict?409:200).json(result.layout);
  }));

  app.get(monitorApi,wrap(async(q,r)=>{
    const e=await actor(q),now=Date.now(), selection=monitorSelection(q.query,now);
    const group=String(q.query.group??'overview');
    if(group!=='overview'&&!groups.includes(group))invalid('monitor_invalid_group');
    const requestedTopic=String(q.query.topic??'');
    const topicGroups=Object.hasOwn(monitorGroups,requestedTopic)?monitorGroups[requestedTopic as keyof typeof monitorGroups]:undefined;
    if(requestedTopic&&!topicGroups)invalid('monitor_invalid_group');
    r.json(await readConsultationMonitor(pool,e,selection,group as MonitorGroup|'overview',now,undefined,topicGroups));
  }));
  app.get(monitorApi+'/conversion-overview',wrap(async(q,r)=>{
    const e=await actor(q),now=Date.now();
    r.json(await readConversionOverview(pool,e,monitorSelection(q.query,now),now));
  }));
  app.get(monitorApi+'/conversion-evidence/:channel/:thread',wrap(async(q,r)=>{
    const e=await actor(q);
    r.json(await readConversionEvidence(pool,e,channel(q.params.channel),ref(q.params.thread),q.query.window==='seven'?'seven':'current'));
  }));
  app.post(monitorApi+'/historical-assessment/:channel/:thread/draft',wrap(async(q,r)=>{
    const e=await actor(q);
    r.json(await draftHistoricalConsultation(pool,e,channel(q.params.channel),ref(q.params.thread)));
  }));
  app.post(monitorApi+'/historical-assessment/:channel/:thread/confirm',wrap(async(q,r)=>{
    const e=await actor(q),ch=channel(q.params.channel),id=ref(q.params.thread);
    r.json(await tx(db=>saveHistoricalConsultation(db,e,ch,id,q.body),{isolation:'READ COMMITTED'}));
  }));
  app.get(monitorApi+'/details',wrap(async(q,r)=>{
    const e=await actor(q),now=Date.now(), selection=monitorSelection(q.query,now);
    const metric=String(q.query.metric??'') as MonitorMetricId, page=Number(q.query.page??1);
    if(!monitorMetricIds.includes(metric)||!Number.isSafeInteger(page)||page<1||page>100000)invalid('monitor_invalid_detail');
    if(!canReadMonitorMetric(monitorScopes(e),metric))invalid('monitor_forbidden',403);
    const group=(Object.entries(monitorGroups).flatMap(([,value])=>value as readonly MonitorGroup[])).find(g=>
      (monitorMetricGroups[g] as readonly string[]).includes(metric))!;
    const report=await readConsultationMonitor(pool,e,selection,group,now,metric);
    const rows=report.details??[],limit=25;
    const items=rows.slice((page-1)*limit,page*limit);
    if(items.length&&['delivery_failed','delivery_unknown','delivery_burst','receipt_wait','receipt_late','wa_first','wa_ad_first','wa_inbound_late','staff_unknown','delivery_backlog','ai_unattended','reply_late','reply_pending'].includes(metric)){
      for(const ch of ['whatsapp','web'] as const){
        const selected=items.filter(item=>item.channel===ch&&item.message);
        if(!selected.length)continue;
        const settings=ch==='whatsapp'?await readWhatsAppSettings(pool):undefined;
        const previewRows=(await pool.query(ch==='whatsapp'
          ? `SELECT m.id,m.conversation_id,LEFT(m.body,220) AS preview,
                m.data->>'$.businessPhoneLast4' AS recorded_number,
                (SELECT b.data->>'$.businessPhoneLast4' FROM whatsapp_billing_messages b
                 WHERE b.environment=m.environment AND b.message_id=m.id AND b.conversation_id=m.conversation_id
                 ORDER BY b.updated_at DESC,b.id DESC LIMIT 1) AS billed_number,
                (SELECT b.phone_number_id FROM whatsapp_billing_messages b
                 WHERE b.environment=m.environment AND b.message_id=m.id AND b.conversation_id=m.conversation_id
                 ORDER BY b.updated_at DESC,b.id DESC LIMIT 1) AS billed_number_id,
                EXISTS(
                SELECT 1 FROM whatsapp_messages recovered WHERE recovered.environment=m.environment AND recovered.conversation_id=m.conversation_id
                AND recovered.direction='out' AND recovered.state IN ('read','delivered')
                AND (recovered.created_at>m.created_at OR (recovered.created_at=m.created_at AND recovered.id<>m.id))
                AND JSON_OVERLAPS(recovered.data->'$.receptionReplyTo',m.data->'$.receptionReplyTo')
              ) AS recovered FROM whatsapp_messages m WHERE m.environment=:p1 AND m.id IN (SELECT id FROM JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) focus_ids)`
          : "SELECT m.id,m.conversation_id,LEFT(m.content,220) AS preview FROM messages m WHERE :p1 IS NOT NULL AND m.id IN (SELECT id FROM JSON_TABLE(:p2,'$[*]' COLUMNS(id VARCHAR(191) PATH '$')) focus_ids)",
          [waEnvironment(),JSON.stringify(selected.map(item=>item.message))])).rows;
        for(const item of selected){
          const preview=previewRows.find(row=>row.id===item.message&&row.conversation_id===item.thread);
          if(!preview||!item.evidence)continue;
          const number=[preview.recorded_number,preview.billed_number].find(value=>typeof value==='string'&&/^\d{4}$/.test(value))
            ??(settings?.phoneNumberId&&preview.billed_number_id===settings.phoneNumberId?whatsAppBusinessPhoneLast4(settings.displayNumber):undefined);
          item.evidence={...item.evidence,preview:preview.preview||undefined,businessPhoneLast4:number,
            ...(metric==='delivery_failed'&&{recovered:Number(preview.recovered)===1})};
        }
      }
    }
    const breakdown=report.metrics.find(m=>m.id===metric)?.breakdown??[];
    r.json({metric,total:rows.length,threads:new Set(rows.map(row=>row.channel+'/'+row.thread)).size,breakdown,page,limit,items,asOf:report.asOf});
  }));
  app.get(monitorApi+'/conversion/:channel/:thread/:event',wrap(async(q,r)=>{
    const e=await actor(q);
    if(!monitorScopes(e).marketing)invalid('monitor_forbidden',403);
    const ch=channel(q.params.channel),id=ref(q.params.thread),event=ref(q.params.event);
    const access=await receptionAccess(pool,e,ch,id);
    const customer=access.source.lead_id?(access.profile.id??access.source.lead_id):null;
    const result=await readReceptionConversions(pool,customer,{channel:ch,id},event);
    if(!result.events.length)invalid('monitor_evidence_unavailable',404);
    r.json({event:result.events[0]});
  }));
  app.get(monitorApi+'/review/:channel/:thread/:message',wrap(async(q,r)=>{
    const e=await actor(q);
    const {leadId,...result}=await reviewEvidence(pool,e,channel(q.params.channel),ref(q.params.thread),ref(q.params.message));
    r.json(result);
  }));
  app.post(monitorApi+'/review/:channel/:thread/:message',wrap(async(q,r)=>{
    const e=await actor(q),ch=channel(q.params.channel),thread=ref(q.params.thread),message=ref(q.params.message);
    const {verdict,categories,note,requestId}=q.body??{};
    if(!reviewVerdicts.includes(verdict)||!Array.isArray(categories)||categories.some(v=>!reviewCategories.includes(v))||
       new Set(categories).size!==categories.length||verdict==='issue'&&!categories.length||
       typeof note!=='string'||note.length>1000||typeof requestId!=='string'||!/^[-a-f0-9]{36}$/i.test(requestId))invalid('monitor_invalid_review');
    const env=waEnvironment();
    const saved=await tx(async db=>{
      const evidence=await reviewEvidence(db,e,ch,thread,message);
      return operation(db,e.id,{verdict,categories,note,requestId},{leadId:evidence.leadId??'visitor:'+thread,kind:'monitor.review:'+ch+':'+thread+':'+message},async()=>{
        if(evidence.review)invalid('monitor_review_already_saved',409);
        try{
          await db.query(`INSERT INTO consultation_monitor_reviews
            (environment,channel,conversation_id,message_id,reviewer,request_id,verdict,categories,note,created_at)
            VALUES(:p1,:p2,:p3,:p4,:p5,:p6,:p7,CAST(:p8 AS JSON),:p9,UTC_TIMESTAMP(6))`,
            [env,ch,thread,message,e.id,requestId,verdict,JSON.stringify(categories),note.trim()]);
        }catch(error:any){if(error.code==='ER_DUP_ENTRY')invalid('monitor_review_already_saved',409);throw error;}
        await db.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,'monitor.review.saved',:p2)",[e.id,{environment:env,channel:ch,thread,message,verdict,categories}]);
        return {saved:true};
      });
    });
    publishReceptionChange(ch,thread);
    r.json({saved:saved.saved});
  }));
  app.post(monitorApi+'/rules',wrap(async(q,r)=>{
    const e=await actor(q),scope=monitorScopes(e),rules=monitorRules(q.body?.rules),revision=q.body?.revision;
    if(!scope.configure)invalid('monitor_forbidden',403);
    if(!rules||!Number.isSafeInteger(revision)||revision<0)invalid('monitor_invalid_rules');
    const key=monitorRuleKey();
    const saved=await tx(async db=>operation(db,e.id,{requestId:q.body.requestId,revision,rules},{leadId:key,kind:'monitor.rules'},async()=>{
      await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE id=id',[key,{}]);
      const cur=(await db.query('SELECT value FROM portal_settings WHERE id=:p1 FOR UPDATE',[key])).rows[0]?.value;
      if((cur?.revision??0)!==revision)invalid('monitor_rules_changed',409);
      const value={revision:revision+1,rules};
      await db.query('UPDATE portal_settings SET value=:p2 WHERE id=:p1',[key,value]);
      await db.query("INSERT INTO portal_audit(actor,action,data) VALUES(:p1,'monitor.rules.saved',:p2)",[e.id,{environment:waEnvironment(),...value}]);
      return value;
    }));
    r.json({rules:saved.rules,revision:saved.revision});
  }));
}
