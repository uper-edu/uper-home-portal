import {reportFailure} from '../failures.ts';
import {createHash} from 'node:crypto';
import {metaGraphVersion} from './metaAdsCredential.ts';
import {metaReceiptDiagnostic} from './metaReceipt.ts';
import type {MetaReceiptDiagnostic} from '../../src/utils/metaReceipt.ts';

export type MetaCapiReceipt={datasetId:string;eventId:string;acceptedAt:string;metadataRead:'available'|'permission_denied'|'unavailable';providerReceipt?:MetaReceiptDiagnostic};
export type MetaCapiFailure={kind:'capi_test_code_required'|'capi_target_invalid'|'capi_target_mismatch'|'capi_token_rejected'|'capi_permission_denied'|'capi_rate_limited'|'capi_rejected'|'capi_result_unknown'};
export type MetaCapiVerification={metaCapi:MetaCapiReceipt}|MetaCapiFailure;
type Target={datasetId:string;testEventCode:string;environment:string;requestId:string};

/** An explicit administrator action: one synthetic custom event, never a Lead or Purchase.
 * Metadata access is optional; only an actual accepted event proves send capability.
 * The caller must persist a claim before calling and never replay an unknown result.
 */
export async function verifyMetaCapiCredential(target:Target,key:string,request:typeof fetch=fetch):Promise<MetaCapiVerification>{
  if(!/^\d{5,32}$/.test(target.datasetId)||target.datasetId==='1473811624874204'||!key||
    !['dev','test','prod'].includes(target.environment)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(target.requestId))return {kind:'capi_target_invalid'};
  if(!/^\w{1,100}$/.test(target.testEventCode))return {kind:'capi_test_code_required'};
  let metadataRead:MetaCapiReceipt['metadataRead']='unavailable';
  try{
    const response=await request(`https://graph.facebook.com/${metaGraphVersion}/${target.datasetId}?fields=id,name,is_created_by_business`,{
      method:'GET',headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(10_000)});
    const body=await response.json();
    if(response.ok&&!body.error){
      if(body.id!==target.datasetId||typeof body.is_created_by_business!=='boolean')return {kind:'capi_target_mismatch'};
      metadataRead='available';
    }else if(body.error?.code===190)return {kind:'capi_token_rejected'};
    else if([10,100,200].includes(body.error?.code)||response.status===403)metadataRead='permission_denied';
  }catch(error){reportFailure('meta.capi_metadata_failed',error,'warn');/* Metadata reads do not establish or disprove event upload permission. */}
  const eventId=`uper_${target.environment}_connection_${target.requestId}`;
  const event={event_name:'UPERConnectionCheck',event_id:eventId,event_time:Math.floor(Date.now()/1000),action_source:'other',
    user_data:{em:[createHash('sha256').update('connection-check@example.com').digest('hex')]},
    custom_data:{integration_check:true,environment:target.environment}};
  try{
    const response=await request(`https://graph.facebook.com/${metaGraphVersion}/${target.datasetId}/events`,{
      method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(10_000),
      body:JSON.stringify({data:[event],test_event_code:target.testEventCode})});
    const body=await response.json();
    if(response.ok&&!body.error&&body.events_received===1)return {metaCapi:{datasetId:target.datasetId,eventId,acceptedAt:new Date().toISOString(),metadataRead,providerReceipt:metaReceiptDiagnostic(body)}};
    if(body.error){
      if(body.error.code===190)return {kind:'capi_token_rejected'};
      if(response.status===403||[10,200].includes(body.error.code)||body.error.code===100&&body.error.error_subcode===33)return {kind:'capi_permission_denied'};
      if(response.status===429||[4,17,32,613].includes(body.error.code))return {kind:'capi_rate_limited'};
      return {kind:'capi_rejected'};
    }
  }catch(error){reportFailure('meta.capi_check_unknown',error,'warn');/* A timeout may occur after acceptance: no automatic retry. */}
  return {kind:'capi_result_unknown'};
}
