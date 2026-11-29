import {createHash,randomUUID} from 'node:crypto';
import {dashboardDate,dashboardDay,dashboardAdSpendScale,dashboardReportingDates} from '../../src/utils/crmOperationsDashboard.ts';
import {metaSpendSlots,type MetaSpendDay,type MetaSpendDashboard,type MetaSyncSettings,type MetaSyncStatus} from '../../src/utils/metaAdsSpend.ts';
import {metaAdsAccountId,validMetaAdsAccountId} from '../../src/utils/metaAdsIntegration.ts';
import {credentialSlot,credentialState,credentialSource,type CredentialClient} from './integrationCredentials.ts';
import {metaAdsCredentialTarget,metaGraphVersion} from './metaAdsCredential.ts';

type Environment='dev'|'test'|'prod';
type Store={db:CredentialClient;transaction:<T>(work:(db:CredentialClient)=>Promise<T>)=>Promise<T>;
  lock:<T>(work:()=>Promise<T>)=>Promise<T>};
const settingsId=(env:Environment)=>'meta_ads_sync_v1:'+env;
const statusId=(env:Environment)=>'meta_ads_sync_status_v1:'+env;
const prefix=(env:Environment,date:string)=>`meta_ads_daily_v1:${env}:${date}:`;
const emptySettings=():MetaSyncSettings=>({revision:0,enabled:false});
const safeErrors=new Set(['credential_missing','credential_expired','credential_changed','account_timezone','account_invalid','permission_denied',
  'token_rejected','rate_limited','provider_unavailable','report_invalid','report_incomplete','report_mismatch','sync_disabled','sync_failed']);
const fail=(code:string):never=>{throw Error(code);};
export const metaSyncError=(error:unknown)=>safeErrors.has((error as Error)?.message)?(error as Error).message:'sync_failed';
export async function readMetaSyncSettings(db:CredentialClient,env:Environment):Promise<MetaSyncSettings>{
  return (await db.query('SELECT value FROM portal_settings WHERE id=:p1',[settingsId(env)])).rows[0]?.value??emptySettings();
}
export async function readMetaSyncStatus(db:CredentialClient,env:Environment):Promise<MetaSyncStatus>{
  return (await db.query('SELECT value FROM portal_settings WHERE id=:p1',[statusId(env)])).rows[0]?.value??{};
}
export async function saveMetaSyncSettings(db:CredentialClient,env:Environment,enabled:boolean,revision:number){
  const old=await readMetaSyncSettings(db,env);
  if(old.revision!==revision)throw Object.assign(Error('credential_conflict'),{status:409});
  if(old.enabled===enabled)return old;
  const next={enabled,revision:old.revision+1};
  await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[settingsId(env),next]);
  return next;
}
async function saveStatus(db:CredentialClient,env:Environment,status:MetaSyncStatus){
  await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[statusId(env),status]);
}
const plusDays=(date:string,days:number)=>new Date(Date.parse(date+'T00:00:00Z')+days*dashboardDay).toISOString().slice(0,10);
export function metaSyncSlot(now:number){
  const day=dashboardDate(now),time=new Date(now+7*3600000).toISOString().slice(11,16);
  const slot=[...metaSpendSlots].reverse().find(value=>value<=time);
  return slot?day+' '+slot:undefined;
}
function amount(raw:unknown){
  if(typeof raw!=='string'||!/^\d{1,11}(?:\.\d{1,4})?$/.test(raw))return fail('report_invalid');
  const [whole,fraction='']=raw.split('.');
  const result=Number(whole)*dashboardAdSpendScale+Number(fraction.padEnd(4,'0'));
  if(!Number.isSafeInteger(result))return fail('report_invalid');
  return result;
}
function add(a:number,b:number){const sum=a+b;if(!Number.isSafeInteger(sum))return fail('report_invalid');return sum;}
const id=(value:unknown)=>typeof value==='string'&&validMetaAdsAccountId(value)?value:fail('report_invalid');
function name(value:unknown,key:string){
  if(typeof value!=='string'||!value.trim()||value.length>512||/[\x00-\x1f\x7f]/.test(value)||value.includes(key))return fail('report_invalid');
  return value;
}

