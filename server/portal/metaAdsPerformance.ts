import {loadJourneyAsset,referralAsset} from './journeyMedia.ts';
import {journeyText} from '../../src/utils/customerJourney.ts';
import {reportFailure} from '../failures.ts';
import {createHash} from 'node:crypto';
import {dashboardAdSpendScale,dashboardDate,dashboardReportingDates} from '../../src/utils/crmOperationsDashboard.ts';
import {metaAdsAccountId,validMetaAdsAccountId} from '../../src/utils/metaAdsIntegration.ts';
import {jakartaInstant,metaPerformanceSelection,type MetaPerformanceActions,type MetaPerformanceAd,type MetaPerformanceBudgetPeriod,type MetaPerformanceSnapshot,type MetaReportedCounts} from '../../src/utils/metaAdsPerformance.ts';
import {credentialSlot,credentialSource,credentialState,type CredentialClient} from './integrationCredentials.ts';
import {metaAdsCredentialTarget,metaGraphVersion} from './metaAdsCredential.ts';

type Environment='dev'|'test'|'prod';
type Store={db:CredentialClient;transaction:<T>(work:(db:CredentialClient)=>Promise<T>)=>Promise<T>;lock:<T>(work:()=>Promise<T>)=>Promise<T>};
const rangeKey=(env:Environment,accountId:string,from:string,to:string)=>`meta_ads_range_v1:${env}:${accountId}:${from}:${to}`;
const todayKey=(env:Environment,accountId:string,day:string)=>`meta_ads_today_v1:${env}:${accountId}:${day}`;
const openKey=(env:Environment,accountId:string,from:string,to:string)=>`meta_ads_open_v1:${env}:${accountId}:${from}:${to}`;
export const metaPerformanceTodayFreshMs=15*60*1000;
export function performanceTodayDue(extractedAt:string|undefined,now:number){
  const at=Date.parse(extractedAt??'');
  return !Number.isFinite(at)||now-at>=metaPerformanceTodayFreshMs;
}
export function missingMetaPerformanceSync(input:{rangeReady:boolean;todayReady:boolean;from:string;to:string}){
  return {range:!input.rangeReady&&input.from<=input.to,today:!input.todayReady};
}
const currencyOffsets:Record<string,number>={IDR:1,USD:100,EUR:100};
const reportedEvents=['Lead','InitiateCheckout','Purchase'] as const;
const fail=(code:string):never=>{throw Error(code);};

function amount(raw:unknown){
  if(typeof raw!=='string'||!/^\d{1,11}(?:\.\d{1,4})?$/.test(raw))return fail('report_invalid');
  const [whole,fraction='']=raw.split('.');
  const result=Number(whole)*dashboardAdSpendScale+Number(fraction.padEnd(4,'0'));
  if(!Number.isSafeInteger(result))return fail('report_invalid');
  return result;
}
function count(raw:unknown){
  if(typeof raw!=='string'||!/^\d{1,12}$/.test(raw))return fail('report_invalid');
  const result=Number(raw);
  if(!Number.isSafeInteger(result))return fail('report_invalid');
  return result;
}
function ratio(raw:unknown){
  if(typeof raw!=='string'||!/^\d{1,11}(?:\.\d{1,6})?$/.test(raw))return fail('report_invalid');
  return raw;
}
const objectId=(value:unknown)=>typeof value==='string'&&validMetaAdsAccountId(value)?value:fail('report_invalid');
function label(value:unknown){
  if(typeof value!=='string'||!value.trim()||value.length>512||/[\x00-\x1f\x7f]/.test(value))return fail('report_invalid');
  return value;
}
function actionsOf(raw:unknown):MetaPerformanceActions{
  const result:MetaPerformanceActions={};
  if(raw==null)return result;
  if(!Array.isArray(raw))return fail('report_invalid');
  for(const item of raw){
    if(!item||typeof item.action_type!=='string'||!/^[a-z0-9_.]{1,80}$/.test(item.action_type))return fail('report_invalid');
    result[item.action_type]=count(String(item.value));
  }
  return result;
}
function budgetOf(raw:unknown,currency:string){
  if(raw==null||raw==='')return null;
  if(typeof raw!=='string'||!/^\d{1,15}$/.test(raw))return fail('report_invalid');
  const offset=currencyOffsets[currency];
  if(!offset)return null;
  const minor=Number(raw);
  if(minor%offset!==0)return fail('report_invalid');
  const scaled=minor/offset*dashboardAdSpendScale;
  if(!Number.isSafeInteger(scaled))return fail('report_invalid');
  return scaled;
}

