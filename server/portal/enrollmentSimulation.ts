import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, isAbsolute } from 'node:path';
import {localAcceptanceConfiguration} from '../localAcceptance.mjs';
import {approvedLoopbackLocalDatabase,privateLocalSocket} from '../../cloud/mysql/database.mjs';

/** Local 3000 database: the private socket or loopback TCP (Docker/OrbStack or native), on any platform. */
export function approvedLocalEnrollmentSocketOrWindows(
  env: Record<string, string | undefined> = process.env,
  _platform = process.platform,
): boolean {
  if (env.MYSQL_TRIAL_SOCKET === privateLocalSocket) return true;
  return approvedLoopbackLocalDatabase(env);
}

export function isLocalEnrollmentRuntime(
  env: Record<string, string | undefined> = process.env,
  platform = process.platform,
) {
  return env.PORTAL_ENV === 'dev' && env.TRIAL_DATASET === 'local-crm' &&
    env.PORTAL_DEPLOYMENT !== 'remote-dev' && env.PORTAL_LOCAL_CUTOVER === 'true' &&
    approvedLocalEnrollmentSocketOrWindows(env, platform);
}

function isIsolatedTestMailbox(env: Record<string, string | undefined>) {
  if(localAcceptanceConfiguration(env))return true;
  if (env.PORTAL_ENV !== 'test' || env.PORTAL_DEPLOYMENT !== 'company-trial' ||
      env.TRIAL_DATASET !== 'synthetic') return false;
  const database = env.PORTAL_ENROLLMENT_SIMULATION_DATABASE;
  const url = URL.parse(env.MYSQL_TRIAL_URL ?? '');
  return Boolean(database && /^uper_trial_[a-z0-9_]+$/.test(database) &&
    url?.protocol === 'mysql:' && url.pathname === '/' + database);
}

export function enrollmentSimulation(
  env: Record<string, string | undefined> = process.env,
  platform = process.platform,
) {
  const directory = env.PORTAL_ENROLLMENT_SIMULATION_MAILBOX;
  if ((!isLocalEnrollmentRuntime(env, platform) && !isIsolatedTestMailbox(env)) ||
      !directory || !isAbsolute(directory)) return null;
  type Message={subject:string;html:string;text:string;language:string};
  async function deliver(id:string,email:string,message:Message,code?:string){
    await mkdir(directory, { mode: 0o700, recursive: true });
    const file=resolve(directory,id+'.json'),content=JSON.stringify({email,code,...message});
    try{await writeFile(file,content,{mode:0o600,flag:'wx'});}
    catch(error){
      if(code!==undefined||(error as NodeJS.ErrnoException).code!=='EEXIST'||await readFile(file,'utf8')!==content)throw error;
    }
  }
  return {
    deliver:(id:string,email:string,code:string,message:Message)=>deliver(id,email,message,code),
    deliverMessage:(id:string,email:string,message:Message)=>deliver(id,email,message),
  };
}
