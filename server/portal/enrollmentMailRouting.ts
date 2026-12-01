import {mailPoolMembers,type EnrollmentMailConfig,type MailAccount,type MailPool} from '../../src/utils/enrollmentMailConfig.ts';

export type Usage={daily:number;external:number;monthly:number;recipients:number;seen:boolean};
export function mailPoolQuotaReason(pool:Pick<MailPool,'dailyLimit'|'dailyRecipientLimit'>,
  usage:{total:number;recipients:number;seen:boolean}) {
  if(pool.dailyLimit!==null&&usage.total>=pool.dailyLimit)return 'pool_daily_limit';
  if(pool.dailyRecipientLimit!==null&&!usage.seen&&usage.recipients>=pool.dailyRecipientLimit)
    return 'pool_daily_recipient_limit';
}
const emptyUsage:Usage={daily:0,external:0,monthly:0,recipients:0,seen:false};
// Keep five percent available for codes without making low test limits unusable.
const usableLimit=(limit:number,urgent:boolean)=>urgent?limit:limit-Math.min(limit-1,Math.ceil(limit*.05));

export type MailQuotaBlock='daily_quota'|'external_quota'|'monthly_quota';
/** The first per-account quota that stops this message, or undefined when the account can still send it. */
export function mailAccountQuotaBlock(account:MailAccount, used:Usage, {urgent,external}:{urgent:boolean;external:boolean}):MailQuotaBlock|undefined {
  if(used.daily>=usableLimit(account.daily,urgent))return 'daily_quota';
  if(external&&!used.seen&&used.external>=usableLimit(account.external,urgent))return 'external_quota';
  if(account.monthly!==null&&used.monthly>=usableLimit(account.monthly,urgent))return 'monthly_quota';
}

export type BoundAccountBlock=MailQuotaBlock|'account_missing'|'account_disabled'|'not_in_pool'|'credential_unavailable'|'rate_window';
/**
 * Why a recipient's fixed sender cannot take this message, checked in the same order the router filters.
 * `ready` lists accounts that passed the enabled, pool, exclusion and credential checks.
 */
export function boundAccountBlock(config:EnrollmentMailConfig, usage:Record<string,Usage>, ready:Set<string>, eligible:Set<string>,
    bound:string, options:{urgent:boolean;external:boolean}):BoundAccountBlock|undefined {
  const account=config.accounts.find(item=>item.address===bound);
  if(!account)return 'account_missing';
  if(!account.enabled)return 'account_disabled';
  if(!mailPoolMembers(config).includes(bound))return 'not_in_pool';
  if(!ready.has(bound))return 'credential_unavailable';
  if(!eligible.has(bound))return 'rate_window';
  return mailAccountQuotaBlock(account,usage[bound]??emptyUsage,options);
}

export function selectMailAccount(config:EnrollmentMailConfig, usage:Record<string,Usage>, eligible:Set<string>,
    {bound,urgent,external}: {bound?:string;urgent:boolean;external:boolean}) {
  const usedBy=(account:MailAccount)=>usage[account.address]??emptyUsage;
  const usable=(limit:number)=>usableLimit(limit,urgent);
  const withinQuota=(account:MailAccount)=>!mailAccountQuotaBlock(account,usedBy(account),{urgent,external});
  const strategy=config.pools?.find(pool=>pool.id===config.selectedPool)?.strategy??'balanced';
  const messages=(account:MailAccount)=>(usedBy(account).daily+1)/usable(account.daily);
  const score=(account:MailAccount)=>{
    const used=usedBy(account);
    if(strategy==='message_count')return messages(account);
    if(strategy==='recipient_count')return used.recipients+Number(!used.seen);
    return Math.max(messages(account),external&&!used.seen?(used.external+1)/usable(account.external):0,
      account.monthly===null?0:(used.monthly+1)/usable(account.monthly));
  };
  const members=new Map(mailPoolMembers(config).map((address,index)=>[address,index]));
  const candidates=config.accounts.filter(account=>members.has(account.address)&&account.enabled&&eligible.has(account.address)&&
    (!bound||account.address===bound)&&withinQuota(account));
  if(strategy==='priority')
    return candidates.sort((a,b)=>members.get(a.address)!-members.get(b.address)!)[0];
  return candidates.sort((a,b)=>score(a)-score(b)||
    (strategy==='recipient_count'?Number(usedBy(b).seen)-Number(usedBy(a).seen)||messages(a)-messages(b):0)||
    usedBy(a).daily-usedBy(b).daily||a.address.localeCompare(b.address))[0];
}