async function graphGet(accountId:string,key:string,node:string,params:Record<string,string>,request:typeof fetch){
  const url=new URL(`https://graph.facebook.com/${metaGraphVersion}/${node}`);
  url.search=new URLSearchParams(params).toString();
  let response:Response,body:any;
  try{response=await request(url,{method:'GET',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(90000)});}
  catch{return fail('provider_unavailable');}
  try{body=await response.json();}catch{return fail('provider_unavailable');}
  if(!response.ok||body?.error){
    const code=body?.error?.code;
    return fail(code===190||response.status===401?'token_rejected':code===10||code===200||response.status===403?'permission_denied':
      [4,17,32,613,80004].includes(code)||response.status===429?'rate_limited':'provider_unavailable');
  }
  if(JSON.stringify(body).includes(key))return fail('report_invalid');
  return body;
}
async function pages(accountId:string,key:string,node:string,params:Record<string,string>,request:typeof fetch){
  const rows:any[]=[],cursors=new Set<string>();
  for(let page=0;page<100;page++){
    const report=await graphGet(accountId,key,node,params,request);
    if(!Array.isArray(report?.data)||report.data.length>1000)return fail('report_invalid');
    rows.push(...report.data);
    if(!report.paging?.next)return rows;
    const after=report.paging?.cursors?.after;
    if(typeof after!=='string'||!after||cursors.has(after))return fail('report_incomplete');
    cursors.add(after);params.after=after;
  }
  return fail('report_incomplete');
}

