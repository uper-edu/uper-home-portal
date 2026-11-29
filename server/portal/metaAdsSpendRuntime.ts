import {isLocalEnrollmentRuntime} from './enrollmentSimulation.ts';
import {log} from '../logger.ts';
import {syncMetaSpend} from './metaAdsSpend.ts';

export const localMetaSyncSupported=()=>process.env.PORTAL_ENV==='dev'&&process.env.PORT==='3000'&&isLocalEnrollmentRuntime();
export async function runLocalMetaSpendSync(scheduled=false){
  if(!localMetaSyncSupported())throw Object.assign(Error('credential_meta_local_only'),{status:403});
  const {pool,tx}=await import('./store.ts');
  const {nativePool}=await import('../../cloud/mysql/runtime.mjs');
  const {withLock}=await import('../../cloud/mysql/database.mjs');
  try{
    const result=await syncMetaSpend({db:pool,transaction:tx,lock:work=>withLock(nativePool,'meta-ad-spend:dev:uper_local_crm',work,0)},'dev',{scheduled});
    if(!result.skipped)log.info('meta.spend_sync',{environment:'dev',scheduled,...result});
    return result;
  }catch(error){
    if((error as Error)?.message==='Resource is busy; retry with the same request ID')return {skipped:true,busy:true};
    // Do not log driver or provider messages, which may contain credential material.
    log.warn('meta.spend_sync_failed',{environment:'dev',scheduled,error:'sync_unavailable'});
    throw Object.assign(Error('credential_meta_sync_unavailable'),{status:503});
  }
}
export function startLocalMetaSpendSync(){
  if(!localMetaSyncSupported())return null;
  let pending:Promise<unknown>|undefined;
  // No immediate startup import, data backfill, settings write or provider request.
  const timer=setInterval(()=>{
    if(pending)return;
    pending=runLocalMetaSpendSync(true).catch(()=>{}).finally(()=>{pending=undefined;});
  },60_000);
  timer.unref();
  return {async stop(){clearInterval(timer);await pending;}};
}
