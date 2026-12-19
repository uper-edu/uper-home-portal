import {dashboardAdSpendScale,dashboardDate} from './crmOperationsDashboard';

/** Each column is one Ads Manager metric. Purchase is only the website Purchase event. Messaging conversations are not purchases. */
export const metaConversionColumnsConfirmed=true;

export const metaPerformanceActionTypes={
  landingPageViews:'landing_page_view',
  contentViews:'omni_view_content',
  leads:'lead',
  checkoutsInitiated:'omni_initiated_checkout',
  messagingConversations:'onsite_conversion.messaging_conversation_started_7d',
  purchases:'offsite_conversion.fb_pixel_purchase',
} as const;

export type MetaPerformanceActionKey=keyof typeof metaPerformanceActionTypes;
export type MetaPerformanceActions=Record<string,number>;
export type MetaPerformanceBudgetPeriod='daily'|'lifetime';

export type MetaPerformanceAd={
  campaignId:string;campaignName:string;adsetId:string;adsetName:string;adId:string;adName:string;
  delivery:string;budget:number|null;budgetPeriod:MetaPerformanceBudgetPeriod|null;
  spend:number|null;impressions:number|null;linkClicks:number|null;cpm:string|null;ctr:string|null;cpc:string|null;
  actions:MetaPerformanceActions|null;
};

export type MetaPerformanceSnapshot={
  from:string;to:string;currency:string;accountId:string;accountName:string;extractedAt:string;
  accountSpend:number;impressions:number;linkClicks:number;cpm:string;ctr:string;cpc:string;
  actions:MetaPerformanceActions;ads:MetaPerformanceAd[];digest:string;
  syncError?:string;syncFailedAt?:string;
};

export type MetaReportedCounts={leads:number;checkouts:number;purchases:number};
export type MetaPerformanceView={
  from:string;to:string;digest?:string;available:boolean;currency:string;accountId:string;
  totals:{
    spend:number|null;impressions:number|null;linkClicks:number|null;cpm:string|null;ctr:string|null;cpc:string|null;
    landingPageViews:number|null;contentViews:number|null;leads:number|null;checkouts:number|null;messagingConversations:number|null;purchases:number|null;
  };
  rows:Array<MetaPerformanceAd&{
    landingPageViews:number|null;contentViews:number|null;leads:number|null;checkouts:number|null;messagingConversations:number|null;purchases:number|null;
    our:MetaReportedCounts;
  }>;
  unassigned:MetaReportedCounts;
  ourTotals:MetaReportedCounts;
  partial:boolean;
  unsynced?:boolean;
};

const emptyCounts=():MetaReportedCounts=>({leads:0,checkouts:0,purchases:0});
const addCount=(total:MetaReportedCounts,name:string)=>{
  if(name==='Lead')total.leads++;
  else if(name==='InitiateCheckout')total.checkouts++;
  else if(name==='Purchase')total.purchases++;
};

export function jakartaInstant(date:string,end=false){
  const time=Date.parse(date+'T00:00:00+07:00');
  if(!Number.isFinite(time))throw Error('report_invalid');
  return new Date(time+(end?86_400_000:0));
}

/** One Meta time_range. A range ending today stays open and must not be saved as a completed total. */
export function metaPerformanceSelection(from:string,to:string,now=Date.now()){
  const today=dashboardDate(now);
  const parse=(date:string)=>{
    const time=Date.parse(date+'T00:00:00+07:00');
    if(!Number.isFinite(time)||dashboardDate(time)!==date)throw Error('report_invalid');
    return time;
  };
  const start=parse(from),end=parse(to);
  if(start>end||end-start>=93*86_400_000||to>today)throw Error('report_invalid');
  return {from,to,open:to===today};
}

/** Built-in comparison range: the last seven Jakarta dates, including today. */
export function metaPerformanceDefaultRange(now=Date.now()){
  const today=dashboardDate(now);
  const from=dashboardDate(Date.parse(today+'T00:00:00+07:00')-6*86_400_000);
  return metaPerformanceSelection(from,today,now);
}

export function conversionMetric(actions:MetaPerformanceActions|null,key:MetaPerformanceActionKey,confirmed:boolean,expected?:number){
  if(!confirmed)return null;
  if(!actions)return null;
  const type=metaPerformanceActionTypes[key];
  const value=actions[type]??0;
  if(expected!==undefined&&value!==expected)return null;
  return value;
}

export function presentMetaPerformance(snapshot:MetaPerformanceSnapshot|null,reported:{byAd:Map<string,MetaReportedCounts>;unassigned:MetaReportedCounts},
  options:{confirmed?:boolean;expected?:Partial<Record<MetaPerformanceActionKey,number>>;partial?:boolean}={}):MetaPerformanceView{
  const confirmed=options.confirmed??metaConversionColumnsConfirmed;
  const partial=options.partial??false;
  const blank={spend:null,impressions:null,linkClicks:null,cpm:null,ctr:null,cpc:null,landingPageViews:null,contentViews:null,leads:null,checkouts:null,messagingConversations:null,purchases:null};
  if(!snapshot)return {from:'',to:'',available:false,currency:'',accountId:'',totals:blank,rows:[],unassigned:emptyCounts(),ourTotals:emptyCounts(),partial};
  const metric=(actions:MetaPerformanceActions|null,key:MetaPerformanceActionKey)=>conversionMetric(actions,key,confirmed,options.expected?.[key]);
  const ourTotals=emptyCounts();
  const rows=snapshot.ads.map(ad=>{
    const our=reported.byAd.get(ad.adId)??emptyCounts();
    ourTotals.leads+=our.leads;ourTotals.checkouts+=our.checkouts;ourTotals.purchases+=our.purchases;
    return {...ad,landingPageViews:metric(ad.actions,'landingPageViews'),contentViews:metric(ad.actions,'contentViews'),
      leads:metric(ad.actions,'leads'),checkouts:metric(ad.actions,'checkoutsInitiated'),
      messagingConversations:metric(ad.actions,'messagingConversations'),purchases:metric(ad.actions,'purchases'),our};
  });
  return {from:snapshot.from,to:snapshot.to,digest:snapshot.digest,available:true,currency:snapshot.currency,accountId:snapshot.accountId,rows,unassigned:reported.unassigned,ourTotals,totals:{
    spend:snapshot.accountSpend,impressions:snapshot.impressions,linkClicks:snapshot.linkClicks,cpm:snapshot.cpm,ctr:snapshot.ctr,cpc:snapshot.cpc,
    landingPageViews:metric(snapshot.actions,'landingPageViews'),contentViews:metric(snapshot.actions,'contentViews'),
    leads:metric(snapshot.actions,'leads'),checkouts:metric(snapshot.actions,'checkoutsInitiated'),
    messagingConversations:metric(snapshot.actions,'messagingConversations'),purchases:metric(snapshot.actions,'purchases'),
  },partial};
}

export const metaPerformanceMoney=dashboardAdSpendScale;