export async function fetchMetaPerformance(accountId:string,key:string,from:string,to:string,now=Date.now(),request:typeof fetch=fetch,options:{allowCurrentDay?:boolean;allowOpen?:boolean}={}):Promise<MetaPerformanceSnapshot>{
  if(!validMetaAdsAccountId(accountId)||!key)return fail('credential_missing');
  if(options.allowCurrentDay){
    const today=dashboardDate(now);
    if(from!==today||to!==today||dashboardDate(Date.parse(today+'T00:00:00+07:00'))!==today)return fail('report_invalid');
  }else if(options.allowOpen){
    try{const selection=metaPerformanceSelection(from,to,now);if(!selection.open)return fail('report_invalid');}
    catch{return fail('report_invalid');}
  }else dashboardReportingDates(from,to,now);
  const account=await graphGet(accountId,key,'act_'+accountId,{fields:'id,account_id,name,currency,timezone_name'},request);
  if(account?.account_id!==accountId||account?.id!=='act_'+accountId||!/^[A-Z]{3}$/.test(account?.currency??''))return fail('account_invalid');
  if(account.timezone_name!=='Asia/Jakarta')return fail('account_timezone');
  const currency=account.currency as string;
  const ads=await pages(accountId,key,'act_'+accountId+'/ads',{fields:'id,name,effective_status,campaign_id,adset_id,campaign{id,name},adset{id,name,daily_budget,lifetime_budget}',limit:'200'},request);
  const insightFields=['campaign_id','campaign_name','adset_id','adset_name','ad_id','ad_name','spend','impressions','inline_link_clicks','cpm','inline_link_click_ctr','cost_per_inline_link_click','actions'].join(',');
  const range=JSON.stringify({since:from,until:to});
  const adInsights=await pages(accountId,key,'act_'+accountId+'/insights',{level:'ad',time_range:range,limit:'500',fields:insightFields},request);
  let accountInsights=await pages(accountId,key,'act_'+accountId+'/insights',{level:'account',time_range:range,limit:'5',fields:'spend,impressions,inline_link_clicks,cpm,inline_link_click_ctr,cost_per_inline_link_click,actions'},request);
  if(accountInsights.length===0&&(options.allowCurrentDay||options.allowOpen))accountInsights=[{spend:'0',impressions:'0',inline_link_clicks:'0',cpm:'0',inline_link_click_ctr:'0',cost_per_inline_link_click:'0'}];
  if(accountInsights.length!==1)return fail('report_invalid');
  const seen=new Set<string>();
  const insightByAd=new Map<string,any>();
  for(const row of adInsights){
    if(row?.date_start!==from||row?.date_stop!==to||row?.account_id&&row.account_id!==accountId)return fail('report_invalid');
    const id=objectId(row.ad_id);
    if(seen.has(id))return fail('report_invalid');
    seen.add(id);insightByAd.set(id,row);
  }
  const adRows:MetaPerformanceAd[]=[];
  const adSeen=new Set<string>();
  for(const ad of ads){
    const adId=objectId(ad?.id);
    if(adSeen.has(adId))return fail('report_invalid');
    adSeen.add(adId);
    const campaignId=objectId(ad?.campaign?.id??ad?.campaign_id);
    const adsetId=objectId(ad?.adset?.id??ad?.adset_id);
    const insight=insightByAd.get(adId);
    if(insight&&(objectId(insight.campaign_id)!==campaignId||objectId(insight.adset_id)!==adsetId))return fail('report_invalid');
    const daily=budgetOf(ad?.adset?.daily_budget,currency);
    const lifetime=budgetOf(ad?.adset?.lifetime_budget,currency);
    const budget=daily??lifetime;
    const budgetPeriod:MetaPerformanceBudgetPeriod|null=daily!=null?'daily':lifetime!=null?'lifetime':null;
    adRows.push({
      campaignId,campaignName:label(ad?.campaign?.name??insight?.campaign_name??''),
      adsetId,adsetName:label(ad?.adset?.name??insight?.adset_name??''),
      adId,adName:label(ad?.name),delivery:label(ad?.effective_status??'UNKNOWN'),
      budget,budgetPeriod,
      spend:insight?amount(String(insight.spend)):null,
      impressions:insight?count(String(insight.impressions??'0')):null,
      linkClicks:insight?count(String(insight.inline_link_clicks??'0')):null,
      cpm:insight?.cpm==null?null:ratio(String(insight.cpm)),ctr:insight?.inline_link_click_ctr==null?null:ratio(String(insight.inline_link_click_ctr)),cpc:insight?.cost_per_inline_link_click==null?null:ratio(String(insight.cost_per_inline_link_click)),
      actions:insight?actionsOf(insight.actions):null,
    });
  }
  adRows.sort((a,b)=>a.adId.localeCompare(b.adId));
  const accountRow=accountInsights[0];
  const snapshot:MetaPerformanceSnapshot={
    from,to,currency,accountId,accountName:label(account.name),extractedAt:new Date(now).toISOString(),
    accountSpend:amount(String(accountRow.spend)),impressions:count(String(accountRow.impressions)),
    linkClicks:count(String(accountRow.inline_link_clicks??'0')),cpm:ratio(String(accountRow.cpm)),
    ctr:ratio(String(accountRow.inline_link_click_ctr)),cpc:ratio(String(accountRow.cost_per_inline_link_click)),
    actions:actionsOf(accountRow.actions),ads:adRows,digest:'',
  };
  snapshot.digest=createHash('sha256').update(JSON.stringify({...snapshot,extractedAt:'',digest:''})).digest('hex');
  return snapshot;
}

