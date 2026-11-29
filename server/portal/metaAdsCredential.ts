import {metaAdsAccountId,validMetaAdsAccountId,type MetaAdsAccount} from '../../src/utils/metaAdsIntegration.ts';
import {credentialTarget,type CredentialValues} from './integrationCredentials.ts';

// Deliberately pinned; upgrades are code changes, never an arbitrary provider URL.
export const metaGraphVersion='v25.0';
export const metaAdsCredentialTarget=()=>credentialTarget(['meta-ads','default']);
export type MetaAdsFailure={kind:'meta_auth_rejected'|'meta_expired'|'meta_permission_denied'|'meta_rate_limited'|'meta_unavailable'|'meta_response_invalid'};
export type MetaAdsVerification={metaAds:MetaAdsAccount}|MetaAdsFailure;

/** GET only: account metadata plus one ad-level Insights row. Nothing is imported or sent. */
export async function verifyMetaAdsCredential(values:CredentialValues,request:typeof fetch=fetch,now=Date.now()):Promise<MetaAdsVerification>{
  const accountId=metaAdsAccountId(values.accountId??'');
  if(!validMetaAdsAccountId(accountId)||!values.key)return {kind:'meta_response_invalid'};
  const expiry=values.expiresAt;
  if(expiry&&(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(expiry)||!Number.isFinite(Date.parse(expiry))||
    new Date(expiry).toISOString()!==(expiry.includes('.')?expiry:expiry.slice(0,-1)+'.000Z')))
    return {kind:'meta_response_invalid'};
  if(expiry&&Date.parse(expiry)<=now)return {kind:'meta_expired'};
  const signal=AbortSignal.timeout(25000);
  async function get(path:string,params:Record<string,string>){
    const url=new URL(`https://graph.facebook.com/${metaGraphVersion}/${path}`);
    url.search=new URLSearchParams(params).toString();
    const response=await request(url,{method:'GET',redirect:'error',cache:'no-store',
      headers:{Authorization:`Bearer ${values.key}`},signal});
    const body=await response.json();
    if(!response.ok||body?.error){
      const code=body?.error?.code;
      const kind:MetaAdsFailure['kind']=code===190?(body?.error?.error_subcode===463?'meta_expired':'meta_auth_rejected'):
        code===10||code===200||response.status===403?'meta_permission_denied':
        [4,17,32,613,80004].includes(code)||response.status===429?'meta_rate_limited':
        response.status===401?'meta_auth_rejected':'meta_unavailable';
      throw {kind};
    }
    return body;
  }
  try{
    const account=await get(`act_${accountId}`,{fields:'id,account_id,name,currency,timezone_name,account_status'});
    if(account?.account_id!==accountId||account?.id!==`act_${accountId}`||typeof account.name!=='string'||
      !account.name.trim()||account.name.length>254||account.name.includes(values.key)||/[\x00-\x1f\x7f]/.test(account.name)||
      !/^[A-Z]{3}$/.test(account.currency??'')||typeof account.timezone_name!=='string'||
      !Number.isSafeInteger(account.account_status))return {kind:'meta_response_invalid'};
    try{new Intl.DateTimeFormat('en',{timeZone:account.timezone_name}).format(now);}catch{return {kind:'meta_response_invalid'};}
    // Empty data is a valid successful permission check. Account dates are not asserted to be WIB.
    const report=await get(`act_${accountId}/insights`,{fields:'ad_id,adset_id,campaign_id,spend',level:'ad',date_preset:'yesterday',limit:'1'});
    if(!Array.isArray(report?.data))return {kind:'meta_response_invalid'};
    return {metaAds:{accountId,name:account.name,currency:account.currency,timezone:account.timezone_name,
      accountStatus:account.account_status,verifiedAt:new Date(now).toISOString(),
      ...(expiry?{expiresAt:expiry}:{}),expirySource:expiry?'administrator':'unknown'}};
  }catch(error){
    const kind=(error as MetaAdsFailure)?.kind;
    return {kind:['meta_auth_rejected','meta_expired','meta_permission_denied','meta_rate_limited','meta_response_invalid'].includes(kind)?kind:'meta_unavailable'};
  }
}
