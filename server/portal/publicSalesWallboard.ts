import {isCompanyTrial} from '../companyTrial.ts';
import {isLocalEnrollmentRuntime} from './enrollmentSimulation.ts';

export const hasPublicSalesWallboard=(env=process.env)=>
  (env.PORTAL_ENV==='test'&&isCompanyTrial(env))||isLocalEnrollmentRuntime(env);

/** Company test and local CRM show the wallboard anonymously; every other runtime, production included,
 * requires a signed-in employee who may see all of the board's finance, operations, marketing and follow-up data. */
export const salesWallboardAccess=(env=process.env):'public'|'staff'=>hasPublicSalesWallboard(env)?'public':'staff';

export function shareWallboardSnapshot<T>(read:()=>Promise<T>,clock=Date.now){
  let cached:{value:T;until:number}|undefined;
  let pending:Promise<T>|undefined;
  return ()=>{
    if(cached&&clock()<cached.until)return Promise.resolve(cached.value);
    pending??=read().then(value=>{
      cached={value,until:clock()+60_000};
      return value;
    }).finally(()=>{pending=undefined;});
    return pending;
  };
}