async function activeCredential(db:CredentialClient,env:Environment){
  const slot=credentialSlot('meta-ads','default',env),state=await credentialState(db,slot);
  const current=credentialSource(state,slot,metaAdsCredentialTarget(),()=>undefined);
  if(current.source!=='managed'||!current.value?.key||!current.value.accountId)return fail('credential_missing');
  if(current.value.expiresAt&&Date.parse(current.value.expiresAt)<=Date.now())return fail('credential_expired');
  return {version:state.active!.id,accountId:metaAdsAccountId(current.value.accountId),key:current.value.key};
}

export function performanceSyncRange(now:number){
  const today=dashboardDate(now);
  const todayStart=Date.parse(today+'T00:00:00+07:00');
  const to=dashboardDate(todayStart-1);
  const from=to.slice(0,7)+'-01';
  return from<=to?{from,to}:undefined;
}

export async function syncMetaPerformance(store:Store,env:Environment,{clock=Date.now,request=fetch,from,to}:{clock?:()=>number;request?:typeof fetch;from?:string;to?:string}={}){
  return store.lock(async()=>{
    const now=clock();
    const range=from&&to?{from,to}:performanceSyncRange(now);
    if(!range)return {skipped:true};
    try{
      const credential=await activeCredential(store.db,env);
      const snapshot=await fetchMetaPerformance(credential.accountId,credential.key,range.from,range.to,now,request);
      let changed=false;
      await store.transaction(async db=>{
        if((await activeCredential(db,env)).version!==credential.version)return fail('credential_changed');
        const key=rangeKey(env,snapshot.accountId,snapshot.from,snapshot.to);
        const old=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',[key])).rows[0]?.value as MetaPerformanceSnapshot|undefined;
        if(old?.digest===snapshot.digest)return;
        if(old&&old.extractedAt>snapshot.extractedAt)return fail('report_invalid');
        await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[key,snapshot]);
        changed=true;
      });
      return {skipped:false,from:range.from,to:range.to,changed};
    }catch(error){
      const code=(error as Error)?.message;
      return {skipped:false,error:performanceSyncError(code)};
    }
  });
}
const performanceSyncCodes=new Set(['credential_missing','credential_expired','credential_changed','account_timezone','account_invalid','permission_denied','token_rejected','rate_limited','provider_unavailable','report_invalid','report_incomplete']);
const performanceSyncError=(code:string|undefined)=>performanceSyncCodes.has(code??'')?code!:'sync_failed';

export async function syncMetaPerformanceToday(store:Store,env:Environment,{clock=Date.now,request=fetch,force=false}:{clock?:()=>number;request?:typeof fetch;force?:boolean}={}){
  return store.lock(async()=>{
    const now=clock();
    const day=dashboardDate(now);
    try{
      const credential=await activeCredential(store.db,env);
      const key=todayKey(env,credential.accountId,day);
      const existing=(await store.db.query('SELECT value FROM portal_settings WHERE id=:p1',[key])).rows[0]?.value as MetaPerformanceSnapshot|undefined;
      if(!force&&existing&&!performanceTodayDue(existing.extractedAt,now))return {skipped:true,from:day,to:day};
      const snapshot=await fetchMetaPerformance(credential.accountId,credential.key,day,day,now,request,{allowCurrentDay:true});
      let changed=false;
      await store.transaction(async db=>{
        if((await activeCredential(db,env)).version!==credential.version)return fail('credential_changed');
        const old=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',[key])).rows[0]?.value as MetaPerformanceSnapshot|undefined;
        if(old?.digest===snapshot.digest){
          if(old.extractedAt!==snapshot.extractedAt)await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[key,{...old,extractedAt:snapshot.extractedAt}]);
          return;
        }
        if(old&&old.extractedAt>snapshot.extractedAt)return fail('report_invalid');
        await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[key,snapshot]);
        changed=true;
      });
      return {skipped:false,from:day,to:day,changed};
    }catch(error){
      return {skipped:false,from:day,to:day,error:performanceSyncError((error as Error)?.message)};
    }
  });
}

