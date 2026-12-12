import {reportFailure,failureDetails} from '../failures.ts';
import {isLocalEnrollmentRuntime} from './enrollmentSimulation.ts';
import {log} from '../logger.ts';
import {syncMetaSpend} from './metaAdsSpend.ts';
import {syncMetaPerformance,syncMetaPerformanceToday} from './metaAdsPerformance.ts';
import {companyConfiguration,productionConfiguration} from '../companyTrial.ts';

export function metaSpendRuntimeTarget(env:NodeJS.ProcessEnv=process.env,platform=process.platform){
  const url=URL.parse(env.MYSQL_TRIAL_URL??'');
  if(!url||url.protocol!=='mysql:')return null;
  let database:string;
  try{database=decodeURIComponent(url.pathname.slice(1));}catch{return null;}
  if(env.PORTAL_ENV==='dev'&&env.PORT==='3000'&&database==='uper_local_crm'&&isLocalEnrollmentRuntime(env,platform))
    return {environment:'dev' as const,database};
  if(env.PORTAL_ENV==='test'&&/^uper_trial_[a-z0-9_]+$/.test(database)&&!env.PORTAL_ENROLLMENT_SIMULATION_DATABASE){
    try{if(companyConfiguration(env))return {environment:'test' as const,database};}catch{return null;}
  }
  // Production runs only behind the full production deployment gate and on a production database name,
  // so a production copy restored for local, rehearsal or test use never calls Meta.
  if(env.PORTAL_ENV==='prod'&&/^prod_uper_trial_[a-z0-9_]+$/.test(database)&&!env.PORTAL_ENROLLMENT_SIMULATION_DATABASE){
    try{if(productionConfiguration(env))return {environment:'prod' as const,database};}catch{return null;}
  }
  return null;
}
export const metaSyncSupported=()=>metaSpendRuntimeTarget()!==null;
export async function runMetaSpendSync(scheduled=false){
  const target=metaSpendRuntimeTarget();
  if(!target)throw Object.assign(Error('credential_meta_runtime_unsupported'),{status:403});
  const {environment,database}=target;
  const {pool,tx}=await import('./store.ts');
  const {nativePool}=await import('../../cloud/mysql/runtime.mjs');
  const {withLock}=await import('../../cloud/mysql/database.mjs');
  try{
    const lockName='meta-ad-spend:'+environment+':'+database;
    const result=await syncMetaSpend({db:pool,transaction:tx,lock:work=>withLock(nativePool,lockName,work,0)},environment,{scheduled});
    if(!result.skipped)log.info('meta.spend_sync',{environment,scheduled,...result});
    // A skipped spend slot must not start another closed-range Meta request every minute.
    if(!result.skipped){
      const performanceLock='meta-ad-performance:'+environment+':'+database;
      const performance=await syncMetaPerformance({db:pool,transaction:tx,lock:work=>withLock(nativePool,performanceLock,work,0)},environment).catch(error=>{reportFailure('meta.performance_failed',error,'warn');return null;});
      if(performance&&'error' in performance&&performance.error)log.warn('meta.performance_sync',{environment,scheduled,error:performance.error});
    }
    await refreshMetaPerformanceToday(pool,tx,nativePool,environment,database,scheduled);
    return result;
  }catch(error){
    await refreshMetaPerformanceToday(pool,tx,nativePool,environment,database,scheduled);
    if((error as Error)?.message==='Resource is busy; retry with the same request ID')return {skipped:true,busy:true};
    // Do not log driver or provider messages, which may contain credential material.
    log.warn('meta.spend_sync_failed',{environment,scheduled,error:'sync_unavailable',...failureDetails(error)});
    throw Object.assign(Error('credential_meta_sync_unavailable'),{status:503});
  }
}
async function refreshMetaPerformanceToday(pool:any,tx:any,nativePool:any,environment:'dev'|'test'|'prod',database:string,scheduled:boolean){
  const {withLock}=await import('../../cloud/mysql/database.mjs');
  const todayLock='meta-ad-performance-today:'+environment+':'+database;
  const today=await syncMetaPerformanceToday({db:pool,transaction:tx,lock:work=>withLock(nativePool,todayLock,work,0)},environment,{force:!scheduled}).catch(error=>{reportFailure('meta.today_failed',error,'warn');return null;});
  if(today&&'error' in today&&today.error)log.warn('meta.performance_today',{environment,scheduled,error:today.error});
}
export function startMetaSpendSync(){
  if(!metaSyncSupported())return null;
  let pending:Promise<unknown>|undefined;
  // No immediate startup import, data backfill, settings write or provider request.
  const timer=setInterval(()=>{
    if(pending)return;
    pending=runMetaSpendSync(true).catch(error=>{if(error?.message!=='credential_meta_sync_unavailable')reportFailure('meta.scheduler_failed',error);}).finally(()=>{pending=undefined;});
  },60_000);
  timer.unref();
  return {async stop(){clearInterval(timer);await pending;}};
}