export async function fetchMetaSpend(accountId:string,key:string,from:string,to:string,now=Date.now(),request:typeof fetch=fetch):Promise<MetaSpendDay[]>{
  if(!validMetaAdsAccountId(accountId)||!key)return fail('credential_missing');
  const dates=dashboardReportingDates(from,to,now);
  const deadline=AbortSignal.timeout(90000);
  const get=async(node:string,params:Record<string,string>)=>{
    const url=new URL(`https://graph.facebook.com/${metaGraphVersion}/${node}`);
    url.search=new URLSearchParams(params).toString();
    let response:Response,body:any;
    try{response=await request(url,{method:'GET',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+key},signal:deadline});body=await response.json();}
    catch{return fail('provider_unavailable');}
    if(!response.ok||body?.error){
      const code=body?.error?.code;
      return fail(code===190||response.status===401?'token_rejected':code===10||code===200||response.status===403?'permission_denied':
        [4,17,32,613,80004].includes(code)||response.status===429?'rate_limited':'provider_unavailable');
    }
    return body;
  };
  const account=await get('act_'+accountId,{fields:'id,account_id,name,currency,timezone_name'});
  if(account?.account_id!==accountId||account?.id!=='act_'+accountId||!/^[A-Z]{3}$/.test(account?.currency??''))return fail('account_invalid');
  if(account.timezone_name!=='Asia/Jakarta')return fail('account_timezone');
  const accountName=name(account.name,key);
  const pages=async(level:string)=>{
    const params:Record<string,string>={level,time_increment:'1',time_range:JSON.stringify({since:from,until:to}),limit:'1000',
      fields:['date_start','date_stop','account_id','spend',...(level==='account'?[]:['campaign_id','campaign_name']),
        ...(['adset','ad'].includes(level)?['adset_id','adset_name']:[]),...(level==='ad'?['ad_id','ad_name']:[])].join(',')};
    const rows:any[]=[],cursors=new Set<string>();
    for(let page=0;page<100;page++){
      const report=await get('act_'+accountId+'/insights',params);
      if(!Array.isArray(report?.data)||report.data.length>1000)return fail('report_invalid');
      rows.push(...report.data);
      if(!report.paging?.next)return rows;
      const after=report.paging?.cursors?.after;
      if(typeof after!=='string'||!after||cursors.has(after))return fail('report_incomplete');
      cursors.add(after);params.after=after;
    }
    return fail('report_incomplete');
  };
  const reports=new Map<string,any[]>();
  // Separate provider totals verify the Ad hierarchy instead of comparing a sum with itself.
  for(const level of ['ad','adset','campaign','account'])reports.set(level,await pages(level));
  const days=new Map(dates.map(date=>[date,{date,accountId,accountName,currency:account.currency,extractedAt:new Date(now).toISOString(),total:0,ads:[],digest:''} as MetaSpendDay]));
  for(const [level,rows] of reports){
    const seen=new Set<string>();
    for(const row of rows){
      if(row?.account_id!==accountId||row.date_start!==row.date_stop||!days.has(row.date_start))return fail('report_invalid');
      const objectId=level==='account'?accountId:id(row[level+'_id']);
      const identity=row.date_start+':'+objectId;
      if(seen.has(identity))return fail('report_invalid');seen.add(identity);
      const spend=amount(row.spend),day=days.get(row.date_start)!;
      if(level==='account')day.total=spend;
      if(level==='ad')day.ads.push({campaignId:id(row.campaign_id),campaignName:name(row.campaign_name,key),adsetId:id(row.adset_id),
        adsetName:name(row.adset_name,key),adId:objectId,adName:name(row.ad_name,key),amount:spend});
    }
  }
  for(const day of days.values()){
    if(day.ads.reduce((sum,row)=>add(sum,row.amount),0)!==day.total)return fail('report_mismatch');
    for(const level of ['adset','campaign']){
      const own=new Map<string,number>(),derived=new Map<string,number>();
      for(const row of reports.get(level)!)if(row.date_start===day.date)own.set(row[level+'_id'],amount(row.spend));
      for(const row of day.ads){const key=level==='adset'?row.adsetId:row.campaignId;derived.set(key,add(derived.get(key)??0,row.amount));}
      for(const key of new Set([...own.keys(),...derived.keys()]))if((own.get(key)??0)!==(derived.get(key)??0))return fail('report_mismatch');
      // Reconcile ownership as well as money: IDs cannot silently move between parents.
      for(const row of reports.get(level)!)if(row.date_start===day.date){
        for(const ad of day.ads.filter(ad=>level==='adset'?ad.adsetId===row.adset_id:ad.campaignId===row.campaign_id))
          if(ad.campaignId!==row.campaign_id)return fail('report_mismatch');
      }
    }
    day.ads.sort((a,b)=>a.adId.localeCompare(b.adId));
    day.digest=createHash('sha256').update(JSON.stringify({accountId:day.accountId,accountName:day.accountName,currency:day.currency,total:day.total,ads:day.ads})).digest('hex');
  }
  return [...days.values()];
}