const emptyCounts=():MetaReportedCounts=>({leads:0,checkouts:0,purchases:0});
export function assignReportedEvents(ads:MetaPerformanceAd[],events:Array<{id:string;eventName:string;mode?:string;state?:string;occurredAt:number;source:any}>,from:string,to:string){
  const start=jakartaInstant(from).getTime(),end=jakartaInstant(to,true).getTime();
  const byId=new Map(ads.map(ad=>[ad.adId,ad]));
  const seen=new Set<string>();
  const byAd=new Map<string,MetaReportedCounts>();
  const unassigned=emptyCounts();
  for(const event of events){
    if(seen.has(event.id))continue;
    if(event.mode&&event.mode!=='live')continue;
    if(event.state&&event.state!=='accepted')continue;
    if(!reportedEvents.includes(event.eventName as typeof reportedEvents[number])||event.eventName==='UPERConnectionCheck')continue;
    if(!Number.isFinite(event.occurredAt)||event.occurredAt<start||event.occurredAt>=end)continue;
    seen.add(event.id);
    const source=event.source??{};
    const parameters=source.parameters??{};
    const ad=typeof parameters.meta_ad_id==='string'?byId.get(parameters.meta_ad_id):undefined;
    const conflicts=Array.isArray(source.conflicts)?source.conflicts:[];
    const matched=source.status==='verified'&&conflicts.length===0&&ad
      &&(!parameters.meta_campaign_id||parameters.meta_campaign_id===ad.campaignId)
      &&(!parameters.meta_adset_id||parameters.meta_adset_id===ad.adsetId);
    const bucket=matched?(byAd.get(ad.adId)??emptyCounts()):unassigned;
    if(event.eventName==='Lead')bucket.leads++;
    else if(event.eventName==='InitiateCheckout')bucket.checkouts++;
    else bucket.purchases++;
    if(matched)byAd.set(ad!.adId,bucket);
  }
  return {byAd,unassigned};
}

async function reportedFor(db:CredentialClient,env:Environment,ads:MetaPerformanceAd[],from:string,to:string){
  const rows=(await db.query(`SELECT e.id,e.event_name,e.mode,e.state,e.occurred_at,t.first_source
    FROM meta_conversion_events e LEFT JOIN meta_conversion_touches t ON t.environment=e.environment AND t.id=e.touch_id
    WHERE e.environment=:p1 AND e.mode='live' AND e.state='accepted' AND e.event_name IN ('Lead','InitiateCheckout','Purchase')
      AND e.occurred_at>=:p2 AND e.occurred_at<:p3`,[env,jakartaInstant(from),jakartaInstant(to,true)])).rows;
  return assignReportedEvents(ads,rows.map(row=>({
    id:String(row.id),eventName:String(row.event_name),mode:row.mode,state:row.state,
    occurredAt:row.occurred_at instanceof Date?row.occurred_at.getTime():Date.parse(row.occurred_at),
    source:row.first_source,
  })),from,to);
}
const unread=()=>({snapshot:null as MetaPerformanceSnapshot|null,reported:{byAd:new Map<string,MetaReportedCounts>(),unassigned:emptyCounts()}});
export async function readMetaPerformance(db:CredentialClient,env:Environment,from:string,to:string){
  if(from>to)return unread();
  let accountId='';
  try{accountId=(await activeCredential(db,env)).accountId;}catch{return unread();}
  const snapshot=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',[rangeKey(env,accountId,from,to)])).rows[0]?.value as MetaPerformanceSnapshot|undefined;
  if(!snapshot||snapshot.accountId!==accountId)return unread();
  return {snapshot,reported:await reportedFor(db,env,snapshot.ads,from,to)};
}
export async function readMetaPerformanceToday(db:CredentialClient,env:Environment,now=Date.now()){
  const day=dashboardDate(now);
  let accountId='';
  try{accountId=(await activeCredential(db,env)).accountId;}catch{return {day,snapshot:null as MetaPerformanceSnapshot|null,reported:{byAd:new Map<string,MetaReportedCounts>(),unassigned:emptyCounts()}};}
  const snapshot=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',[todayKey(env,accountId,day)])).rows[0]?.value as MetaPerformanceSnapshot|undefined;
  if(!snapshot||snapshot.accountId!==accountId||snapshot.from!==day||snapshot.to!==day)return {day,snapshot:null,reported:{byAd:new Map(),unassigned:emptyCounts()}};
  return {day,snapshot,reported:await reportedFor(db,env,snapshot.ads,day,day)};
}

