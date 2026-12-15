export const monitorPath = '/monitor';
export const monitorApi = '/api/crm/consultation-monitor';
export const monitorMaxDateDays=31;
export const monitorDatePresets=[1,7,14,30] as const;
export type MonitorDateRange={from:string;to:string};
export const monitorCalendarDayMs=86_400_000;

export function monitorCalendarDay(at:number){
  return new Date(at+7*3_600_000).toISOString().slice(0,10);
}

export function monitorPresetRange(days:typeof monitorDatePresets[number],now:number):MonitorDateRange {
  return {from:monitorCalendarDay(now-(days-1)*monitorCalendarDayMs),to:monitorCalendarDay(now)};
}

export function monitorDateRangeIssue({from,to}:MonitorDateRange,today:string){
  const stamp=(day:string)=>{
    const at=Date.parse(day+'T00:00:00Z');
    return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===day?at:NaN;
  };
  const start=stamp(from),end=stamp(to);
  if(!Number.isFinite(start)||!Number.isFinite(end))return 'missing';
  if(to>today||from>today)return 'future';
  if(end<start)return 'reversed';
  if(end-start>=monitorMaxDateDays*monitorCalendarDayMs)return 'too_long';
}
export const monitorTopics = ['overview', 'reception', 'ai', 'conversion', 'cost'] as const;
export type MonitorTopic = typeof monitorTopics[number];
export type MonitorChannel = 'web' | 'whatsapp';
export const monitorGroups = {
  reception: ['entry', 'replies', 'staff'],
  ai: ['models', 'quality'],
  conversion: ['leads', 'orders', 'attribution'],
  cost: ['cost'],
} as const;
export type MonitorGroup = (typeof monitorGroups)[keyof typeof monitorGroups][number];

export const monitorDefaults = {
  slowSeconds: 60, overdueSeconds: 180, staffWarningPercent: 80, windowMinutes: 30,
  sampleMinimum: 20, failureWarningPercent: 5, failureCriticalPercent: 15,
  billingMinutes: 15, conversionMinimum: 30, conversionDropPercent: 30,
};
export type MonitorRules = typeof monitorDefaults;
export const reviewVerdicts = ['pass', 'issue', 'uncertain'] as const;
export const reviewCategories = ['facts', 'answer', 'recommendation', 'next_step', 'handoff', 'boundaries'] as const;

export type MonitorPoint = {
  id: string;
  at: string;
  channel: MonitorChannel;
  thread: string;
  message?: string;
  label?: string;
  detail?: string;
  value?: number;
  simulated?: boolean;
  evidence?: {
    name: string;
    timing?:import('./whatsappTiming').ReplyTiming;
    preview?: string;
    ownerId?: string;
    eventName?: string;
    sender?: import('./deliveryHealth').SenderType;
    incidentSize?:number;
    incidentSeconds?:number;
    incident?:string;
    httpStatus?:number;
    providerCode?:number;
    requestMs?:number;
    queueMs?:number;
    attempts?: number;
    recovered?: boolean;
    waitTarget?: number;
    businessPhoneLast4?: string;
  };
};
export type MonitorMetric = {
  timings?:import('./whatsappTiming').TimingRow[];
  id: string;
  value: number | null;
  numerator?: number;
  denominator?: number;
  unit: 'count' | 'percent' | 'seconds' | 'tokens';
  series: {date: string; web: number; whatsapp: number}[];
  breakdown: {label: string; count: number}[];
};
export type MonitorIssue = {
  code: string;
  group: MonitorGroup;
  severity: 'danger' | 'warning';
  oldest: string;
  count: number;
  metric: string;
  incidents?:number;
};
export type MonitorSnapshot = {
  environment: string;
  asOf: string;
  coverageSince: string | null;
  from: string;
  to: string;
  scope: 'visible' | 'company';
  metrics: MonitorMetric[];
  issues: MonitorIssue[];
  canReview: boolean;
  canConfigure: boolean;
  rules: MonitorRules;
  revision: number;
};
export const monitorMetricGroups = {
  entry: ['new_threads', 'known_source', 'meta_direct', 'organic_web', 'via_website', 'unknown_source'],
  replies: ['inbound', 'web_completed', 'web_displayed', 'wa_sent', 'wa_delivered', 'reply_pending', 'reply_late', 'delivery_failed', 'delivery_unknown', 'staff_unknown', 'delivery_burst', 'receipt_wait', 'receipt_late', 'wa_inbound_late', 'wa_first', 'wa_ad_first', 'delivery_backlog', 'reply_coverage'],
  staff: ['ai_unattended', 'waiting_human', 'ai_support', 'staff_active', 'staff_near_due', 'staff_overdue', 'closing_window'],
  models: ['calls', 'fallback', 'call_failed', 'all_failed', 'p50', 'p95', 'failure_rate'],
  quality: ['review_samples', 'priority_samples', 'review_pass', 'review_issue', 'review_uncertain'],
  leads: ['qualified', 'anonymous', 'linked', 'reachable', 'followup', 'declined', 'identity_pending'],
  orders: ['orders', 'awaiting', 'paid', 'paid_7d', 'conversion_drop'],
  attribution: ['attributed_orders', 'meta_accepted', 'meta_blocked', 'meta_failed', 'meta_pending', 'meta_unknown', 'meta_retries', 'meta_processed', 'meta_attributed'],
  cost: ['tokens', 'billable', 'free', 'billing_missing'],
} as const;
export type MonitorMetricId = (typeof monitorMetricGroups)[MonitorGroup][number];
export const monitorMetricIds = Object.values(monitorMetricGroups).flat() as MonitorMetricId[];

export function monitorThreadUrl(channel: MonitorChannel, id: string, lang: string, focus?: {kind:'message'|'event'; id:string}) {
  const params = new URLSearchParams({lang, thread: channel + '/' + id});
  if(focus)params.set(focus.kind==='message'?'focusMessage':'focusEvent',focus.id);
  return '/inbox?' + params;
}

export function monitorRecordFocus(search:string) {
  const params=new URLSearchParams(search);
  const message=params.get('focusMessage'), event=params.get('focusEvent');
  if(message&&event)return;
  const id=message??event;
  if(id&&/^[a-zA-Z0-9_-]{1,191}$/.test(id))return {kind:message?'message' as const:'event' as const,id};
}


export function monitorRules(input: unknown): MonitorRules | undefined {
  if (!input || typeof input !== 'object') return;
  const source = input as Record<string, unknown>;
  const result = {...monitorDefaults};
  for (const key of Object.keys(result) as (keyof MonitorRules)[]) {
    if (!Number.isSafeInteger(source[key]) || Number(source[key]) < 1 || Number(source[key]) > (key.includes('Percent') ? 100 : 86400)) return;
    result[key] = Number(source[key]);
  }
  if (result.slowSeconds >= result.overdueSeconds || result.failureWarningPercent >= result.failureCriticalPercent) return;
  return result;
}
