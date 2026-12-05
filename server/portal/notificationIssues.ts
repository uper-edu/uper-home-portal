import {invalid} from './trustWorkflow.ts';
import type {LarkDeliveryReason} from '../../src/utils/larkDeliveryDiagnostics.ts';
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:any[]}>};
export type NotificationReadiness={missingReferences:any[];channels:any[];businessContext:{enabled:boolean;isolated:boolean}};
export function notificationConfigurationIssues(ready:NotificationReadiness){
 const groups=new Map<string,{channel:string;reason:LarkDeliveryReason;policies:{id:string;event:string}[]}>();
 const add=(channel:string,reason:LarkDeliveryReason,refs:any[])=>{
  const key=JSON.stringify([channel,reason]);
  const row=groups.get(key)??{channel,reason,policies:[]};
  for(const ref of refs)if(!row.policies.some(p=>p.id===ref.id))row.policies.push({id:ref.id,event:ref.event});
  groups.set(key,row);
 };
 const enabled=ready.missingReferences.filter(r=>r.enabled!==false&&r.enabled!==0);
 for(const ref of enabled)add(ref.channel,'missing_channel',[ref]);
 for(const channel of ready.channels){
  if(channel.mode!=='live')continue;
  for(const reason of channel.businessDelivery?.configurationIssues??[])
   add(channel.id,reason,channel.policies??[]);
 }
 return [...groups.values()];
}
const stamp=(v:unknown)=>v instanceof Date?v.toISOString():String(v??'');
/** Day boundaries are operating dates, never viewer-local instants. */
export function notificationIssueWindow(day:string,now=Date.now()){
 const start=Date.parse(day+'T00:00:00+07:00');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(start)||new Date(start+7*3600000).toISOString().slice(0,10)!==day||start>now)invalid('notification_issue_invalid',400);
 return {start:new Date(start),end:new Date(Math.min(now,start+86400000))};
}
export async function readNotificationIssues(c:Client,ready:NotificationReadiness,params:URLSearchParams,now=Date.now()){
 const day=params.get('day')??new Date(now+7*3600000).toISOString().slice(0,10),window=notificationIssueWindow(day,now);
 const view=params.get('view')??'failed';if(!['failed','unknown','history'].includes(view))invalid('notification_issue_invalid',400);
 const cursor=params.get('cursor')??'',channel=params.get('channel')??'',reason=params.get('reason')??'';
 if(cursor.length>191||channel.length>191||reason.length>64)invalid('notification_issue_invalid',400);
 // Aggregate all matching jobs on the server; historical holds remain evidence, not retry candidates.
 const grouped=(await c.query(`SELECT j.state,j.channel,j.recipient,
  CASE WHEN j.result LIKE '%429%' THEN 'rate_limit' WHEN j.result LIKE '%timeout%' OR j.result LIKE '%Timeout%' THEN 'timeout'
   WHEN j.result LIKE '%11232%' THEN 'provider_11232' ELSE 'delivery_error' END AS reason,
  COUNT(*) AS jobs,COALESCE(SUM(j.attempts),0) AS attempts,
  MIN(j.completed_at) AS firstAt,MAX(j.completed_at) AS lastAt,
  SUM(j.completed_at IS NULL) AS timeUnknown
  FROM notification_jobs j WHERE j.state IN ('failed','unknown') AND
   (j.state='unknown' OR j.completed_at>=:p1 AND j.completed_at<:p2)
  GROUP BY j.state,j.channel,j.recipient,reason`,[window.start,window.end])).rows;
 const where=`j.state IN ('failed','unknown') AND (:p1='history' OR :p1='unknown' AND j.state='unknown' OR :p1='failed' AND j.state='failed' AND j.completed_at>=:p2 AND j.completed_at<:p3)
  AND (:p4='' OR j.id<:p4) AND (:p5='' OR j.recipient=:p5)
  AND (:p6='' OR CASE WHEN j.result LIKE '%429%' THEN 'rate_limit' WHEN j.result LIKE '%timeout%' OR j.result LIKE '%Timeout%' THEN 'timeout' WHEN j.result LIKE '%11232%' THEN 'provider_11232' ELSE 'delivery_error' END=:p6)`;
 const rows=(await c.query(`SELECT j.id,j.event_id,j.rule_id,j.channel,j.recipient,j.state,j.attempts,j.due_at,j.completed_at,
  EXISTS(SELECT 1 FROM notification_migration_holds h WHERE h.kind='job' AND h.id=j.id) AS historicalHold,
  CASE WHEN j.result LIKE '%429%' THEN 'rate_limit' WHEN j.result LIKE '%timeout%' OR j.result LIKE '%Timeout%' THEN 'timeout' WHEN j.result LIKE '%11232%' THEN 'provider_11232' ELSE 'delivery_error' END AS reason
  FROM notification_jobs j WHERE ${where} ORDER BY j.id DESC LIMIT 51`,[view,window.start,window.end,cursor,channel,reason])).rows;
 const counts=(await c.query(`SELECT COUNT(*) AS total FROM notification_jobs j WHERE ${where.replace("AND (:p4='' OR j.id<:p4)",'')}`,[view,window.start,window.end,cursor,channel,reason])).rows[0];
 const groups=grouped.map(r=>({...r,jobs:Number(r.jobs),attempts:Number(r.attempts),timeUnknown:Number(r.timeUnknown),firstAt:stamp(r.firstAt),lastAt:stamp(r.lastAt)}));
 return {asOf:new Date(now).toISOString(),day,timezone:'Asia/Jakarta',view,configuration:notificationConfigurationIssues(ready),businessContext:ready.businessContext,
  groups,failed:groups.filter(r=>r.state==='failed').reduce((s,r)=>s+r.jobs,0),unknown:groups.filter(r=>r.state==='unknown').reduce((s,r)=>s+r.jobs,0),
  total:Number(counts.total),rows:rows.slice(0,50).map(r=>({...r,due_at:stamp(r.due_at),completed_at:r.completed_at?stamp(r.completed_at):null})),next:rows.length>50?rows[49].id:null};
}