const savedSnapshot=(value:MetaPerformanceSnapshot)=>{
  const saved={...value};
  delete saved.syncError;
  delete saved.syncFailedAt;
  return saved;
};
export async function syncMetaPerformanceOpen(store:Store,env:Environment,from:string,to:string,{clock=Date.now,request=fetch}:{clock?:()=>number;request?:typeof fetch}={}){
  return store.lock(async()=>{
    const now=clock();
    let selection:{from:string;to:string;open:boolean};
    try{selection=metaPerformanceSelection(from,to,now);}catch(error){return {skipped:false,from,to,error:performanceSyncError((error as Error)?.message)};}
    if(!selection.open||from===to)return {skipped:false,from,to,error:'report_invalid'};
    const markFailure=async(code:string)=>{
      try{
        const credential=await activeCredential(store.db,env);
        const key=openKey(env,credential.accountId,from,to);
        const old=(await store.db.query('SELECT value FROM portal_settings WHERE id=:p1',[key])).rows[0]?.value as MetaPerformanceSnapshot|undefined;
        if(!old)return;
        await store.db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[key,{...old,syncError:code,syncFailedAt:new Date(now).toISOString()}]);
      }catch(error){reportFailure('meta.snapshot_refresh_failed',error,'warn');/* The failed read must keep the previous snapshot. */}
    };
    try{
      const credential=await activeCredential(store.db,env);
      const key=openKey(env,credential.accountId,from,to);
      const existing=(await store.db.query('SELECT value FROM portal_settings WHERE id=:p1',[key])).rows[0]?.value as MetaPerformanceSnapshot|undefined;
      if(existing&&existing.accountId===credential.accountId&&existing.from===from&&existing.to===to){
        if(existing.syncError){if(!performanceTodayDue(existing.syncFailedAt,now))return {skipped:true,from,to};}
        else if(!performanceTodayDue(existing.extractedAt,now))return {skipped:true,from,to};
      }
      const snapshot=await fetchMetaPerformance(credential.accountId,credential.key,from,to,now,request,{allowOpen:true});
      let changed=false;
      await store.transaction(async db=>{
        if((await activeCredential(db,env)).version!==credential.version)return fail('credential_changed');
        const old=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',[key])).rows[0]?.value as MetaPerformanceSnapshot|undefined;
        if(old?.digest===snapshot.digest){
          const next=savedSnapshot({...old,extractedAt:snapshot.extractedAt});
          if(old.extractedAt!==snapshot.extractedAt||old.syncError)await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[key,next]);
          return;
        }
        if(old&&old.extractedAt>snapshot.extractedAt)return fail('report_invalid');
        await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[key,snapshot]);
        changed=true;
      });
      return {skipped:false,from,to,changed};
    }catch(error){
      const code=performanceSyncError((error as Error)?.message);
      await markFailure(code);
      return {skipped:false,from,to,error:code};
    }
  });
}

