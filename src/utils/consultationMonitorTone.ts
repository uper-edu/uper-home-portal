import type {MonitorIssue,MonitorMetric,MonitorMetricId} from './consultationMonitor';

export type MonitorTone='danger'|'warning'|'success'|'info';
const danger=new Set<MonitorMetricId>(['delivery_burst','reply_late','delivery_failed','staff_overdue','call_failed','all_failed','meta_failed']);
const warning=new Set<MonitorMetricId>(['staff_unknown','ai_unattended','delivery_backlog','unknown_source','reply_pending','delivery_unknown','waiting_human','ai_support',
  'staff_near_due','closing_window','review_issue','review_uncertain','identity_pending','awaiting','meta_pending','meta_unknown','billing_missing']);
const success=new Set<MonitorMetricId>(['web_displayed','wa_delivered','review_pass','paid','meta_accepted']);
const info=new Set<MonitorMetricId>(['staff_active','meta_blocked']);

export function monitorMetricTone(metric:Pick<MonitorMetric,'id'|'value'|'denominator'>,issues:readonly MonitorIssue[]):MonitorTone|undefined{
  if(metric.value===null)return undefined;
  const id=metric.id as MonitorMetricId;
  const issue=issues.find(issue=>issue.code===id);
  if(issue)return issue.severity;
  if(id==='reply_coverage'&&metric.denominator&&metric.value<100)return 'warning';
  if(id==='failure_rate'&&metric.value>0)return 'warning';
  if(metric.value<=0)return undefined;
  if(danger.has(id))return 'danger';
  if(warning.has(id))return 'warning';
  if(success.has(id))return 'success';
  if(info.has(id))return 'info';
}

export const isMonitorRisk=(tone:MonitorTone|undefined)=>tone==='danger'||tone==='warning';

export function highestMonitorRisk(tones:readonly (MonitorTone|undefined)[]){
  return tones.includes('danger')?'danger':tones.includes('warning')?'warning':undefined;
}