async function activeCredential(db:CredentialClient,env:Environment){
  const slot=credentialSlot('meta-ads','default',env),state=await credentialState(db,slot);
  const current=credentialSource(state,slot,metaAdsCredentialTarget(),()=>undefined);
  if(current.source!=='managed'||!current.value?.key||!current.value.accountId)return fail('credential_missing');
  if(current.value.expiresAt&&Date.parse(current.value.expiresAt)<=Date.now())return fail('credential_expired');
  return {version:state.active!.id,accountId:metaAdsAccountId(current.value.accountId),key:current.value.key};
}

/** Runtime business sync, never called by schema checks or application initialization. */
export async function syncMetaSpend(store:Store,env:Environment,{scheduled=false,clock=Date.now,request=fetch}:{scheduled?:boolean;clock?:()=>number;request?:typeof fetch}={}){
  return store.lock(async()=>{
    const now=clock(),slot=scheduled?metaSyncSlot(now):undefined;
    const previous=await readMetaSyncStatus(store.db,env);
    const completedOrRecent=previous.state!=='running'||now-Date.parse(previous.attemptedAt??'')<120000;
    if(scheduled&&(!slot||previous.lastSlot===slot&&completedOrRecent||!(await readMetaSyncSettings(store.db,env)).enabled))return {skipped:true};
    const running:MetaSyncStatus={...previous,runId:randomUUID(),state:'running',attemptedAt:new Date(now).toISOString(),...(slot?{lastSlot:slot}:{}),error:undefined};
    await saveStatus(store.db,env,running);
    try{
      const credential=await activeCredential(store.db,env);
      const to=dashboardDate(now-dashboardDay);
      let from=plusDays(to,-6);
      if(previous.accountId===credential.accountId&&previous.through&&previous.lastSuccessAt)
        from=[plusDays(to,-2),plusDays(previous.through,1)].sort()[0];
      // Large offline gaps remain visible. Never silently skip missing older dates.
      dashboardReportingDates(from,to,now);
      const days=await fetchMetaSpend(credential.accountId,credential.key,from,to,now,request);
      let changedDays=0;
      await store.transaction(async db=>{
        await db.query("SELECT value FROM access_state WHERE id='policy' FOR UPDATE");
        if((await activeCredential(db,env)).version!==credential.version)return fail('credential_changed');
        if(scheduled&&!(await readMetaSyncSettings(db,env)).enabled)return fail('sync_disabled');
        for(const day of days){
          const key=prefix(env,day.date)+day.accountId;
          const old=(await db.query('SELECT value FROM portal_settings WHERE id=:p1',[key])).rows[0]?.value as MetaSpendDay|undefined;
          if(old?.digest===day.digest)continue;
          if(old&&old.extractedAt>day.extractedAt)return fail('report_invalid');
          await db.query('INSERT INTO portal_settings(id,value) VALUES(:p1,:p2) ON DUPLICATE KEY UPDATE value=:p2',[key,day]);changedDays++;
        }
        await saveStatus(db,env,{...running,state:'success',accountId:credential.accountId,from,through:to,lastSuccessAt:new Date(clock()).toISOString(),changedDays,error:undefined});
      });
      return {skipped:false,from,to,days:days.length,changedDays};
    }catch(error){
      const code=metaSyncError(error);
      await saveStatus(store.db,env,{...running,state:'failed',error:code});
      return {skipped:false,error:code};
    }
  });
}
export async function readMetaSpendDashboard(db:CredentialClient,env:Environment,from:string,to:string):Promise<MetaSpendDashboard>{
  const settings=await readMetaSyncSettings(db,env),status=await readMetaSyncStatus(db,env);
  if(from>to)return {from,to,settings,status,days:[]};
  const after=plusDays(to,1);
  const {rows}=await db.query('SELECT value FROM portal_settings WHERE id>=:p1 AND id<:p2',[prefix(env,from),prefix(env,after)]);
  const current=(await credentialState(db,credentialSlot('meta-ads','default',env))).active?.metaAds?.accountId??status.accountId;
  return {from,to,settings,status,days:rows.map(row=>row.value as MetaSpendDay).filter(day=>day.accountId===current).sort((a,b)=>a.date.localeCompare(b.date))};
}