export async function readMetaPerformanceOpen(db:CredentialClient,env:Environment,from:string,to:string){
  let accountId='';
  try{accountId=(await activeCredential(db,env)).accountId;}catch{return unread();}
  const snapshot=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',[openKey(env,accountId,from,to)])).rows[0]?.value as MetaPerformanceSnapshot|undefined;
  if(!snapshot||snapshot.accountId!==accountId||snapshot.from!==from||snapshot.to!==to)return unread();
  return {snapshot,reported:await reportedFor(db,env,snapshot.ads,from,to)};
}
export async function readMetaPerformanceSelection(db:CredentialClient,env:Environment,from:string,to:string,now=Date.now()){
  const selection=metaPerformanceSelection(from,to,now);
  if(!selection.open)return {...await readMetaPerformance(db,env,from,to),open:false};
  if(from===to){
    const today=await readMetaPerformanceToday(db,env,now);
    return {snapshot:today.snapshot,reported:today.reported,open:true};
  }
  return {...await readMetaPerformanceOpen(db,env,from,to),open:true};
}

/** Explicit, authenticated drilldown only. Aggregate delivery never enriches a person's source. */
export async function journeyAdBreakdown(db:CredentialClient,env:Environment,snapshot:MetaPerformanceSnapshot,adId:string,request:typeof fetch=fetch){
  const current=await activeCredential(db,env),account=current.accountId;
  if(snapshot.accountId!==account||!snapshot.ads.some(ad=>ad.adId===adId)||!validMetaAdsAccountId(adId))return fail('report_invalid');
  const params={level:'ad',fields:'account_id,ad_id,spend,impressions,inline_link_clicks',breakdowns:'publisher_platform,platform_position',
    time_range:JSON.stringify({since:snapshot.from,until:snapshot.to}),limit:'500'};
  const rows=await pages(account,current.key,adId+'/insights',params,request);
  const results=rows.map(row=>{
    if(row.account_id!==account||row.ad_id!==adId||row.date_start!==snapshot.from||row.date_stop!==snapshot.to)return fail('report_invalid');
    return {adId,publisher:label(row.publisher_platform),position:label(row.platform_position),
      spend:amount(String(row.spend)),impressions:count(String(row.impressions)),clicks:count(String(row.inline_link_clicks??'0'))};
  });
  if((await activeCredential(db,env)).version!==current.version)return fail('credential_changed');
  return results;
}
async function readCreative(db:CredentialClient,env:Environment,snapshot:MetaPerformanceSnapshot,adId:string,request:typeof fetch=fetch){
  const current=await activeCredential(db,env),account=current.accountId;
  if(snapshot.accountId!==account||!snapshot.ads.some(ad=>ad.adId===adId)||!validMetaAdsAccountId(adId))return fail('report_invalid');
  const row=await graphGet(account,current.key,adId,{fields:'id,account_id,creative{id,title,body,video_id,image_url,thumbnail_url,asset_feed_spec,object_story_spec}'},request);
  if(row.id!==adId||row.account_id!==account||!row.creative)return fail('report_invalid');
  const cr=row.creative,story=cr.object_story_spec??{};
  if((await activeCredential(db,env)).version!==current.version)return fail('credential_changed');
  const media={source_type:'ad',media_type:'image',image_url:cr.image_url};
  if(!referralAsset(media,'image'))media.image_url=cr.thumbnail_url;
  return {media,summary:{adId,creativeId:objectId(cr.id),hasPreview:!!referralAsset(media,'image'),title:journeyText(cr.title??story.link_data?.name??story.video_data?.title),
    body:journeyText(cr.body??story.link_data?.message??story.video_data?.message,1200),
    multiple:!!(cr.asset_feed_spec||story.link_data?.child_attachments?.length),
    video:!!(cr.video_id||story.video_data)}};
}
export async function journeyCreative(db:CredentialClient,env:Environment,snapshot:MetaPerformanceSnapshot,adId:string,request:typeof fetch=fetch){
  return (await readCreative(db,env,snapshot,adId,request)).summary;
}
export async function journeyCreativePreview(db:CredentialClient,env:Environment,snapshot:MetaPerformanceSnapshot,adId:string,creativeId:string,request:typeof fetch=fetch){
  const {media,summary}=await readCreative(db,env,snapshot,adId,request);
  if(summary.creativeId!==creativeId)return;
  return loadJourneyAsset(media,'image',request);
}
